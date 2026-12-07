"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FrameDataImportService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("typeorm");
const character_entity_1 = require("../../entities/character.entity");
const character_move_entity_1 = require("../../entities/character-move.entity");
const FIELDS = ['DAMAGE', 'START_UP', 'ACTIVE', 'RECOVERY', 'ADV_ON_BLOCK', 'ADV_ON_HIT', 'INVULNERABILITY', 'move_type', 'guard'];
const INT_FIELDS = new Set(['START_UP', 'ACTIVE', 'RECOVERY', 'ADV_ON_BLOCK']);
const MAX_MOVES_PER_CHARACTER = 200;
const norm = (s) => String(s ?? '').toLowerCase().replace(/[.\s]/g, '');
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function matchMoves(gameMoves, dbRows) {
    const result = new Map();
    const used = new Set();
    const outside = (s) => norm(String(s ?? '').replace(/\([^)]*\)/g, ''));
    const inside = (s) => [...String(s ?? '').matchAll(/\(([^)]*)\)/g)].map((m) => norm(m[1]));
    const passes = [
        (g, r) => norm(r.CHAR_MOVE) === norm(g?.CHAR_MOVE),
        (g, r) => [g?.input, ...(Array.isArray(g?.aliases) ? g.aliases : [])].some((x) => x != null && norm(r.CHAR_MOVE) === norm(x)),
        (g, r) => g?.input != null && !/[()]/.test(String(g.input))
            && (outside(r.CHAR_MOVE) === norm(g.input) || inside(r.CHAR_MOVE).includes(norm(g.input))),
    ];
    for (const test of passes) {
        gameMoves.forEach((g, i) => {
            if (result.has(i))
                return;
            const r = dbRows.find((row) => !used.has(row.id) && test(g, row));
            if (r) {
                result.set(i, r);
                used.add(r.id);
            }
        });
    }
    return result;
}
const splitProps = (s) => String(s ?? '').split(/\s*\|\s*|,\s*(?![^()]*\))/).map((t) => t.trim()).filter(Boolean);
const GAME_PROP = /^(Projectile \(spawn|Projectile Armor|Super Armor|\d+ hits|Super freeze|Đạn:|Biến thể|Tốn meter|EX$|Ultimate$|Ném |OTG: |Trúng đòn tự chuyển|Hất nhẹ lên|Follow-up khi trúng|(Air )?Unblockable$|Projectile$|Armor( |$)|OTG$|Command Grab$|damage tính khi ném|((Strike|Head|Projectile|Grab) )?Invulnerability$|Counter \(Guard Point\)$|Self-Gatling)/;
function mergeProperties(oldProps, gameProps) {
    const merged = [...new Set([...splitProps(oldProps).filter((t) => !GAME_PROP.test(t)), ...splitProps(gameProps)])];
    return merged.length ? merged.join(', ') : null;
}
const str = (v, max) => {
    if (v === undefined || v === null || v === '')
        return null;
    return String(v).slice(0, max);
};
const int = (v) => {
    if (v === undefined || v === null || v === '')
        return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.trunc(n) : null;
};
const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const VI_CHAR = /[À-ỹ]/;
function pickDescription(oldDesc, mv, generated) {
    const en = squash(mv?.description_en);
    const old = squash(oldDesc);
    if (!old || !VI_CHAR.test(old) || (en && old.includes(en)) || generated.has(old))
        return str(mv?.description, 65000);
    return String(oldDesc);
}
const GAME_HITBOX_URL = /^\/hitboxes\/game\/[\w\-/]+\.png$/;
const DROP_HITBOX_URL = /^\/hitboxes\/|wiki\.gbl\.gg|mizuumi\.wiki/;
const GAME_CAPTION = /^Frame \d/;
const parseUrls = (list, single) => {
    if (Array.isArray(list))
        return list.map(String);
    if (typeof list === 'string' && list.trim().startsWith('[')) {
        try {
            const parsed = JSON.parse(list);
            if (Array.isArray(parsed))
                return parsed.map(String);
        }
        catch {
        }
    }
    return single ? [String(single)] : [];
};
function pickHitbox(old, mv) {
    const game = (Array.isArray(mv?.hitbox_urls) ? mv.hitbox_urls : []).map(String).filter((u) => GAME_HITBOX_URL.test(u)).slice(0, 8);
    const kept = old ? parseUrls(old.hitbox_urls, old.hitbox_url).filter((u) => u && !DROP_HITBOX_URL.test(u)) : [];
    const list = [...new Set([...game, ...kept])].filter((u) => u.length <= 255);
    const oldCaption = old?.hitbox_caption ? String(old.hitbox_caption) : null;
    const caption = oldCaption && !GAME_CAPTION.test(oldCaption) ? oldCaption : (game.length ? str(mv?.hitbox_caption, 255) : null);
    return {
        hitbox_url: list[0] || null,
        hitbox_urls: list.length ? JSON.stringify(list) : null,
        hitbox_caption: caption,
    };
}
let FrameDataImportService = class FrameDataImportService {
    constructor(dataSource) {
        this.dataSource = dataSource;
    }
    async importFrameData(payload, options = {}) {
        const { apply = false, replace = false } = options;
        const only = (options.only || []).map((s) => String(s).toLowerCase()).filter(Boolean);
        const characters = payload?.characters;
        if (!characters || typeof characters !== 'object' || Array.isArray(characters)) {
            throw new common_1.BadRequestException('File JSON không đúng định dạng: cần có trường "characters" { Tên: { moves: [...] } }.');
        }
        const version = str(payload.version, 100);
        const generated = new Set((Array.isArray(payload.generated_descriptions) ? payload.generated_descriptions : []).map(squash));
        const run = async (manager) => {
            const charRepo = manager.getRepository(character_entity_1.Character);
            const moveRepo = manager.getRepository(character_move_entity_1.CharacterMove);
            const dbChars = await charRepo.find({ select: { id: true, name: true } });
            const results = [];
            for (const [key, info] of Object.entries(characters)) {
                if (only.length && !only.includes(key.toLowerCase()))
                    continue;
                const result = {
                    key, characterId: null, characterName: null,
                    inserted: 0, updated: 0, unchanged: 0, stale: 0, deleted: 0, changes: [],
                };
                results.push(result);
                const moves = Array.isArray(info?.moves) ? info.moves : null;
                if (!moves) {
                    result.changes.push({ type: 'stale', move: '-', detail: 'Không có danh sách moves, bỏ qua' });
                    continue;
                }
                if (moves.length > MAX_MOVES_PER_CHARACTER) {
                    throw new common_1.BadRequestException(`Nhân vật "${key}" có quá nhiều đòn (${moves.length} > ${MAX_MOVES_PER_CHARACTER}).`);
                }
                const wordRe = new RegExp(`(^|[^a-z])${escapeRegExp(key)}([^a-z]|$)`, 'i');
                const dbChar = dbChars.find((c) => wordRe.test(c.name));
                if (!dbChar)
                    continue;
                result.characterId = dbChar.id;
                result.characterName = dbChar.name;
                const existing = await moveRepo.find({ where: { character_id: dbChar.id } });
                const pairs = matchMoves(moves, existing);
                const matched = new Set();
                for (const [i, mv] of moves.entries()) {
                    const charMove = str(mv?.CHAR_MOVE, 150);
                    if (!charMove)
                        continue;
                    const row = { version };
                    for (const f of FIELDS) {
                        row[f] = INT_FIELDS.has(f) ? int(mv[f]) : str(mv[f], f === 'INVULNERABILITY' ? 255 : f === 'DAMAGE' ? 100 : 50);
                    }
                    const old = pairs.get(i);
                    if (old) {
                        matched.add(old.id);
                        for (const f of FIELDS) {
                            if (Array.isArray(mv.knownNull) && mv.knownNull.includes(f))
                                continue;
                            if (row[f] == null || (f === 'INVULNERABILITY' && row[f] === 'None'))
                                row[f] = old[f] ?? row[f];
                        }
                        row.CHAR_MOVE = charMove;
                        row.description = pickDescription(old.description, mv, generated);
                        row.properties = mergeProperties(old.properties, mv.properties);
                        Object.assign(row, pickHitbox(old, mv));
                        const changed = Object.keys(row).filter((f) => String(row[f] ?? '') !== String(old[f] ?? ''));
                        if (!changed.length) {
                            result.unchanged++;
                            continue;
                        }
                        result.updated++;
                        result.changes.push({
                            type: 'update',
                            move: old.CHAR_MOVE,
                            detail: changed.map((f) => `${f} ${old[f] ?? '-'} → ${row[f] ?? '-'}`).join(', '),
                        });
                        if (apply)
                            await moveRepo.update({ id: old.id }, row);
                    }
                    else {
                        result.inserted++;
                        Object.assign(row, {
                            character_id: dbChar.id,
                            CHAR_NAME: key.slice(0, 100),
                            CHAR_MOVE: charMove,
                            properties: str(mv.properties, 65000),
                            description: str(mv.description, 65000),
                            ...pickHitbox(null, mv),
                        });
                        result.changes.push({
                            type: 'insert',
                            move: charMove,
                            detail: `${row.START_UP ?? '-'}/${row.ACTIVE ?? '-'}/${row.RECOVERY ?? '-'}, dmg ${row.DAMAGE ?? '-'}`,
                        });
                        if (apply)
                            await moveRepo.insert(row);
                    }
                }
                for (const m of existing.filter((e) => !matched.has(e.id))) {
                    const hasImage = parseUrls(m.hitbox_urls, m.hitbox_url).some((u) => u && !DROP_HITBOX_URL.test(u));
                    const willDelete = replace && !hasImage;
                    result.stale++;
                    result.changes.push({
                        type: willDelete ? 'delete' : 'stale',
                        move: m.CHAR_MOVE,
                        detail: hasImage ? 'Không có trong dữ liệu game (có ảnh hitbox, giữ lại)'
                            : willDelete ? 'Không có trong dữ liệu game → xóa' : 'Không có trong dữ liệu game (giữ lại)',
                    });
                    if (willDelete) {
                        result.deleted++;
                        if (apply)
                            await moveRepo.delete({ id: m.id });
                    }
                }
            }
            return results;
        };
        const results = apply ? await this.dataSource.transaction((manager) => run(manager)) : await run(this.dataSource.manager);
        const totals = results.reduce((t, r) => ({
            inserted: t.inserted + r.inserted,
            updated: t.updated + r.updated,
            unchanged: t.unchanged + r.unchanged,
            stale: t.stale + r.stale,
            deleted: t.deleted + r.deleted,
            notFound: t.notFound + (r.characterId == null ? 1 : 0),
        }), { inserted: 0, updated: 0, unchanged: 0, stale: 0, deleted: 0, notFound: 0 });
        return {
            applied: apply,
            replace,
            source: str(payload.source, 255),
            version,
            generatedAt: str(payload.generatedAt, 50),
            totals,
            characters: results,
            message: apply
                ? `Đã nhập: ${totals.inserted} đòn mới, ${totals.updated} cập nhật${replace ? `, ${totals.deleted} xóa` : ''}.`
                : 'Chạy thử, chưa ghi gì vào CSDL.',
        };
    }
};
exports.FrameDataImportService = FrameDataImportService;
exports.FrameDataImportService = FrameDataImportService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeorm_1.DataSource])
], FrameDataImportService);
//# sourceMappingURL=framedata-import.service.js.map
import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Character } from '../../entities/character.entity';
import { CharacterMove } from '../../entities/character-move.entity';

/**
 * Nhập frame data dạng JSON (file database/data/game_framedata.json do
 * database/tools/extract_game_framedata.js sinh ra) vào bảng character_moves.
 * Cùng quy tắc với script CLI database/import_game_framedata.js:
 * - khớp nhân vật theo tên (nguyên từ), khớp đòn theo tên hoặc input - xem matchMoves();
 * - số liệu game được ưu tiên, trường game không tính được (null) thì giữ giá trị cũ;
 * - ảnh hitbox vẽ từ game đứng đầu, giữ ảnh admin upload (xem pickHitbox), giữ mô tả cũ, gộp thuộc tính;
 * - đòn không có trong game chỉ liệt kê, replace=true mới xóa (trừ đòn có ảnh hitbox).
 */

const FIELDS = ['DAMAGE', 'START_UP', 'ACTIVE', 'RECOVERY', 'ADV_ON_BLOCK', 'ADV_ON_HIT', 'INVULNERABILITY', 'move_type', 'guard'] as const;
// DAMAGE là chuỗi kiểu Mizuumi ("140(40, 100)") từ migration 010
const INT_FIELDS = new Set(['START_UP', 'ACTIVE', 'RECOVERY', 'ADV_ON_BLOCK']);
const MAX_MOVES_PER_CHARACTER = 200;

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[.\s]/g, '');
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Khớp đòn game với đòn trong DB (giống matchMoves trong database/import_game_framedata.js).
 * Tên trong game có dạng "Pekora Impact! (236L)", còn "input" giữ ký hiệu cũ ("236L", "236L (rekka 2)"):
 *  1) trùng tên;  2) tên DB trùng input hoặc tên cũ (aliases);  3) input đơn (không ngoặc) trùng phần ngoài/trong ngoặc của tên DB
 *     (vd "5H (Tentacle Sweep)" hoặc "Pekora Impact! (236L)").
 */
function matchMoves(gameMoves: any[], dbRows: CharacterMove[]): Map<number, CharacterMove> {
  const result = new Map<number, CharacterMove>();
  const used = new Set<number>();
  const outside = (s: unknown) => norm(String(s ?? '').replace(/\([^)]*\)/g, ''));
  const inside = (s: unknown) => [...String(s ?? '').matchAll(/\(([^)]*)\)/g)].map((m) => norm(m[1]));
  const passes: Array<(g: any, r: CharacterMove) => boolean> = [
    (g, r) => norm(r.CHAR_MOVE) === norm(g?.CHAR_MOVE),
    // tên DB trùng input hoặc tên cũ (aliases, vd 'Oruyanke L' trước khi đổi sang tên trong game)
    (g, r) => [g?.input, ...(Array.isArray(g?.aliases) ? g.aliases : [])].some((x) => x != null && norm(r.CHAR_MOVE) === norm(x)),
    (g, r) => g?.input != null && !/[()]/.test(String(g.input))
      && (outside(r.CHAR_MOVE) === norm(g.input) || inside(r.CHAR_MOVE).includes(norm(g.input))),
  ];
  for (const test of passes) {
    gameMoves.forEach((g, i) => {
      if (result.has(i)) return;
      const r = dbRows.find((row) => !used.has(row.id) && test(g, row));
      if (r) { result.set(i, r); used.add(r.id); }
    });
  }
  return result;
}

const splitProps = (s: unknown) =>
  String(s ?? '').split(/\s*\|\s*|,\s*(?![^()]*\))/).map((t) => t.trim()).filter(Boolean);
const GAME_PROP = /^(Projectile \(spawn|Projectile Armor|Super Armor|\d+ hits|Super freeze|Đạn:|Biến thể|Tốn meter|EX$|Ultimate$|Ném |OTG: |Trúng đòn tự chuyển|Hất nhẹ lên|Follow-up khi trúng|(Air )?Unblockable$|Projectile$|Armor( |$)|OTG$|Command Grab$|damage tính khi ném|((Strike|Head|Projectile|Grab) )?Invulnerability$|Counter \(Guard Point\)$|Self-Gatling)/;
function mergeProperties(oldProps: unknown, gameProps: unknown): string | null {
  const merged = [...new Set([...splitProps(oldProps).filter((t) => !GAME_PROP.test(t)), ...splitProps(gameProps)])];
  return merged.length ? merged.join(', ') : null;
}

const str = (v: unknown, max: number): string | null => {
  if (v === undefined || v === null || v === '') return null;
  return String(v).slice(0, max);
};
const int = (v: unknown): number | null => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

// Mô tả: giữ mô tả tiếng Việt người viết; mô tả tiếng Anh cũ (từ game, chứa description_en, hoặc không có
// chữ tiếng Việt nào như "Air Heavy") hoặc bản dịch do script sinh (generated_descriptions, có thể của chiêu khác khi
// dòng cũ được khớp lại) -> thay bằng bản tiếng Việt trong file (không có thì bỏ trống)
const squash = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();
const VI_CHAR = /[À-ỹ]/;
function pickDescription(oldDesc: unknown, mv: any, generated: Set<string>): string | null {
  const en = squash(mv?.description_en);
  const old = squash(oldDesc);
  if (!old || !VI_CHAR.test(old) || (en && old.includes(en)) || generated.has(old)) return str(mv?.description, 65000);
  return String(oldDesc);
}

// Ảnh hitbox: ảnh vẽ từ dữ liệu game (public/hitboxes/game/...) đứng đầu; giữ ảnh admin tự upload (/uploads,
// Cloudinary...) phía sau; bỏ ảnh mẫu /hitboxes/hitbox-*.svg, ảnh game cũ và link ảnh Mizuumi (không còn tải được).
// Chú thích "Frame ..." do script sinh thì cập nhật, chú thích người viết thì giữ.
const GAME_HITBOX_URL = /^\/hitboxes\/game\/[\w\-/]+\.png$/;
const DROP_HITBOX_URL = /^\/hitboxes\/|wiki\.gbl\.gg|mizuumi\.wiki/;
const GAME_CAPTION = /^Frame \d/;
const parseUrls = (list: unknown, single: unknown): string[] => {
  if (Array.isArray(list)) return list.map(String);
  if (typeof list === 'string' && list.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(list);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      // bỏ qua
    }
  }
  return single ? [String(single)] : [];
};
function pickHitbox(old: { hitbox_url?: unknown; hitbox_urls?: unknown; hitbox_caption?: unknown } | null, mv: any) {
  const game = (Array.isArray(mv?.hitbox_urls) ? mv.hitbox_urls : []).map(String).filter((u: string) => GAME_HITBOX_URL.test(u)).slice(0, 8);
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

export interface FrameDataImportOptions {
  apply?: boolean;
  replace?: boolean;
  only?: string[];
}

export interface FrameDataChange {
  type: 'insert' | 'update' | 'stale' | 'delete';
  move: string;
  detail: string;
}

export interface FrameDataCharacterResult {
  key: string;
  characterId: number | null;
  characterName: string | null;
  inserted: number;
  updated: number;
  unchanged: number;
  stale: number;
  deleted: number;
  changes: FrameDataChange[];
}

@Injectable()
export class FrameDataImportService {
  constructor(private readonly dataSource: DataSource) {}

  async importFrameData(payload: any, options: FrameDataImportOptions = {}) {
    const { apply = false, replace = false } = options;
    const only = (options.only || []).map((s) => String(s).toLowerCase()).filter(Boolean);
    const characters = payload?.characters;
    if (!characters || typeof characters !== 'object' || Array.isArray(characters)) {
      throw new BadRequestException('File JSON không đúng định dạng: cần có trường "characters" { Tên: { moves: [...] } }.');
    }
    const version = str(payload.version, 100);
    const generated = new Set<string>(
      (Array.isArray(payload.generated_descriptions) ? payload.generated_descriptions : []).map(squash),
    );

    const run = async (manager: EntityManager) => {
      const charRepo = manager.getRepository(Character);
      const moveRepo = manager.getRepository(CharacterMove);
      const dbChars = await charRepo.find({ select: { id: true, name: true } });
      const results: FrameDataCharacterResult[] = [];

      for (const [key, info] of Object.entries<any>(characters)) {
        if (only.length && !only.includes(key.toLowerCase())) continue;
        const result: FrameDataCharacterResult = {
          key, characterId: null, characterName: null,
          inserted: 0, updated: 0, unchanged: 0, stale: 0, deleted: 0, changes: [],
        };
        results.push(result);

        const moves = Array.isArray(info?.moves) ? info.moves : null;
        if (!moves) { result.changes.push({ type: 'stale', move: '-', detail: 'Không có danh sách moves, bỏ qua' }); continue; }
        if (moves.length > MAX_MOVES_PER_CHARACTER) {
          throw new BadRequestException(`Nhân vật "${key}" có quá nhiều đòn (${moves.length} > ${MAX_MOVES_PER_CHARACTER}).`);
        }

        // khớp nguyên từ, tránh "Aki" khớp nhầm "Nakiri Ayame"
        const wordRe = new RegExp(`(^|[^a-z])${escapeRegExp(key)}([^a-z]|$)`, 'i');
        const dbChar = dbChars.find((c) => wordRe.test(c.name));
        if (!dbChar) continue; // characterId = null -> giao diện báo "không tìm thấy"
        result.characterId = dbChar.id;
        result.characterName = dbChar.name;

        const existing = await moveRepo.find({ where: { character_id: dbChar.id } });
        const pairs = matchMoves(moves, existing);
        const matched = new Set<number>();

        for (const [i, mv] of moves.entries()) {
          const charMove = str(mv?.CHAR_MOVE, 150);
          if (!charMove) continue;
          const row: Record<string, any> = { version };
          for (const f of FIELDS) {
            row[f] = INT_FIELDS.has(f) ? int(mv[f]) : str(mv[f], f === 'INVULNERABILITY' ? 255 : f === 'DAMAGE' ? 100 : 50);
          }

          const old = pairs.get(i);
          if (old) {
            matched.add(old.id);
            // game không tính được (adv đòn trên không, damage đạn...) -> giữ số liệu cũ;
            // knownNull: game cố ý để trống (vd adv on block của đòn OTG) -> ghi null
            for (const f of FIELDS) {
              if (Array.isArray(mv.knownNull) && mv.knownNull.includes(f)) continue;
              if (row[f] == null || (f === 'INVULNERABILITY' && row[f] === 'None')) row[f] = (old as any)[f] ?? row[f];
            }
            row.CHAR_MOVE = charMove;
            row.description = pickDescription(old.description, mv, generated);
            row.properties = mergeProperties(old.properties, mv.properties);
            Object.assign(row, pickHitbox(old, mv));
            const changed = Object.keys(row).filter((f) => String(row[f] ?? '') !== String((old as any)[f] ?? ''));
            if (!changed.length) { result.unchanged++; continue; }
            result.updated++;
            result.changes.push({
              type: 'update',
              move: old.CHAR_MOVE,
              detail: changed.map((f) => `${f} ${(old as any)[f] ?? '-'} → ${row[f] ?? '-'}`).join(', '),
            });
            if (apply) await moveRepo.update({ id: old.id }, row);
          } else {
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
            if (apply) await moveRepo.insert(row);
          }
        }

        for (const m of existing.filter((e) => !matched.has(e.id))) {
          // chỉ tính ảnh admin upload (ảnh mẫu / link Mizuumi hỏng không đáng giữ đòn lại)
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
            if (apply) await moveRepo.delete({ id: m.id });
          }
        }
      }
      return results;
    };

    // Ghi thật: gói trong 1 transaction, lỗi giữa chừng thì không ghi gì
    const results = apply ? await this.dataSource.transaction((manager) => run(manager)) : await run(this.dataSource.manager);

    const totals = results.reduce(
      (t, r) => ({
        inserted: t.inserted + r.inserted,
        updated: t.updated + r.updated,
        unchanged: t.unchanged + r.unchanged,
        stale: t.stale + r.stale,
        deleted: t.deleted + r.deleted,
        notFound: t.notFound + (r.characterId == null ? 1 : 0),
      }),
      { inserted: 0, updated: 0, unchanged: 0, stale: 0, deleted: 0, notFound: 0 },
    );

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
}

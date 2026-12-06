import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Character } from '../../entities/character.entity';
import { CharacterMove } from '../../entities/character-move.entity';

/**
 * Nhập frame data dạng JSON (file database/data/game_framedata.json do
 * database/tools/extract_game_framedata.js sinh ra) vào bảng character_moves.
 * Cùng quy tắc với script CLI database/import_game_framedata.js:
 * - khớp nhân vật theo tên (nguyên từ), khớp đòn theo ký hiệu (bỏ dấu chấm/khoảng trắng, không phân biệt hoa thường);
 * - số liệu game được ưu tiên, trường game không tính được (null) thì giữ giá trị cũ;
 * - giữ ảnh hitbox, giữ mô tả cũ, gộp thuộc tính;
 * - đòn không có trong game chỉ liệt kê, replace=true mới xóa (trừ đòn có ảnh hitbox).
 */

const FIELDS = ['DAMAGE', 'START_UP', 'ACTIVE', 'RECOVERY', 'ADV_ON_BLOCK', 'ADV_ON_HIT', 'INVULNERABILITY', 'move_type', 'guard'] as const;
const INT_FIELDS = new Set(['DAMAGE', 'START_UP', 'ACTIVE', 'RECOVERY', 'ADV_ON_BLOCK']);
const MAX_MOVES_PER_CHARACTER = 200;

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[.\s]/g, '');
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const splitProps = (s: unknown) =>
  String(s ?? '').split(/\s*\|\s*|,\s*(?![^()]*\))/).map((t) => t.trim()).filter(Boolean);
const GAME_PROP = /^(Projectile \(spawn|Projectile Armor|Super Armor|\d+ hits|Super freeze|Đạn:|Biến thể|Tốn meter|EX$|Ultimate$|Ném )/;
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
        const byKey = new Map(existing.map((m) => [norm(m.CHAR_MOVE), m]));
        const matched = new Set<number>();

        for (const mv of moves) {
          const charMove = str(mv?.CHAR_MOVE, 150);
          if (!charMove) continue;
          const row: Record<string, any> = { version };
          for (const f of FIELDS) {
            row[f] = INT_FIELDS.has(f) ? int(mv[f]) : str(mv[f], f === 'INVULNERABILITY' ? 255 : 50);
          }

          const old = byKey.get(norm(charMove));
          if (old && !matched.has(old.id)) {
            matched.add(old.id);
            // game không tính được (adv đòn trên không, damage đạn...) -> giữ số liệu cũ
            for (const f of FIELDS) {
              if (row[f] == null || (f === 'INVULNERABILITY' && row[f] === 'None')) row[f] = (old as any)[f] ?? row[f];
            }
            row.CHAR_MOVE = charMove;
            row.description = old.description || str(mv.description, 65000);
            row.properties = mergeProperties(old.properties, mv.properties);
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
          const hasImage = Boolean(m.hitbox_url || m.hitbox_urls);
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

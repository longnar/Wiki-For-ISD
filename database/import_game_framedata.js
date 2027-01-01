/**
 * Nhập frame data trích từ file game (database/data/game_framedata.json) vào bảng character_moves.
 *
 * - Khớp nhân vật theo tên (vd "Pekora" ~ "Usada Pekora"). Khớp đòn theo tên ("Pekora Impact! (236L)")
 *   hoặc trường input ("236L") - xem matchMoves(); bỏ dấu chấm/khoảng trắng, không phân biệt hoa thường.
 *   Đòn khớp theo input sẽ được đổi tên sang tên trong game.
 * - Đòn đã có: cập nhật số liệu frame, đổi ký hiệu về chuẩn chung; ảnh hitbox vẽ từ game đứng đầu, giữ ảnh
 *   admin upload (xem pickHitbox); giữ mô tả cũ nếu đã có; thuộc tính người nhập được giữ, thuộc tính game gộp vào.
 *   Số liệu game luôn được ưu tiên (Mizuumi có thể đã cũ); chỉ trường nào game không tính
 *   được (null, vd adv đòn trên không, adv on block của đạn) thì giữ nguyên giá trị cũ.
 * - Đòn chưa có: thêm mới.
 * - Đòn có trong DB nhưng không có trong game: chỉ liệt kê; thêm --replace để xóa
 *   (đòn đã gắn ảnh hitbox thì không xóa).
 *
 * Mặc định CHỈ CHẠY THỬ (không ghi gì). Thêm --apply để ghi vào DB.
 *   node database/import_game_framedata.js            # chạy thử, in kế hoạch
 *   node database/import_game_framedata.js --apply    # ghi thật
 *   node database/import_game_framedata.js --apply --replace
 *   node database/import_game_framedata.js --only=Pekora,Coco
 *
 * Kết nối DB lấy từ .env (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL, DB_CA_PATH).
 *
 * Trên web, admin có thể nhập cùng file này qua nút "Nhập JSON" ở màn chọn nhân vật
 * (POST /api/admin/framedata/import, logic ở server/src/modules/character/framedata-import.service.ts).
 * Sửa quy tắc nhập thì sửa cả hai nơi.
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config();

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const REPLACE = args.includes('--replace');
const ONLY = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean).map((s) => s.toLowerCase());
const DATA_FILE = (args.find((a) => a.startsWith('--file=')) || '').slice(7)
  || path.join(__dirname, 'data', 'game_framedata.json');

const FIELDS = ['DAMAGE', 'START_UP', 'ACTIVE', 'RECOVERY', 'ADV_ON_BLOCK', 'ADV_ON_HIT', 'INVULNERABILITY', 'move_type', 'guard'];
const norm = (s) => String(s || '').toLowerCase().replace(/[.\s]/g, '');

// Khớp đòn game với đòn trong DB. Tên trong game có dạng "Pekora Impact! (236L)", còn "input" giữ ký hiệu
// cũ ("236L", "236L (rekka 2)") -> khớp được cả dữ liệu cũ đặt tên theo ký hiệu hoặc "5H (Tentacle Sweep)".
//  1) trùng tên;  2) tên DB trùng input hoặc tên cũ (aliases);  3) input đơn (không ngoặc) trùng phần ngoài ngoặc / trong ngoặc của tên DB
function matchMoves(gameMoves, dbRows) {
  const result = new Map(); const used = new Set();
  const outside = (s) => norm(String(s || '').replace(/\([^)]*\)/g, ''));
  const inside = (s) => [...String(s || '').matchAll(/\(([^)]*)\)/g)].map((m) => norm(m[1]));
  const passes = [
    (g, r) => norm(r.CHAR_MOVE) === norm(g.CHAR_MOVE),
    // tên DB trùng input hoặc tên cũ (aliases, vd 'Oruyanke L' trước khi đổi sang tên trong game)
    (g, r) => [g.input, ...(g.aliases || [])].some((x) => x != null && norm(r.CHAR_MOVE) === norm(x)),
    (g, r) => g.input != null && !/[()]/.test(g.input)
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

// Thuộc tính: tách thành từng mục (phân cách "," hoặc "|", không tách dấu phẩy trong ngoặc).
// Bỏ các mục do script sinh ra ở lần nhập trước, giữ mục người nhập (vd "Self-Gatling Count: 3"),
// rồi thêm mục mới từ game -> chạy lại nhiều lần không bị lặp/dồn.
const splitProps = (s) => String(s || '').split(/\s*\|\s*|,\s*(?![^()]*\))/).map((t) => t.trim()).filter(Boolean);
const GAME_PROP = /^(Projectile \(spawn|Projectile Armor|Super Armor|\d+ hits|Super freeze|Đạn:|Biến thể|Tốn meter|EX$|Ultimate$|Ném |OTG: |Trúng đòn tự chuyển|Hất nhẹ lên|Follow-up khi trúng|(Air )?Unblockable$|Projectile$|Armor( |$)|OTG$|Command Grab$|damage tính khi ném|((Strike|Head|Projectile|Grab) )?Invulnerability$|Counter \(Guard Point\)$|Self-Gatling)/;
function mergeProperties(oldProps, gameProps) {
  const merged = [...new Set([...splitProps(oldProps).filter((t) => !GAME_PROP.test(t)), ...splitProps(gameProps)])];
  return merged.length ? merged.join(', ') : null;
}

// Mô tả: giữ mô tả tiếng Việt người viết; mô tả tiếng Anh cũ (từ game, chứa description_en, hoặc không có
// chữ tiếng Việt nào như "Air Heavy") hoặc bản dịch do script sinh (generated_descriptions, có thể của chiêu khác khi
// dòng cũ được khớp lại) -> thay bằng bản tiếng Việt trong file (không có thì bỏ trống)
const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const VI_CHAR = /[À-ỹ]/;
function pickDescription(oldDesc, mv, generated) {
  const en = squash(mv.description_en);
  const old = squash(oldDesc);
  if (!old || !VI_CHAR.test(old) || (en && old.includes(en)) || generated.has(old)) return mv.description || null;
  return oldDesc;
}

// Ảnh hitbox: ảnh vẽ từ dữ liệu game (public/hitboxes/game/...) đứng đầu; giữ ảnh admin tự upload (/uploads,
// Cloudinary...) phía sau; bỏ ảnh mẫu /hitboxes/hitbox-*.svg, ảnh game cũ và link ảnh Mizuumi (không còn tải được).
// Chú thích "Frame ..." do script sinh thì cập nhật, chú thích người viết thì giữ.
const GAME_HITBOX_URL = /^\/hitboxes\/game\/[\w\-/]+\.png$/;
const DROP_HITBOX_URL = /^\/hitboxes\/|wiki\.gbl\.gg|mizuumi\.wiki/;
const GAME_CAPTION = /^Frame \d/;
function parseUrls(list, single) {
  if (Array.isArray(list)) return list.map(String);
  if (typeof list === 'string' && list.trim().startsWith('[')) {
    try { const parsed = JSON.parse(list); if (Array.isArray(parsed)) return parsed.map(String); } catch { /* bỏ qua */ }
  }
  return single ? [String(single)] : [];
}
function pickHitbox(old, mv) {
  const game = (Array.isArray(mv.hitbox_urls) ? mv.hitbox_urls : []).map(String).filter((u) => GAME_HITBOX_URL.test(u)).slice(0, 8);
  const kept = old ? parseUrls(old.hitbox_urls, old.hitbox_url).filter((u) => u && !DROP_HITBOX_URL.test(u)) : [];
  const list = [...new Set([...game, ...kept])].filter((u) => u.length <= 255);
  const oldCaption = old && old.hitbox_caption ? String(old.hitbox_caption) : null;
  const caption = oldCaption && !GAME_CAPTION.test(oldCaption) ? oldCaption : (game.length ? (mv.hitbox_caption || null) : null);
  return { hitbox_url: list[0] || null, hitbox_urls: list.length ? JSON.stringify(list) : null, hitbox_caption: caption };
}

async function main() {
  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  const generated = new Set((data.generated_descriptions || []).map(squash));
  const host = process.env.DB_HOST || '127.0.0.1';
  console.log(`${APPLY ? 'GHI THẬT' : 'CHẠY THỬ (không ghi)'} -> ${host}:${process.env.DB_PORT || 3306}/${process.env.DB_NAME || 'idol_showdown_wiki'}`);
  console.log(`Nguồn: ${data.source}, tạo ngày ${data.generatedAt}\n`);

  const conn = await mysql.createConnection({
    host,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'idol_showdown_wiki',
    connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT || 10000),
    ssl: process.env.DB_SSL === 'true'
      ? { minVersion: 'TLSv1.2', ca: process.env.DB_CA_PATH ? fs.readFileSync(process.env.DB_CA_PATH, 'utf8') : undefined, rejectUnauthorized: false }
      : undefined,
  });

  const total = { inserted: 0, updated: 0, unchanged: 0, stale: 0, deleted: 0 };
  try {
    const [dbChars] = await conn.query('SELECT id, name FROM characters');
    if (APPLY) await conn.beginTransaction();

    for (const [key, info] of Object.entries(data.characters)) {
      if (ONLY.length && !ONLY.includes(key.toLowerCase())) continue;
      // khớp nguyên từ, tránh "Aki" khớp nhầm "Nakiri Ayame"
      const wordRe = new RegExp(`(^|[^a-z])${key}([^a-z]|$)`, 'i');
      const dbChar = dbChars.find((c) => wordRe.test(c.name));
      if (!dbChar) { console.log(`! Không tìm thấy nhân vật "${key}" trong DB, bỏ qua`); continue; }

      const [existing] = await conn.query('SELECT * FROM character_moves WHERE character_id = ?', [dbChar.id]);
      const pairs = matchMoves(info.moves, existing);
      const matched = new Set();
      const stat = { inserted: 0, updated: 0, unchanged: 0 };

      for (const [i, mv] of info.moves.entries()) {
        const old = pairs.get(i);
        const row = { ...Object.fromEntries(FIELDS.map((f) => [f, mv[f] ?? null])), version: data.version };
        if (old) {
          matched.add(old.id);
          // game không tính được (adv đòn trên không, damage đạn...) -> giữ số liệu cũ, không ghi đè bằng rỗng
          // knownNull: trường game cố ý để trống (vd adv on block của đòn OTG) -> ghi null, không giữ số cũ
          for (const f of FIELDS) {
            if ((mv.knownNull || []).includes(f)) continue;
            if (row[f] == null || (f === 'INVULNERABILITY' && row[f] === 'None')) row[f] = old[f] ?? row[f];
          }
          row.CHAR_MOVE = mv.CHAR_MOVE;
          row.description = pickDescription(old.description, mv, generated);
          row.properties = mergeProperties(old.properties, mv.properties);
          Object.assign(row, pickHitbox(old, mv));
          const changed = Object.keys(row).filter((f) => String(row[f] ?? '') !== String(old[f] ?? ''));
          if (!changed.length) { stat.unchanged++; continue; }
          stat.updated++;
          console.log(`  ~ ${key} ${old.CHAR_MOVE}: ${changed.map((f) => `${f} ${old[f] ?? '-'}→${row[f] ?? '-'}`).join(', ')}`);
          if (APPLY) await conn.query('UPDATE character_moves SET ? WHERE id = ?', [row, old.id]);
        } else {
          stat.inserted++;
          Object.assign(row, { character_id: dbChar.id, CHAR_NAME: key, CHAR_MOVE: mv.CHAR_MOVE, properties: mv.properties, description: mv.description, ...pickHitbox(null, mv) });
          console.log(`  + ${key} ${mv.CHAR_MOVE}: ${mv.START_UP ?? '-'}/${mv.ACTIVE ?? '-'}/${mv.RECOVERY ?? '-'} dmg ${mv.DAMAGE ?? '-'}`);
          if (APPLY) await conn.query('INSERT INTO character_moves SET ?', [row]);
        }
      }

      const stale = existing.filter((m) => !matched.has(m.id));
      for (const m of stale) {
        // chỉ tính ảnh admin upload (ảnh mẫu / link Mizuumi hỏng không đáng giữ đòn lại)
        const hasImage = parseUrls(m.hitbox_urls, m.hitbox_url).some((u) => u && !DROP_HITBOX_URL.test(u));
        const willDelete = REPLACE && !hasImage;
        console.log(`  ${willDelete ? '-' : '?'} ${key} ${m.CHAR_MOVE}: không có trong dữ liệu game${hasImage ? ' (có ảnh hitbox, giữ lại)' : willDelete ? ' -> xóa' : ''}`);
        if (willDelete) {
          total.deleted++;
          if (APPLY) await conn.query('DELETE FROM character_moves WHERE id = ?', [m.id]);
        }
      }
      total.inserted += stat.inserted; total.updated += stat.updated; total.unchanged += stat.unchanged; total.stale += stale.length;
      console.log(`${dbChar.name}: +${stat.inserted} mới, ~${stat.updated} cập nhật, ${stat.unchanged} giữ nguyên, ${stale.length} không có trong game\n`);
    }

    if (APPLY) await conn.commit();
  } catch (err) {
    if (APPLY) await conn.rollback().catch(() => {});
    throw err;
  } finally {
    await conn.end();
  }

  console.log(`Tổng: +${total.inserted} mới, ~${total.updated} cập nhật, ${total.unchanged} giữ nguyên, `
    + `${total.stale} không có trong game${REPLACE ? ` (${total.deleted} bị xóa)` : ''}.`);
  if (!APPLY) console.log('Đây là chạy thử. Thêm --apply để ghi vào DB.');
}

main().catch((err) => {
  console.error('Lỗi:', err.message);
  process.exit(1);
});

/**
 * Trích thông tin 16 Collab (STAR Call-In + Off-Collab) từ bản export AssetRipper của Idol Showdown.
 *
 * Nguồn:
 *  - Tên/mô tả/điều kiện: StreamingAssets/Files/Languages/en/general.dat
 *    khóa "<Collab>_STAR Call-In_Name|Description|Conditions_N" và "<Collab>_Off Collab_*"
 *  - Tên đầy đủ: khóa "OSHIMARK_<TÊN>"
 *  - Icon pixel 32x32 (Texture2D/<tên>_icon.png) → public/collabs/<slug>.png (frontend phóng to kiểu pixelated)
 *  - Bản dịch tiếng Việt: database/data/collab_descriptions_vi.json (khóa = câu tiếng Anh của game)
 *
 * Dùng: node database/tools/extract_game_collabdata.js <assets_dir> [out.json]
 *   vd: node database/tools/extract_game_collabdata.js E:/unity/isdd/assets
 * DUMP_MISSING_VI=<file> để xuất các câu chưa có bản dịch.
 * Ảnh hitbox: gọi extract_game_framedata.js ở chế độ COLLAB_HITBOX_OUT (dùng chung logic hitbox/đạn của nhân vật)
 * → public/hitboxes/collab/<slug>/call-in|off-collab[_n].png. NO_HITBOX_IMAGES=1: giữ ảnh đã có, không vẽ lại.
 */
const fs = require('fs');
const path = require('path');

const ROOT = process.argv[2];
const OUT = process.argv[3] || path.join(__dirname, '..', 'data', 'game_collabdata.json');
const GAME_VERSION = process.env.GAME_VERSION || '6.0.2';
const PUBLIC_DIR = path.join(__dirname, '..', '..', 'public', 'collabs');
const VI_FILE = path.join(__dirname, '..', 'data', 'collab_descriptions_vi.json');
if (!ROOT || !fs.existsSync(ROOT)) {
  console.error('Thiếu đường dẫn thư mục assets. Dùng: node extract_game_collabdata.js <assets_dir> [out.json]');
  process.exit(1);
}
const exportsDirs = fs.readdirSync(ROOT).filter((d) => d.startsWith('AssetRipper_export')).map((d) => path.join(ROOT, d, 'ExportedProject', 'Assets'));
const findFile = (rel) => exportsDirs.map((d) => path.join(d, rel)).find((f) => fs.existsSync(f));
const DAT = findFile('StreamingAssets/Files/Languages/en/general.dat');
if (!DAT) { console.error('Không tìm thấy general.dat trong', ROOT); process.exit(1); }

const LOC = {};
for (const line of fs.readFileSync(DAT, 'utf8').split('\n')) {
  const i = line.indexOf('\x1e');
  if (i > 0) LOC[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}

// Thứ tự như lưới chọn collab trong game (2 cột, đọc từ trái sang phải, trên xuống dưới).
// key = tiền tố khóa trong general.dat ("Ouro Kronii_*" là bản cũ bị tráo 2 chiêu → dùng "Kronii_*").
// fullName ghi đè tên đầy đủ lấy từ OSHIMARK_* (game ghi "Roboco-san", wiki dùng "Roboco").
const COLLABS = [
  { key: 'Roboco', oshi: 'ROBOCO', icon: 'Roboco_icon', fullName: 'Roboco' },
  { key: 'Miko', oshi: 'MIKO', icon: 'miko_icon' },
  { key: 'Mio', oshi: 'MIO', icon: 'Mio_Icon' },
  { key: 'Marine', oshi: 'MARINE', icon: 'marine_icon' },
  { key: 'Kanata', oshi: 'KANATA', icon: 'kanata_icon' },
  { key: 'Risu', oshi: 'RISU', icon: 'Risu_icon' },
  { key: 'Kiara', oshi: 'KIARA', icon: 'kiara_icon' },
  { key: 'Ame', oshi: 'AMELIA', icon: 'ame_icon' },
  { key: 'Iroha', oshi: 'IROHA', icon: 'iroha_icon' },
  { key: 'Moona', oshi: 'MOONA', icon: 'Moona_icon' },
  { key: 'Azki', oshi: 'AZKI', icon: 'AZKi_icon', name: 'AZKi' },
  { key: 'Kaela', oshi: 'KAELA', icon: 'Kaela_icon' },
  { key: 'Subaru', oshi: 'SUBARU', icon: 'subaru_icon' },
  { key: 'Fauna', oshi: 'FAUNA', icon: 'fauna_icon' },
  { key: 'Kronii', oshi: 'KRONII', icon: 'kronii_icon_temp' },
  { key: 'Flayon', oshi: 'FLAYON', icon: 'Flayon_icon_temp' },
];
const KINDS = [
  { kind: 'star_call_in', prefix: 'STAR Call-In' },
  { kind: 'off_collab', prefix: 'Off Collab' },
];

const VI = fs.existsSync(VI_FILE) ? JSON.parse(fs.readFileSync(VI_FILE, 'utf8')) : {};
const missingVi = new Set();
const vi = (en) => {
  if (!en) return null;
  if (VI[en]) return VI[en];
  missingVi.add(en);
  return null;
};

// "\n" trong general.dat là chuỗi 2 ký tự
const clean = (s) => (s || '').replace(/\\n/g, '\n').replace(/<[^>]+>/g, '').trim();

// "•<color=#FFD700> [2 STAR Meter]</color>" → { meter } | { tag } | { note }
function parseCondition(raw) {
  const s = clean(raw).replace(/^•\s*/, '').replace(/^\[\s*/, '').replace(/\s*\]$/, '').trim();
  if (!s) return null;
  const meter = s.match(/^(\d+)\s+(STAR|Superchat)\s+Meter$/i);
  if (meter) return { meter: { type: meter[2].toLowerCase() === 'star' ? 'star' : 'superchat', cost: Number(meter[1]) } };
  // tag ngắn (tên thuật ngữ như "Anti-Air", "Multi-Hit", "Command Grab") có màu riêng, ghi chú là câu có dấu chấm
  if (!/[.:]/.test(s) && s.split(/\s+/).length <= 3) return { tag: s };
  return { note: s };
}

// ảnh hitbox của từng chiêu: { <slug>: { star_call_in: { hitbox_urls, hitbox_caption, hitbox_pose }, off_collab: {...} } }
const HB_TMP = path.join(require('os').tmpdir(), `collab_hitboxes_${process.pid}.json`);
let HITBOXES = {};
try {
  require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'extract_game_framedata.js'), ROOT], {
    stdio: 'inherit', env: { ...process.env, COLLAB_HITBOX_OUT: HB_TMP },
  });
  HITBOXES = JSON.parse(fs.readFileSync(HB_TMP, 'utf8'));
  fs.rmSync(HB_TMP, { force: true });
} catch (e) {
  console.warn('! Không vẽ được ảnh hitbox collab:', e.message);
}

const collabs = [];
fs.mkdirSync(PUBLIC_DIR, { recursive: true });
COLLABS.forEach((c, i) => {
  const slug = c.key.toLowerCase();
  const moves = KINDS.map(({ kind, prefix }) => {
    const k = (suffix) => `${c.key}_${prefix}_${suffix}`;
    const name = LOC[k('Name')];
    if (!name) { console.warn(`! ${c.key}: thiếu ${k('Name')}`); return null; }
    const descriptionEn = clean(LOC[k('Description')]);
    let meter = null;
    const tags = [], notesEn = [];
    for (let n = 0; LOC[k(`Conditions_${n}`)] !== undefined; n++) {
      const p = parseCondition(LOC[k(`Conditions_${n}`)]);
      if (!p) continue;
      if (p.meter) meter = p.meter;
      else if (p.tag) tags.push(p.tag);
      else notesEn.push(p.note);
    }
    return {
      kind,
      name,
      meter_type: meter ? meter.type : (kind === 'star_call_in' ? 'star' : 'superchat'),
      meter_cost: meter ? meter.cost : null,
      tags,
      notes: notesEn.map((n) => vi(n) || n),
      notes_en: notesEn,
      description: vi(descriptionEn) || descriptionEn,
      description_en: descriptionEn,
      // hitbox_pose: chiêu không có hitbox/đạn gây damage -> ảnh chỉ là tư thế
      ...(HITBOXES[slug]?.[kind] || { hitbox_urls: [], hitbox_caption: null, hitbox_pose: false }),
    };
  }).filter(Boolean);

  let imageUrl = null;
  const icon = findFile(`Texture2D/${c.icon}.png`);
  if (icon) {
    fs.copyFileSync(icon, path.join(PUBLIC_DIR, `${slug}.png`));
    imageUrl = `/collabs/${slug}.png`;
  } else console.warn(`! ${c.key}: không thấy icon ${c.icon}.png`);

  collabs.push({
    name: c.name || c.key,
    slug,
    full_name: (c.fullName || LOC[`OSHIMARK_${c.oshi}`] || c.name || c.key).trim(),
    sort_order: i + 1,
    image_url: imageUrl,
    moves,
  });
});

const out = {
  source: 'Idol Showdown game files (general.dat, Texture2D)',
  game_version: GAME_VERSION,
  collabs,
  // để importer biết mô tả nào là do script sinh (được phép thay), mô tả người viết thì giữ
  generated_descriptions: Object.values(VI),
};
fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
console.log(`Đã ghi ${collabs.length} collab, ${collabs.reduce((n, c) => n + c.moves.length, 0)} chiêu → ${path.relative(process.cwd(), OUT)}`);
if (missingVi.size) {
  console.warn(`! ${missingVi.size} câu chưa có bản dịch tiếng Việt (${path.relative(process.cwd(), VI_FILE)})`);
  if (process.env.DUMP_MISSING_VI) {
    fs.writeFileSync(process.env.DUMP_MISSING_VI, JSON.stringify(Object.fromEntries([...missingVi].map((s) => [s, ''])), null, 2) + '\n');
    console.warn(`  → đã xuất danh sách ra ${process.env.DUMP_MISSING_VI}`);
  }
}

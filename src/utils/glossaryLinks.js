// Tra thuật ngữ Glossary từ chữ trong frame data / collab / news để biến thành link.

// Các tên tra được của 1 thuật ngữ: "Invincible (Invulnerability)" → invincible (invulnerability), invincible, invulnerability
export function glossaryKeys(term) {
  const t = String(term || '').trim().toLowerCase();
  if (!t) return [];
  const keys = [t];
  const m = t.match(/^(.*?)\s*\((.*)\)\s*$/);
  if (m) {
    keys.push(m[1].trim());
    m[2].split('/').map((s) => s.trim()).filter((s) => s.length >= 3).forEach((s) => keys.push(s));
  }
  return keys;
}

// Cách gọi tắt hay gặp trong frame data / patch notes → tên đã có trong Glossary (chỉ thêm khi Glossary có tên đích)
const TEXT_ALIASES = {
  'call-in': 'star call-in',
  startup: 'startup frame',
  active: 'active frame',
  recovery: 'recovery frame',
  'super armor': 'armor',
  'landing lag': 'landing recovery',
  chip: 'chip damage',
  'counter (guard point)': 'guard point',
  'tech ném': 'tech throw',
  charge: 'charge input',
};

// Map tên (chữ thường) → thuật ngữ; thuật ngữ đứng trước giữ tên nếu trùng
export function buildGlossaryIndex(glossaries = []) {
  const map = new Map();
  for (const g of glossaries) for (const k of glossaryKeys(g.term)) if (!map.has(k)) map.set(k, g);
  for (const [alias, target] of Object.entries(TEXT_ALIASES)) {
    if (!map.has(alias) && map.has(target)) map.set(alias, map.get(target));
  }
  return map;
}

// Tên trong dữ liệu game khác chữ với Glossary
const ALIASES = {
  'head invulnerability': 'invulnerability',
  'grab invulnerability': 'invulnerability',
  'strike invulnerability': 'invulnerability',
};

// 1 thuộc tính ("Armor (3 hit)", "Self-Gatling: 2", "Grab Invulnerability") → thuật ngữ hoặc null
export function findGlossaryTerm(index, text) {
  if (!index?.size) return null;
  const t = String(text || '').trim().toLowerCase();
  if (!t) return null;
  const candidates = [
    t,
    t.replace(/\s*\(.*\)\s*$/, ''), // bỏ phần trong ngoặc cuối: "armor (3 hit)" → "armor"
    t.replace(/\s*:.*$/, ''), // bỏ giá trị sau dấu hai chấm
    t.replace(/\s+chống\s+.*$/, ''), // "armor chống projectile (1 hit)" → "armor"
  ];
  for (const c of candidates) {
    if (index.has(c)) return index.get(c);
    if (ALIASES[c] && index.has(ALIASES[c])) return index.get(ALIASES[c]);
  }
  return null;
}

// Phần kháng đòn kiểu Mizuumi "1~19 Grab" → thuật ngữ của loại kháng ("Counter" = guard point)
export function findInvulTerm(index, part) {
  const kind = String(part || '').replace(/^[\d~,\s-]+/, '').trim().toLowerCase();
  if (!kind || kind === 'none' || !index?.size) return null;
  if (kind === 'counter') return index.get('guard point') || null;
  // "1~19 Grab" = kháng ném, không phải đòn ném → mục Invincible (riêng Projectile có mục riêng)
  if (kind === 'projectile') return index.get('projectile invulnerability') || index.get('invulnerability') || null;
  return index.get(`${kind} invulnerability`) || index.get('invulnerability') || null;
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Từ dễ khớp nhầm trong câu mô tả: "Super" của "Super Chat" không phải Super STAR Attack
const FALSE_FOLLOWERS = { super: /^\s*chat/i };
// Tên phụ quá chung để dò trong câu: "off" của "OTG (Off/On the Ground)" khớp cả "Off-Collab",
// "counter" của "Guard Point (Counter)" khớp cả "counter hit" viết tắt trong patch notes,
// "reset" trong patch notes gần như luôn là "reset ELO / thống kê", không phải Reset trong combo
const TEXT_SKIP = new Set(['off', 'counter', 'reset']);

// Regex dò thuật ngữ dựng 1 lần cho mỗi bảng tra (News có hàng trăm đoạn văn)
const regexCache = new WeakMap();
function termRegex(index) {
  let re = regexCache.get(index);
  if (!re) {
    const keys = [...index.keys()].filter((k) => k.length >= 3 && !TEXT_SKIP.has(k)).sort((a, b) => b.length - a.length);
    // cho phép số nhiều tiếng Anh: "Command Normals", "projectiles"
    re = new RegExp(`(?<![\\p{L}\\p{N}])(${keys.map(escapeRegExp).join('|')})(?:e?s)?(?![\\p{L}\\p{N}])`, 'giu');
    regexCache.set(index, re);
  }
  return re;
}

// Tách câu mô tả thành các đoạn chữ / thuật ngữ. Mỗi thuật ngữ chỉ link lần xuất hiện đầu tiên,
// khớp nguyên từ (không ăn vào giữa chữ), tên dài được ưu tiên ("Command Grab" trước "Grab").
export function splitGlossaryText(text, index) {
  const s = String(text || '');
  if (!s || !index?.size) return [{ text: s }];
  const re = termRegex(index);
  const parts = [];
  const used = new Set();
  let last = 0;
  for (const m of s.matchAll(re)) {
    const key = m[1].toLowerCase();
    const g = index.get(key);
    const follower = FALSE_FOLLOWERS[key];
    if (!g || used.has(g.id) || (follower && follower.test(s.slice(m.index + m[0].length)))) continue;
    used.add(g.id);
    if (m.index > last) parts.push({ text: s.slice(last, m.index) });
    parts.push({ text: m[0], term: g });
    last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last) });
  return parts;
}

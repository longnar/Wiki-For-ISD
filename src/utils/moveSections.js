// Chia đòn đánh theo mục giống command list trong game (general.dat: COMMAND_NORMALS, SPECIAL_ATTACKS,
// STAR_SPECIALS, SUPER_STAR_ATTACKS) + mục Normals và Universal (đòn chung mọi nhân vật).
export const MOVE_SECTIONS = [
  { key: 'NORMAL', label: 'Normals', types: ['normal'] },
  { key: 'COMMAND', label: 'Command Normals', types: ['command_normal'] },
  { key: 'SPECIAL', label: 'Special Attacks', types: ['special'] },
  { key: 'STAR', label: 'STAR Specials', types: ['star_special'] },
  { key: 'SUPER', label: 'Super STAR Attacks', types: ['super'] },
  { key: 'UNIVERSAL', label: 'Universal', types: ['throw', 'universal'] },
];

// Mục của 1 đòn: theo move_type, dữ liệu cũ thiếu move_type thì đoán theo tên
export const getMoveSectionKey = (m) => {
  const type = String(m.move_type || '').toLowerCase();
  const hit = MOVE_SECTIONS.find((s) => s.types.includes(type));
  if (hit) return hit.key;
  const name = String(m.CHAR_MOVE || '');
  if (m.guard === 'Throw' || /throw|grab/i.test(name)) return 'UNIVERSAL';
  if (/super|ultimate/i.test(name)) return 'SUPER';
  if (/(^|\()(j\.)?(236|214|623|22|41236|632146|\[\d\])/.test(name)) return 'SPECIAL';
  return 'NORMAL';
};

// input hiển thị: phần "(...)" cuối tên, không có thì chính tên (đòn thường "5L", "c.2M")
const shownInput = (m) => {
  const name = String(m.CHAR_MOVE || '');
  return (name.match(/\(([^()]*)\)$/) || [])[1] || name;
};

// Normals: 5L 5M 5H 2L 2M 2H 3H rồi j.L j.M j.H... (Koyori: c. trước g.)
const NORMAL_ORDER = ['5', '2', '3', '6', '4', 'j'];
const normalKey = (m) => {
  const input = shownInput(m).replace(/\s.*$/, '');
  const stance = /^g\./.test(input) ? 1 : 0;
  const bare = input.replace(/^[cg]\./, '');
  const air = /^j\./.test(bare);
  const dir = air ? 'j' : bare[0];
  const btn = 'LMHSG'.indexOf((bare.match(/[LMHSG]/) || [])[0]);
  const dirIdx = NORMAL_ORDER.indexOf(dir);
  return [dirIdx < 0 ? 9 : dirIdx, stance, btn < 0 ? 9 : btn];
};

// Universal: Throw, Universal Overhead, Superchat Reversal, Burst
const UNIVERSAL_ORDER = [/throw/i, /overhead/i, /superchat|guard cancel/i, /burst/i];
const universalKey = (m) => {
  const idx = UNIVERSAL_ORDER.findIndex((re) => re.test(m.CHAR_MOVE || ''));
  return idx < 0 ? UNIVERSAL_ORDER.length : idx;
};

// Còn lại: theo input, nút L < M < H < S < G, số so sánh tự nhiên (22 < 214 < 236).
// Chiêu giữ nút "214[L]" so như "214L" để đứng cạnh bản nhấn thường (ngoặc quanh số "[2]8L" là giữ hướng, giữ nguyên)
const HELD_BUTTON = /\[([LMHSG])\]/g;
const inputKey = (m) => shownInput(m).replace(HELD_BUTTON, '$1').replace(/[LMHSG]/g, (c) => 'LMHSG'.indexOf(c));
const isHeld = (m) => (new RegExp(HELD_BUTTON.source).test(shownInput(m)) ? 1 : 0);

const compareIn = (key) => (a, b) => {
  if (key === 'NORMAL') {
    const ka = normalKey(a);
    const kb = normalKey(b);
    for (let i = 0; i < ka.length; i += 1) if (ka[i] !== kb[i]) return ka[i] - kb[i];
  } else if (key === 'UNIVERSAL') {
    const d = universalKey(a) - universalKey(b);
    if (d) return d;
  } else {
    const d = inputKey(a).localeCompare(inputKey(b), 'en', { numeric: true });
    if (d) return d;
    // cùng input: bản nhấn thường trước, bản giữ nút ngay sau
    const h = isHeld(a) - isHeld(b);
    if (h) return h;
  }
  // cùng input: bản gốc trước biến thể "Tên – Buffed/SSR (...)"
  const variant = (m) => (/ – /.test(m.CHAR_MOVE || '') ? 1 : 0);
  return variant(a) - variant(b)
    || String(a.CHAR_MOVE || '').localeCompare(String(b.CHAR_MOVE || ''))
    || (a.id || 0) - (b.id || 0);
};

// [{ key, label, moves }] theo thứ tự mục, bỏ mục rỗng
export const groupMovesBySection = (moves) =>
  MOVE_SECTIONS.map((s) => ({
    ...s,
    moves: moves.filter((m) => getMoveSectionKey(m) === s.key).sort(compareIn(s.key)),
  })).filter((s) => s.moves.length > 0);

/**
 * Vẽ ảnh hitbox của đòn từ dữ liệu game (dùng bởi extract_game_framedata.js).
 *
 * - Prefab (nhân vật / đạn) đọc thành cây Transform (vị trí, góc xoay z, scale) + SpriteRenderer + hộp
 *   (Hitbox / Hurtbox = BoxCollider2D). Clip của Animator animate theo path tính từ GameObject có Animator:
 *   m_PositionCurves / m_ScaleCurves / m_EulerCurves, float m_IsActive, m_Size / m_Offset của collider,
 *   PPtr m_Sprite. Đơn vị world * 100 = pixel (PPU của sprite nhân vật).
 * - Đòn đánh: sprite nhân vật + hurtbox (xanh) + hitbox (đỏ). Chọn frame như Mizuumi: frame active đầu tiên,
 *   thêm 1 ảnh mỗi khi hitbox đổi hình dạng/vị trí (vd Fubuki j.M 3 ảnh), tối đa MAX_IMAGES ảnh.
 * - Đạn: nhân vật ở frame ném đạn (phía sau) + đạn tại điểm Spawner (SpawnPoint.cs: vị trí + góc xoay của
 *   Spawner; targetPointLocked = sinh ở chỗ đối thủ -> đặt cách nhân vật TARGET_DISTANCE) ở frame hitbox
 *   đầu tiên của đạn, kèm hitbox của đạn.
 *   Đạn bay theo spline (CustomArcProjectile, vd sao 214H của Suisei) được mô phỏng theo frame; đạn ở quá cao
 *   so với nhân vật thì vẽ ở frame muộn hơn (lúc đã hạ xuống); đạn che gần hết người nhân vật thì dời sang phải.
 * - leadIn: thêm tư thế chuẩn bị (vd Bijou 236S trước khi lao) đặt bên trái, cách ra một khoảng.
 * - Nền trong suốt, phóng to x2 (giữ nét pixel).
 */
const fs = require('fs');
const path = require('path');

const MAX_IMAGES = 4;
const SCALE = 2;
const PAD = 6; // px (trước khi phóng to)
const UNIT = 100; // pixel / đơn vị world
const TARGET_DISTANCE = 2.2; // đơn vị world, vị trí giả định của đối thủ
const HURT_GUID = 'fd11b92ea500af15a3df9d4bd9af32fc';
const HIT_GUID = '8dffe0574c74f3b36b045d0c17c67d77';
const SPAWN_GUID = '05ba9b1b77c733d79d98236fc3b3841f';
// LinearProjectile.cs: speed (đơn vị/giây, 60 fps), x đổi dấu theo hướng nhân vật
const LINEAR_GUID = '7b5d3b373c8d17f1e3609b6dae267a21';
// SpawnAboveProjectile.cs: vật mọc ở vị trí đối thủ (x + spawnsX), y = mặt đất + 1.09 + spawnsY nếu alwaysSpawnAtGroundLevel
const SPAWN_ABOVE_GUID = 'c8eb433d6e47a1f06c9a1e31fdf67f71';
// CustomArcProjectile.cs: đi theo spline Catmull-Rom qua controlPoints (anh em của nó trong prefab), projectileSpeed / giây
const ARC_GUID = '3c67915621dc29dc2a82143261eb395f';
// Mine.cs: mỗi frame speed *= deceleration rồi đặt vận tốc (đơn vị/giây) -> chậm dần và dừng (mìn Sora 214L/M,
// Ollie 214M/H, vật phóng ra của Pekora 214X)
const MINE_GUID = 'a6812e52370b3df525b92677fc46241e';
const REST_EPS = 0.002; // đơn vị world / frame: coi như đứng yên
// HomingArc.cs (trackOpponent 0): mỗi frame speed.y -= decreaseFactor rồi đặt vận tốc (bom xanh Pekora 22H)
const HOMING_ARC_GUID = '8d3a204976820b29058500cd6caaf4c0';
const LEAD_GAP = 0.25; // khoảng cách (đơn vị world) giữa tư thế chuẩn bị và ảnh chính
const ARC_LOOKAHEAD = 90; // số frame tối đa vẽ muộn hơn khi đạn ở quá cao

// ---------- toán 2D: ma trận affine [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f ----------
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const trs = (pos, deg, sc) => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [c * sc.x, s * sc.x, -s * sc.y, c * sc.y, pos.x, pos.y];
};
const apply = (m, p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
const IDENTITY = [1, 0, 0, 1, 0, 0];

// ---------- đọc YAML của Unity ----------
const docsOf = (txt) => txt.split(/\n--- !u!/).map((d) => {
  const m = d.match(/^(\d+) &(-?\d+)/);
  return { cls: m && m[1], id: m && m[2], body: d };
});
const NUM = '([-\\d.eE+]+|Infinity|-Infinity)';
const vec = (s) => {
  const m = String(s || '').match(new RegExp(`\\{x: ${NUM}, y: ${NUM}(?:, z: ${NUM})?`));
  return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]), z: m[3] != null ? parseFloat(m[3]) : 0 } : null;
};
const field = (body, k) => (body.match(new RegExp('\\n\\s*' + k + ': (.*)')) || [])[1];
const quatZ = (s) => { // góc xoay quanh trục z (độ) từ quaternion
  const m = String(s || '').match(new RegExp(`\\{x: ${NUM}, y: ${NUM}, z: ${NUM}, w: ${NUM}`));
  return m ? (2 * Math.atan2(parseFloat(m[3]), parseFloat(m[4])) * 180) / Math.PI : 0;
};

function indexGuids(dir, ext) {
  const map = {};
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(ext + '.meta')) continue;
    const g = (fs.readFileSync(path.join(dir, f), 'utf8').match(/guid: (\w+)/) || [])[1];
    if (g) map[g] = path.join(dir, f.slice(0, -5));
  }
  return map;
}

// assetsDirs: các thư mục Assets của bản export (texture có thể nằm ở bản export khác prefab/clip)
// ropts.skipSprite(sprite): bỏ không vẽ sprite (vd ảnh collab bỏ lớp chớp trắng toàn màn hình)
function createRenderer(assetsDirs, ropts = {}) {
  const dirs = (Array.isArray(assetsDirs) ? assetsDirs : [assetsDirs]).filter((d) => d && fs.existsSync(d));
  const sub = (name, ext) => Object.assign({}, ...dirs.filter((d) => fs.existsSync(path.join(d, name))).map((d) => indexGuids(path.join(d, name), ext)));
  const spriteFiles = sub('Sprite', '.asset');
  const textureFiles = sub('Texture2D', '.png');
  const spriteCache = {}, treeCache = {}, clipCache = {}, texMeta = {};

  function sprite(guid) {
    if (!guid) return null;
    if (guid in spriteCache) return spriteCache[guid];
    const f = spriteFiles[guid];
    if (!f) return (spriteCache[guid] = null);
    const t = fs.readFileSync(f, 'utf8');
    const rect = t.match(/\n  m_Rect:\n\s+serializedVersion: \d+\n\s+x: ([-\d.]+)\n\s+y: ([-\d.]+)\n\s+width: ([-\d.]+)\n\s+height: ([-\d.]+)/);
    const tex = (t.match(/\n    texture: \{fileID: \d+, guid: (\w+)/) || [])[1];
    if (!rect || !tex || !textureFiles[tex]) return (spriteCache[guid] = null);
    return (spriteCache[guid] = {
      guid, name: path.basename(f, '.asset'), x: +rect[1], y: +rect[2], w: +rect[3], h: +rect[4],
      pivot: vec(field(t, 'm_Pivot')) || { x: 0.5, y: 0.5 },
      ppu: parseFloat(field(t, 'm_PixelsToUnits') || 100),
      texture: textureFiles[tex],
    });
  }

  // Cây GameObject của prefab: node = { name, parent, children, pos, rot, scale, active, sprite, box, kind, strike, animator }
  function tree(prefabFile) {
    if (treeCache[prefabFile]) return treeCache[prefabFile];
    const ds = docsOf(fs.readFileSync(prefabFile, 'utf8'));
    const nodes = {}, trToGo = {};
    for (const d of ds) if (d.cls === '1') nodes[d.id] = { id: d.id, name: field(d.body, 'm_Name'), active: parseFloat(field(d.body, 'm_IsActive') || 1) >= 0.5, children: [] };
    const goOf = (d) => (d.body.match(/m_GameObject: \{fileID: (-?\d+)/) || [])[1];
    for (const d of ds) if ((d.cls === '4' || d.cls === '224') && nodes[goOf(d)]) {
      const n = nodes[goOf(d)];
      trToGo[d.id] = n.id;
      n.father = ((field(d.body, 'm_Father') || '').match(/-?\d+/) || [])[0];
      n.pos = vec(field(d.body, 'm_LocalPosition')) || { x: 0, y: 0 };
      n.scale = vec(field(d.body, 'm_LocalScale')) || { x: 1, y: 1 };
      n.rot = quatZ(field(d.body, 'm_LocalRotation'));
    }
    for (const d of ds) {
      const n = nodes[goOf(d)];
      if (!n) continue;
      if (d.cls === '212') {
        const g = (field(d.body, 'm_Sprite') || '').match(/guid: (\w+)/);
        const ca = (field(d.body, 'm_Color') || '').match(/a: ([-\d.eE]+)/);
        n.sprite = { guid: g && g[1], flipX: field(d.body, 'm_FlipX') === '1', enabled: field(d.body, 'm_Enabled') !== '0', alpha: ca ? parseFloat(ca[1]) : 1 };
      } else if (d.cls === '61') {
        n.box = { offset: vec(field(d.body, 'm_Offset')) || { x: 0, y: 0 }, size: vec(field(d.body, 'm_Size')) || { x: 1, y: 1 } };
      } else if (d.cls === '95') n.animator = true;
      else if (d.cls === '114') {
        const life = field(d.body, 'projectileLifetimeFrames');
        if (life != null) n.life = parseFloat(life);
        if (d.body.includes(HURT_GUID)) {
          n.kind = 'hurt';
          n.flags = Object.fromEntries(['headVulnerable', 'midVulnerable', 'lowVulnerable', 'sweepVulnerable'].map((k) => [k, parseFloat(field(d.body, k) || 1) >= 0.5]));
        } else if (d.body.includes(HIT_GUID)) n.kind = 'hit';
        else if (d.body.includes(SPAWN_GUID)) {
          n.spawn = { locked: field(d.body, 'targetPointLocked') === '1', offset: vec(field(d.body, 'targetPointOffsetFromOtherPlayer')) || { x: 0, y: 0 },
            inheritRot: field(d.body, 'inheritTransformRotation') !== '0' };
        } else if (d.body.includes(LINEAR_GUID)) n.speed = vec(field(d.body, 'speed'));
        else if (d.body.includes(HOMING_ARC_GUID)) n.homing = { speed: vec(field(d.body, 'speed')) || { x: 0, y: 0 }, dec: parseFloat(field(d.body, 'decreaseFactor') || 0) };
        else if (d.body.includes(MINE_GUID)) n.mine = { speed: vec(field(d.body, 'speed')) || { x: 0, y: 0 }, decel: parseFloat(field(d.body, 'deceleration') || 1) };
        else if (d.body.includes(ARC_GUID)) {
          const cp = d.body.match(/\n  controlPoints:\n((?:  - \{fileID: -?\d+\}\n)*)/);
          n.arc = { points: cp ? [...cp[1].matchAll(/fileID: (-?\d+)/g)].map((m) => m[1]) : [], speed: parseFloat(field(d.body, 'projectileSpeed') || 0.05) };
        } else if (d.body.includes(SPAWN_ABOVE_GUID)) {
          n.spawnAbove = { x: parseFloat(field(d.body, 'spawnsX') || 0), y: parseFloat(field(d.body, 'spawnsY') || 0), ground: field(d.body, 'alwaysSpawnAtGroundLevel') === '1' };
        }
      }
    }
    let root = null;
    for (const n of Object.values(nodes)) {
      const p = n.father && trToGo[n.father];
      if (p && nodes[p]) { n.parent = p; nodes[p].children.push(n.id); } else if (!root) root = n.id;
    }
    return (treeCache[prefabFile] = { nodes, root, file: prefabFile });
  }

  // Curve của clip
  function clipData(file) {
    if (!file) return { pos: {}, scale: {}, euler: {}, floats: {}, sprites: {} };
    if (clipCache[file]) return clipCache[file];
    const txt = fs.readFileSync(file, 'utf8');
    const section = (name) => {
      const s = txt.indexOf('\n  ' + name + ':');
      if (s < 0) return '';
      const rest = txt.slice(s + 3);
      const e = rest.search(/\n  [A-Za-z_]+:/);
      return e >= 0 ? rest.slice(0, e) : rest;
    };
    const vectorCurves = (sec) => {
      const out = {};
      for (const chunk of sec.split(/\n  - curve:\n/).slice(1)) {
        const p = ((chunk.match(/\n    path: ?(.*)/) || [])[1] || '').trim();
        const keys = [];
        const re = /time: ([\d.eE+-]+)\n\s+value: (\{[^}]*\})\n\s+inSlope: (\{[^}]*\})\n\s+outSlope: (\{[^}]*\})/g;
        let m;
        while ((m = re.exec(chunk))) keys.push({ t: parseFloat(m[1]), v: vec(m[2]), in: vec(m[3]), out: vec(m[4]) });
        if (keys.length) out[p] = keys;
      }
      return out;
    };
    const floats = {};
    for (const chunk of section('m_FloatCurves').split(/\n  - curve:\n/).slice(1)) {
      const attr = (chunk.match(/\n    attribute: (.+)/) || [])[1];
      const p = ((chunk.match(/\n    path: ?(.*)/) || [])[1] || '').trim();
      if (!attr) continue;
      const keys = [];
      const re = new RegExp(`time: ([\\d.eE+-]+)\\n\\s+value: ${NUM}\\n\\s+inSlope: ${NUM}\\n\\s+outSlope: ${NUM}`, 'g');
      let m;
      while ((m = re.exec(chunk))) keys.push({ t: parseFloat(m[1]), v: parseFloat(m[2]), in: parseFloat(m[3]), out: parseFloat(m[4]) });
      if (keys.length) (floats[p] = floats[p] || {})[attr] = keys;
    }
    const sprites = {};
    for (const chunk of section('m_PPtrCurves').split(/\n  - curve:\n/).slice(1)) {
      const attr = (chunk.match(/\n    attribute: (.+)/) || [])[1];
      const p = ((chunk.match(/\n    path: ?(.*)/) || [])[1] || '').trim();
      if (attr !== 'm_Sprite') continue;
      sprites[p] = [...chunk.matchAll(/time: ([\d.eE+-]+)\n\s+value: \{fileID: -?\d+(?:, guid: (\w+))?/g)].map((x) => [parseFloat(x[1]), x[2] || null]);
    }
    return (clipCache[file] = { pos: vectorCurves(section('m_PositionCurves')), scale: vectorCurves(section('m_ScaleCurves')),
      euler: vectorCurves(section('m_EulerCurves')), floats, sprites });
  }

  // Vị trí của đạn spline sau f frame (CustomArcProjectile.UpdateMe/InitSpline): đoạn i dài d[i], tốc độ chuẩn hoá
  // theo độ dài trung bình; danh sách điểm được chèn thêm bản sao điểm đầu và điểm cuối; tới nút thoát thì đứng yên
  function arcPos(t, n, f) {
    const P = n.arc.points.map((id) => t.nodes[id] && t.nodes[id].pos).filter(Boolean);
    if (P.length < 3) return n.pos;
    const d = [];
    for (let i = 0; i < P.length - 2; i++) d.push(Math.hypot(P[i + 1].x - P[i].x, P[i + 1].y - P[i].y));
    const avg = d.reduce((x, y) => x + y, 0) / d.length;
    const L = [P[0], ...P];
    L.splice(L.length - 1, 0, L[L.length - 1]);
    const exit = L.length - 3;
    const cr = (a, b, c, e, u) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - e) * u * u + (-a + 3 * b - 3 * c + e) * u * u * u);
    let head = 0, u = 0, pos = n.pos;
    for (let k = 0; k < f; k++) {
      u += (head < d.length && d[head] ? avg / d[head] : 1) * n.arc.speed / 60;
      if (u > 1) { u -= 1; head++; if (head === exit) break; }
      const [p0, p1, p2, p3] = [L[head], L[head + 1], L[head + 2], L[head + 3]];
      pos = { x: cr(p0.x, p1.x, p2.x, p3.x, u), y: cr(p0.y, p1.y, p2.y, p3.y, u) };
    }
    return pos;
  }

  // Quãng đường (đơn vị world) của đạn Mine sau f frame: frame k đi speed * decel^k / 60
  const mineShift = (mine, f) => {
    const d = mine.decel, k = d === 1 ? f : (d * (1 - d ** f)) / (1 - d);
    return { x: (mine.speed.x * k) / 60, y: (mine.speed.y * k) / 60 };
  };

  /**
   * Đạn bay tới 1 chỗ rồi đứng yên tới lúc hết giờ: số frame (tính từ lúc sinh) tới khi dừng, không thì null.
   * - Mine: tốc độ giảm dưới REST_EPS / frame (hoặc hết projectileLifetimeFrames, vd Sora 214M vẫn trôi chậm).
   * - CustomArcProjectile: tới nút thoát của spline (state finished) trước khi hết giờ ít nhất 10 frame
   *   (mũi tên Pekora 22S); đạn hết giờ khi còn đang bay thì không tính.
   */
  function restFrame(prefabFile) {
    const t = tree(prefabFile);
    const r = t.nodes[t.root], life = Object.values(t.nodes).map((n) => n.life).find((x) => x != null) ?? Infinity;
    if (r.mine) {
      const v = Math.hypot(r.mine.speed.x, r.mine.speed.y) / 60;
      if (!v || r.mine.decel >= 1) return null;
      const k = Math.ceil(Math.log(REST_EPS / v) / Math.log(r.mine.decel));
      return Math.max(0, Math.min(k, life - 1));
    }
    const a = Object.values(t.nodes).find((n) => n.arc);
    if (!a) return null;
    const P = a.arc.points.map((id) => t.nodes[id] && t.nodes[id].pos).filter(Boolean);
    if (P.length < 3) return null;
    const d = [];
    for (let i = 0; i < P.length - 2; i++) d.push(Math.hypot(P[i + 1].x - P[i].x, P[i + 1].y - P[i].y));
    const avg = d.reduce((x, y) => x + y, 0) / d.length, exit = P.length + 2 - 3;
    let head = 0, u = 0;
    for (let k = 1; k <= Math.min(life, 600); k++) {
      u += (head < d.length && d[head] ? avg / d[head] : 1) * a.arc.speed / 60;
      if (u > 1) { u -= 1; head++; if (head === exit) return k + 10 <= life ? k : null; }
    }
    return null;
  }

  // Curve kiểu Unity (Hermite, slope vô hạn = giữ giá trị) tại frame f (60 fps)
  const evalKeys = (keys, f, comp) => {
    const t = f / 60, val = (k) => (comp ? k.v[comp] : k.v), sl = (k, w) => (comp ? k[w][comp] : k[w]);
    if (t <= keys[0].t + 1e-6) return val(keys[0]);
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i], b = keys[i + 1];
      if (t > b.t + 1e-6) continue;
      if (Math.abs(t - b.t) <= 1e-6) return val(b);
      const m0 = sl(a, 'out'), m1 = sl(b, 'in');
      if (!Number.isFinite(m0) || !Number.isFinite(m1)) return val(a);
      const dt = b.t - a.t, s = (t - a.t) / dt;
      const h00 = 2 * s ** 3 - 3 * s ** 2 + 1, h10 = s ** 3 - 2 * s ** 2 + s, h01 = -2 * s ** 3 + 3 * s ** 2, h11 = s ** 3 - s ** 2;
      return h00 * val(a) + h10 * dt * m0 + h01 * val(b) + h11 * dt * m1;
    }
    return val(keys[keys.length - 1]);
  };
  const stepKeys = (keys, f) => { let v = keys[0].v; for (const k of keys) if (k.t * 60 <= f + 0.01) v = k.v; return v; };

  /**
   * Dựng cảnh của 1 prefab tại frame f: các lớp sprite + hộp (toạ độ world) + ma trận từng node theo path.
   * opts: { base: ma trận gốc, onlyRootSprite (nhân vật: chỉ sprite chính), hurt: vẽ hurtbox, hitFilter }
   */
  function scene(t, clipFile, f, opts = {}) {
    const clip = clipData(clipFile);
    const layers = [], boxes = [], matrices = {};
    const animNode = Object.values(t.nodes).find((n) => n.animator) || t.nodes[t.root];
    // node tắt vẫn tính ma trận (Spawner thường chỉ bật đúng frame sinh đạn), chỉ không vẽ
    const walk = (id, parentM, relPath, underAnim, hidden = false) => {
      const n = t.nodes[id];
      const isAnim = n.id === animNode.id;
      const p = isAnim ? '' : underAnim ? (relPath ? relPath + '/' : '') + n.name : null;
      const fl = (p != null && clip.floats[p]) || {};
      const active = !hidden && (fl.m_IsActive ? stepKeys(fl.m_IsActive, f) >= 0.5 : n.active);
      const pk = p != null && clip.pos[p], sk = p != null && clip.scale[p], ek = p != null && clip.euler[p];
      const pos = pk ? { x: evalKeys(pk, f, 'x'), y: evalKeys(pk, f, 'y') } : n.arc ? arcPos(t, n, f) : n.pos || { x: 0, y: 0 };
      const sc = sk ? { x: evalKeys(sk, f, 'x'), y: evalKeys(sk, f, 'y') } : n.scale || { x: 1, y: 1 };
      const rot = ek ? evalKeys(ek, f, 'z') : n.rot || 0;
      const m = id === t.root ? mul(parentM, trs({ x: 0, y: 0 }, 0, sc)) : mul(parentM, trs(pos, rot, sc));
      matrices[p != null ? p : n.name] = m;
      const num = (k, d) => (fl[k] ? evalKeys(fl[k], f) : d);
      if (!active) { for (const c of n.children) walk(c, m, p, underAnim || isAnim, true); return; }
      // HitboxDrawer / PreviewCharacter / GrabPreview: sprite chỉ dùng trong editor; Shadow: bóng đổ (game tô đen)
      if (n.sprite && n.sprite.enabled && !/drawer|preview|^shadow(?![a-z])/i.test(n.name) && (!opts.onlyRootSprite || id === t.root)) {
        const keys = p != null && clip.sprites[p];
        let g = n.sprite.guid;
        if (keys) for (const [kt, kg] of keys) if (kt * 60 <= f + 0.01) g = kg;
        const sp = sprite(g);
        const flip = fl.m_FlipX ? stepKeys(fl.m_FlipX, f) >= 0.5 : n.sprite.flipX;
        // ropts.respectAlpha: sprite trong suốt (m_Color.a ~ 0, kể cả do clip đặt) không hiện trong game -> không vẽ
        const alpha = ropts.respectAlpha ? (fl['m_Color.a'] ? evalKeys(fl['m_Color.a'], f) : n.sprite.alpha) : 1;
        // sprite "empty" (ô trong suốt, vd frame 0 của bắp ngô/Oruyanke Fubuki 236X) = chưa hiện -> không tính là có sprite
        if (sp && sp.name !== 'empty' && alpha > 0.05 && !(ropts.skipSprite && ropts.skipSprite(sp))) layers.push({ name: p != null ? p : n.name, root: id === t.root, sprite: sp, m: flip ? mul(m, [-1, 0, 0, 1, 0, 0]) : m });
      }
      if (n.box && (n.kind === 'hit' || (n.kind === 'hurt' && opts.hurt)) && (!opts.hitFilter || n.kind !== 'hit' || opts.hitFilter(n.name))) {
        const strike = n.kind !== 'hurt' || ['headVulnerable', 'midVulnerable', 'lowVulnerable', 'sweepVulnerable'].some((k) => (fl[k] ? stepKeys(fl[k], f) >= 0.5 : n.flags[k]));
        const size = { x: num('m_Size.x', n.box.size.x), y: num('m_Size.y', n.box.size.y) };
        const off = { x: num('m_Offset.x', n.box.offset.x), y: num('m_Offset.y', n.box.offset.y) };
        if (strike && Math.abs(size.x * sc.x) > 1e-4 && Math.abs(size.y * sc.y) > 1e-4) {
          const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => apply(m, { x: off.x + (u * size.x) / 2, y: off.y + (v * size.y) / 2 }));
          boxes.push({ kind: n.kind, name: n.name, pts });
        }
      }
      for (const c of n.children) walk(c, m, p, underAnim || isAnim);
    };
    walk(t.root, opts.base || IDENTITY, '', t.root === animNode.id);
    return { layers, boxes, matrices, floats: clip.floats };
  }

  // hitbox trên người nhân vật: tên Hitbox, Hitbox2... (bỏ HitboxRaycast)
  const charHit = (name) => /^Hitbox\d*$/i.test(name);
  // Sprite chính + sprite con chạm vào hitbox (tóc/vũ khí/hiệu ứng chém là phần của đòn, vd AttackHair của Aki 3M);
  // sprite con khác (vật trang trí, nhân vật phụ chờ sẵn...) bỏ qua
  const bbox = (pts) => ({ x0: Math.min(...pts.map((q) => q.x)), x1: Math.max(...pts.map((q) => q.x)), y0: Math.min(...pts.map((q) => q.y)), y1: Math.max(...pts.map((q) => q.y)) });
  const spriteBox = (L) => {
    const sp = L.sprite, px = sp.pivot.x * sp.w, py = sp.pivot.y * sp.h;
    return bbox([[0, 0], [sp.w, 0], [sp.w, sp.h], [0, sp.h]].map(([x, y]) => apply(L.m, { x: (x - px) / sp.ppu, y: (y - py) / sp.ppu })));
  };
  const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const charScene = (prefabFile, clipFile, f) => {
    const sc = scene(tree(prefabFile), clipFile, f, { hurt: true, hitFilter: charHit });
    const hits = sc.boxes.filter((b) => b.kind === 'hit').map((b) => bbox(b.pts));
    sc.layers = sc.layers.filter((L) => L.root || hits.some((h) => overlap(h, spriteBox(L))));
    return sc;
  };

  // Chọn frame (giống Mizuumi): đầu mỗi cửa sổ active + mỗi khi hitbox đổi hình dạng/vị trí
  function pickFrames(prefabFile, clipFile, hits) {
    const frames = [];
    let prevSig = null, prevF = -2;
    const active = [...new Set(hits.flatMap((h) => Array.from({ length: h.end - h.start + 1 }, (_, i) => h.start + i)))].sort((a, b) => a - b);
    for (const f of active) {
      const hb = charScene(prefabFile, clipFile, f).boxes.filter((b) => b.kind === 'hit');
      if (!hb.length) { prevSig = null; prevF = f; continue; }
      const sig = hb.map((b) => b.pts.map((q) => `${Math.round(q.x * 50)},${Math.round(q.y * 50)}`).join(';')).sort().join('|');
      if (f !== prevF + 1 || sig !== prevSig) frames.push(f);
      prevSig = sig; prevF = f;
    }
    if (frames.length <= MAX_IMAGES) return frames;
    return Array.from({ length: MAX_IMAGES }, (_, i) => frames[Math.round((i * (frames.length - 1)) / (MAX_IMAGES - 1))]);
  }

  // Ma trận gốc của vật được sinh: điểm Spawner tại frame bắn (SpawnPoint.SpawnAtPoint).
  // base: ma trận gốc của prefab chứa Spawner (nhân vật = IDENTITY, vật gọi ra = vị trí của nó)
  function spawnBase(prefabFile, clipFile, f, spawnerPath, base = IDENTITY) {
    const t = tree(prefabFile);
    if (!spawnerPath) return base; // vật sinh ra khi nổ: đặt tại chỗ vật gốc
    const sc = scene(t, clipFile, f, { onlyRootSprite: true, base });
    const m = sc.matrices[spawnerPath] || sc.matrices[spawnerPath.split('/').pop()];
    const node = Object.values(t.nodes).find((n) => n.name === spawnerPath.split('/').pop() && n.spawn);
    const fl = sc.floats[spawnerPath] || {};
    const locked = fl.targetPointLocked ? stepKeys(fl.targetPointLocked, f) >= 0.5 : node && node.spawn && node.spawn.locked;
    if (locked) {
      // vị trí đối thủ giả định (đứng cách nhân vật TARGET_DISTANCE, cùng độ cao gốc)
      const o = (node && node.spawn.offset) || { x: 0, y: 0 };
      return trs({ x: TARGET_DISTANCE + o.x, y: o.y }, 0, { x: 1, y: 1 });
    }
    if (!m) return null;
    // clip có thể ghi đè inheritTransformRotation (Suisei 22S: SpawnPoint xoay 270° nhưng sao chổi không xoay theo)
    const inherit = fl.inheritTransformRotation ? stepKeys(fl.inheritTransformRotation, f) >= 0.5 : !node || node.spawn.inheritRot;
    const rot = inherit ? (Math.atan2(m[1], m[0]) * 180) / Math.PI : 0;
    return trs({ x: m[4], y: m[5] }, rot, { x: 1, y: 1 });
  }

  async function texture(file) {
    if (!texMeta[file]) texMeta[file] = await require('sharp')(file).metadata();
    return texMeta[file];
  }

  // Cắt sprite khỏi sprite sheet + bỏ viền trong suốt; trả về ảnh và hình chữ nhật (đơn vị local của sprite)
  async function spriteImage(sp) {
    const sharp = require('sharp');
    const meta = await texture(sp.texture);
    const left = Math.max(0, Math.round(sp.x)), top = Math.max(0, Math.round(meta.height - sp.y - sp.h));
    const width = Math.min(meta.width - left, Math.round(sp.w)), height = Math.min(meta.height - top, Math.round(sp.h));
    if (width <= 0 || height <= 0) return null;
    const crop = await sharp(sp.texture).extract({ left, top, width, height }).png().toBuffer();
    // sprite trong suốt hoàn toàn (frame trống) -> bỏ, không thì nó nới rộng khung ảnh
    const st = await sharp(crop).ensureAlpha().stats();
    if (st.channels[3] && st.channels[3].max === 0) return null;
    const trim = await sharp(crop).trim({ threshold: 0 }).toBuffer({ resolveWithObject: true }).catch(() => null);
    let x0 = 0, yTop = 0, w = width, h = height, data = crop;
    if (trim && trim.info.trimOffsetLeft != null) { x0 = -trim.info.trimOffsetLeft; yTop = -trim.info.trimOffsetTop; w = trim.info.width; h = trim.info.height; data = trim.data; }
    // toạ độ local (đơn vị world của sprite, gốc = pivot, y hướng lên)
    const px = sp.pivot.x * sp.w, py = sp.pivot.y * sp.h;
    return { data, w, h, ppu: sp.ppu, x0:(x0 - px) / sp.ppu, x1: (x0 + w - px) / sp.ppu, y1: (sp.h - yTop - py) / sp.ppu, y0: (sp.h - yTop - h - py) / sp.ppu };
  }

  // Vẽ các lớp + hộp ra PNG
  async function renderParts(parts, outFile) {
    const sharp = require('sharp');
    const imgs = [];
    for (const L of parts.layers) {
      const im = await spriteImage(L.sprite);
      if (!im) continue;
      const corners = [[im.x0, im.y0], [im.x1, im.y0], [im.x1, im.y1], [im.x0, im.y1]].map(([x, y]) => apply(L.m, { x, y }));
      imgs.push({ im, m: L.m, corners, L });
    }
    if (!imgs.length) return false;
    const box = (ps) => ({ x0: Math.min(...ps.map((q) => q.x)), x1: Math.max(...ps.map((q) => q.x)), y0: Math.min(...ps.map((q) => q.y)), y1: Math.max(...ps.map((q) => q.y)) });
    const shiftX = (dx, its, bs) => {
      for (const i of its) { i.m = mul(trs({ x: dx, y: 0 }, 0, { x: 1, y: 1 }), i.m); i.corners = i.corners.map((q) => ({ x: q.x + dx, y: q.y })); }
      for (const b of bs) b.pts = b.pts.map((q) => ({ x: q.x + dx, y: q.y }));
    };
    // đạn che gần hết người nhân vật (hurtbox; đang bất tử thì khung sprite nhân vật) -> dời đạn sang phải để vẫn
    // thấy nhân vật (vd Kurokami 236S của Fubuki)
    const rootImg = imgs.find((i) => i.L.root && !(parts.movable && parts.movable.has(i.L)));
    const C = parts.avoid || (rootImg ? box(rootImg.corners) : null);
    if (parts.movable && C) {
      const its = imgs.filter((i) => parts.movable.has(i.L)), bs = parts.boxes.filter((b) => parts.movable.has(b));
      if (its.length || bs.length) {
        const P = box([...its.flatMap((i) => i.corners), ...bs.flatMap((b) => b.pts)]);
        const ix = Math.max(0, Math.min(P.x1, C.x1) - Math.max(P.x0, C.x0)), iy = Math.max(0, Math.min(P.y1, C.y1) - Math.max(P.y0, C.y0));
        const dx = C.x0 + 0.6 * (C.x1 - C.x0) - P.x0;
        if (ix * iy > 0.5 * (C.x1 - C.x0) * (C.y1 - C.y0) && dx > 0) {
          shiftX(dx, its, bs);
          if (process.env.HB_LOG) console.log(`  · dời đạn sang phải ${dx.toFixed(2)}: ${path.basename(path.dirname(outFile))}/${path.basename(outFile)}`);
        }
      }
    }
    // tư thế chuẩn bị (leadIn): đặt bên trái ảnh chính, cách LEAD_GAP, vẽ phía sau
    if (parts.lead && parts.lead.length) {
      const lead = [];
      for (const L of parts.lead) {
        const im = await spriteImage(L.sprite);
        if (im) lead.push({ im, m: L.m, L, corners: [[im.x0, im.y0], [im.x1, im.y0], [im.x1, im.y1], [im.x0, im.y1]].map(([x, y]) => apply(L.m, { x, y })) });
      }
      if (lead.length) {
        const main = box([...imgs.flatMap((i) => i.corners), ...parts.boxes.flatMap((b) => b.pts)]);
        shiftX(main.x0 - LEAD_GAP - box(lead.flatMap((i) => i.corners)).x1, lead, []);
        imgs.unshift(...lead);
      }
    }
    const pts = [...imgs.flatMap((i) => i.corners), ...parts.boxes.flatMap((b) => b.pts)].map((q) => ({ x: q.x * UNIT, y: q.y * UNIT }));
    let minX = Math.floor(Math.min(...pts.map((q) => q.x)) - PAD), maxX = Math.ceil(Math.max(...pts.map((q) => q.x)) + PAD);
    let minY = Math.floor(Math.min(...pts.map((q) => q.y)) - PAD), maxY = Math.ceil(Math.max(...pts.map((q) => q.y)) + PAD);
    // parts.crop {x0,x1,y0,y1} (đơn vị world): chỉ lấy 1 vùng (vd sóng Kanata cố tình phủ kín sân -> lấy đoạn gần collab)
    if (parts.crop) {
      const c = parts.crop;
      if (c.x0 != null) minX = Math.max(minX, Math.floor(c.x0 * UNIT));
      if (c.x1 != null) maxX = Math.min(maxX, Math.ceil(c.x1 * UNIT));
      if (c.y0 != null) minY = Math.max(minY, Math.floor(c.y0 * UNIT));
      if (c.y1 != null) maxY = Math.min(maxY, Math.ceil(c.y1 * UNIT));
    }
    const W = maxX - minX, H = maxY - minY;
    if (W > 4000 || H > 4000) return false;
    const comps = [];
    for (const { im, m } of imgs) {
      // scale + lật theo ma trận, xoay nếu có (ảnh pixel: nearest)
      const sx = Math.hypot(m[0], m[1]) * (m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1), sy = Math.hypot(m[2], m[3]);
      const ang = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
      const k = UNIT / im.ppu; // pixel sprite -> pixel ảnh
      const tw = Math.max(1, Math.round(im.w * Math.abs(sx) * k)), th = Math.max(1, Math.round(im.h * sy * k));
      let img = sharp(im.data).resize(tw, th, { kernel: 'nearest', fit: 'fill' });
      if (sx < 0) img = sharp(await img.png().toBuffer()).flop();
      let buf = await img.png().toBuffer();
      if (Math.abs(ang) > 0.5 && Math.abs(Math.abs(ang) - 180) > 0.5) buf = await sharp(buf).rotate(-ang, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      else if (Math.abs(Math.abs(ang) - 180) <= 0.5) buf = await sharp(buf).rotate(180).png().toBuffer();
      const meta = await sharp(buf).metadata();
      const c = apply(m, { x: (im.x0 + im.x1) / 2, y: (im.y0 + im.y1) / 2 });
      const left = Math.round(c.x * UNIT - minX - meta.width / 2), top = Math.round(maxY - c.y * UNIT - meta.height / 2);
      if (left < 0 || top < 0 || left + meta.width > W || top + meta.height > H) {
        // ảnh xoay có thể lẹm 1px ra ngoài khung -> cắt bớt
        const l = Math.max(0, -left), tp = Math.max(0, -top);
        const w2 = Math.min(meta.width - l, W - Math.max(0, left)), h2 = Math.min(meta.height - tp, H - Math.max(0, top));
        if (w2 <= 0 || h2 <= 0) continue;
        buf = await sharp(buf).extract({ left: l, top: tp, width: w2, height: h2 }).png().toBuffer();
      }
      comps.push({ input: buf, left: Math.max(0, left), top: Math.max(0, top) });
    }
    const base = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comps).png().toBuffer();
    const big = await sharp(base).resize(W * SCALE, H * SCALE, { kernel: 'nearest' }).png().toBuffer();
    const poly = (b, fill, stroke) => `<polygon points="${b.pts.map((q) => `${((q.x * UNIT - minX) * SCALE).toFixed(1)},${((maxY - q.y * UNIT) * SCALE).toFixed(1)}`).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linejoin="miter"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${H * SCALE}">`
      + parts.boxes.filter((b) => b.kind === 'hurt').map((b) => poly(b, 'rgba(74,222,128,0.28)', '#4ade80')).join('')
      + parts.boxes.filter((b) => b.kind === 'hit').map((b) => poly(b, 'rgba(239,68,68,0.32)', '#ef4444')).join('')
      + '</svg>';
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    await sharp(big).composite([{ input: Buffer.from(svg) }]).png({ palette: true, compressionLevel: 9 }).toFile(outFile);
    return true;
  }

  // Ảnh đòn đánh: nhân vật tại frame f
  // opts.leadIn: frame tư thế chuẩn bị (chỉ sprite nhân vật, không hộp) đặt bên trái
  const renderFrame = (prefabFile, clipFile, f, outFile, opts = {}) => {
    // allLayers: vẽ mọi sprite đang bật (ảnh tư thế collab mà sprite chính nằm ở object con, vd bàn bài tarot của Mio)
    // opts.hits: kèm hitbox (collab ghép từ nhiều sprite, vd R-TRUS: charScene sẽ bỏ mất tay/chân không chạm hitbox)
    const parts = opts.allLayers ? scene(tree(prefabFile), clipFile, f, { hurt: true, hitFilter: opts.hits ? charHit : () => false }) : charScene(prefabFile, clipFile, f);
    if (opts.leadIn != null) parts.lead = charScene(prefabFile, clipFile, opts.leadIn).layers.filter((L) => L.root);
    if (opts.crop) parts.crop = opts.crop;
    return renderParts(parts, outFile);
  };

  /**
   * Ảnh đạn: nhân vật ở frame ném (phía sau) + các đạn sinh ra ở frame đó.
   * shots: [{ spawnerPath, prefab, clip, frame }] (frame = frame hitbox đầu tiên trong clip của đạn)
   */
  // opts.keepPlace: giữ đúng vị trí đạn so với nhân vật (đòn thường: tầm với quan trọng hơn) -> không dời sang phải
  async function renderProjectile(prefabFile, clipFile, f, shots, outFile, opts = {}) {
    const ch = opts.allLayers ? scene(tree(prefabFile), clipFile, f, { hurt: true, hitFilter: charHit }) : charScene(prefabFile, clipFile, f);
    const parts = { layers: [...ch.layers], boxes: [...ch.boxes], crop: opts.crop };
    // thân nhân vật = hợp các hurtbox (để biết đạn có ở quá cao / che người không)
    const hurt = ch.boxes.filter((b) => b.kind === 'hurt').flatMap((b) => b.pts);
    const body = hurt.length ? { x0: Math.min(...hurt.map((q) => q.x)), x1: Math.max(...hurt.map((q) => q.x)), y0: Math.min(...hurt.map((q) => q.y)), y1: Math.max(...hurt.map((q) => q.y)) } : null;
    const hitBottom = (sc) => { const ys = sc.boxes.filter((b) => b.kind === 'hit').flatMap((b) => b.pts.map((q) => q.y)); return ys.length ? Math.min(...ys) : null; };
    // đặt vật tại Spawner của vật cha; vật không có hitbox mà có chain -> vẽ vật + vật nó sinh ra
    // trả về { layers, boxes } của vật (và các vật nó sinh ra), null nếu không có hitbox nào
    const place = (s, parent, depth) => {
      if (depth > 3) return null;
      let base = spawnBase(parent.prefab, parent.clip, parent.frame, s.spawnerPath, parent.base);
      if (!base) return null;
      const t = tree(s.prefab), v = t.nodes[t.root].speed, above = t.nodes[t.root].spawnAbove, mine = t.nodes[t.root].mine, ha = t.nodes[t.root].homing;
      // SpawnAboveProjectile: gốc nhân vật đứng = mặt đất + 1 -> mặt đất + 1.09 + spawnsY = gốc đối thủ + 0.09 + spawnsY.
      // Vật rơi từ trên cao (spawnsY lớn, vd Muki Pound của Aki) -> vẽ lúc rơi tới ngang đối thủ
      if (above) base = trs({ x: TARGET_DISTANCE + above.x, y: above.ground ? 0.09 + above.y : above.y > 2 ? 0 : above.y }, 0, { x: 1, y: 1 });
      // đạn bay thẳng (LinearProjectile): dời theo vận tốc tới frame vẽ (speed tính theo giây, 60 fps)
      // đạn Mine: chậm dần theo deceleration
      const at = (fr) => {
        const dv = v ? { x: (v.x * fr) / 60, y: (v.y * fr) / 60 } : mine ? mineShift(mine, fr) : null;
        // HomingArc: frame k đi (speed.y - k * decreaseFactor) / 60 theo y
        const hv = ha ? { x: (ha.speed.x * fr) / 60, y: (ha.speed.y * fr - (ha.dec * fr * (fr + 1)) / 2) / 60 } : null;
        const b = (dv || hv) && fr > 0 ? mul(trs(dv || hv, 0, { x: 1, y: 1 }), base) : base;
        return { fr, b, sc: scene(t, s.clip, fr, { base: b }) };
      };
      // s.after: vẽ vật đang bay/đang nằm chờ, s.after frame sau khi sinh (chỉ vật này, không vẽ vật nó sinh ra);
      // vật không có hitbox vẫn vẽ (bom chưa nổ) -> ảnh "đang bay" / "đặt xuống"
      if (s.after != null && depth === 0) {
        const c = at(s.frame + s.after);
        return c.sc.layers.length ? { layers: [...c.sc.layers], boxes: c.sc.boxes.filter((b) => b.kind === 'hit') } : null;
      }
      // đạn bay tới 1 chỗ rồi đứng yên (s.rest: mìn Sora 214L/M, mũi tên Pekora 22S) -> vẽ ở chỗ dừng
      const rf = s.rest && depth === 0 ? restFrame(s.prefab) : null;
      if (rf != null) {
        const cur = at(s.frame + rf);
        const out = { layers: [...cur.sc.layers], boxes: cur.sc.boxes.filter((b) => b.kind === 'hit') };
        for (const c of s.chain || []) {
          const sub = place(c, { prefab: s.prefab, clip: s.clip, frame: cur.fr, base: cur.b }, depth + 1);
          if (sub) { out.layers.push(...sub.layers); out.boxes.push(...sub.boxes); }
        }
        if (out.boxes.length) return out;
      }
      // frame hitbox đầu mà vật chưa có sprite (vd Muki frame 0) -> lấy frame gần nhất có cả sprite lẫn hitbox
      let cur = at(s.frame);
      // ảnh đạn đang bay (ownOnly): frame đầu tiên đạn có hitbox của chính nó (kể cả hitbox 0 damage kích nổ)
      if (s.ownOnly && !cur.sc.boxes.some((x) => x.kind === 'hit')) {
        for (let fr = s.frame + 1; fr <= s.frame + 60; fr++) {
          const c = at(fr);
          if (c.sc.layers.length && c.sc.boxes.some((x) => x.kind === 'hit')) { cur = c; break; }
        }
      }
      for (let fr = s.frame + 1; !cur.sc.layers.length && fr <= s.frame + 10; fr++) {
        const c = at(fr);
        if (c.sc.layers.length && c.sc.boxes.some((x) => x.kind === 'hit')) cur = c;
      }
      // đạn sinh ở trên cao rồi hạ xuống (vd sao 214H của Suisei): hitbox còn cao hơn đầu nhân vật -> vẽ ở frame
      // muộn hơn, lúc đạn đã xuống ngang người (hoặc thấp nhất trong ARC_LOOKAHEAD frame)
      const b0 = body && depth === 0 ? hitBottom(cur.sc) : null;
      if (b0 != null && b0 > body.y1 + 0.5) {
        let best = cur, bestB = b0;
        for (let fr = cur.fr + 1; fr <= cur.fr + ARC_LOOKAHEAD; fr++) {
          const c = at(fr), cb = hitBottom(c.sc);
          if (cb == null || !c.sc.layers.length) continue;
          if (cb < bestB - 1e-3) { best = c; bestB = cb; }
          if (cb <= body.y1) break;
        }
        cur = best;
      }
      const pr = cur.sc;
      const out = { layers: [...pr.layers], boxes: pr.boxes.filter((b) => b.kind === 'hit') };
      for (const c of s.chain || []) {
        const sub = place(c, { prefab: s.prefab, clip: s.clip, frame: cur.fr, base: cur.b }, depth + 1);
        if (sub) { out.layers.push(...sub.layers); out.boxes.push(...sub.boxes); }
      }
      return out.boxes.length ? out : null;
    };
    let any = false;
    const movable = new Set();
    for (const s of shots) {
      // s.spawnLocal: frame sinh riêng của đạn (ảnh gộp nhiều đạn sinh ở các frame khác nhau, vd 4 mũi tên Pekora 22S)
      const got = place(s, { prefab: prefabFile, clip: clipFile, frame: s.spawnLocal ?? f, base: IDENTITY }, 0);
      if (got) {
        parts.layers.push(...got.layers); parts.boxes.push(...got.boxes); any = true;
        for (const x of [...got.layers, ...got.boxes]) movable.add(x);
      }
    }
    if (!any) return false;
    if (opts.dryRun) return true; // chỉ kiểm tra có hitbox để vẽ
    return renderParts(opts.keepPlace ? parts : { ...parts, movable, avoid: body }, outFile);
  }

  return { pickFrames, renderFrame, renderProjectile, renderParts, scene, tree, sprite, spawnBase, charScene, restFrame };
}

module.exports = { createRenderer, MAX_IMAGES };

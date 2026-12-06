/**
 * Vẽ ảnh hitbox của đòn từ dữ liệu game (dùng bởi extract_game_framedata.js).
 *
 * - Sprite: curve PPtr m_Sprite của clip (path rỗng = SpriteRenderer gốc) -> Sprite/*.asset (rect, pivot, PPU)
 *   -> Texture2D/*.png (sprite sheet).
 * - Hộp: GameObject Hitboxes/HitboxN, Hurtboxes/HurtboxN là BoxCollider2D 1x1, vị trí/kích thước do Transform
 *   (m_LocalPosition / m_LocalScale) quyết định, clip animate qua m_PositionCurves / m_ScaleCurves; vài clip
 *   animate thêm m_Size / m_Offset của collider. Đơn vị world * PPU (100) = pixel của sprite.
 * - Chọn frame giống Mizuumi: frame active đầu tiên, thêm 1 ảnh mỗi khi hình dạng/vị trí hitbox đổi
 *   trong các frame active (vd Fubuki j.M có 3 ảnh), tối đa MAX_IMAGES ảnh.
 * - Màu như Mizuumi: hurtbox xanh lá, hitbox đỏ, nền trong suốt, phóng to x2 (giữ nét pixel).
 */
const fs = require('fs');
const path = require('path');

const MAX_IMAGES = 4;
const SCALE = 2;
const PAD = 6; // px (trước khi phóng to)

// ---------- đọc YAML của Unity (đủ dùng cho prefab / clip / sprite) ----------
const docsOf = (txt) => txt.split(/\n--- !u!/).map((d) => {
  const m = d.match(/^(\d+) &(-?\d+)/);
  return { cls: m && m[1], id: m && m[2], body: d };
});
const vec = (s) => {
  const m = String(s || '').match(/\{x: ([-\d.eE+]+|Infinity|-Infinity), y: ([-\d.eE+]+|Infinity|-Infinity)(?:, z: ([-\d.eE+]+|Infinity|-Infinity))?/);
  return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : null;
};
const field = (body, k) => (body.match(new RegExp('\\n\\s*' + k + ': (.*)')) || [])[1];

// guid -> file trong 1 thư mục (đọc .meta)
function indexGuids(dir, ext) {
  const map = {};
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(ext + '.meta')) continue;
    const g = (fs.readFileSync(path.join(dir, f), 'utf8').match(/guid: (\w+)/) || [])[1];
    if (g) map[g] = path.join(dir, f.slice(0, -5));
  }
  return map;
}

function createRenderer(assetsDir) {
  const spriteFiles = indexGuids(path.join(assetsDir, 'Sprite'), '.asset');
  const textureFiles = indexGuids(path.join(assetsDir, 'Texture2D'), '.png');
  const spriteCache = {}, geomCache = {}, clipCache = {}, texMeta = {};

  function sprite(guid) {
    if (guid in spriteCache) return spriteCache[guid];
    const f = spriteFiles[guid];
    if (!f) return (spriteCache[guid] = null);
    const t = fs.readFileSync(f, 'utf8');
    const rect = t.match(/\n  m_Rect:\n\s+serializedVersion: \d+\n\s+x: ([-\d.]+)\n\s+y: ([-\d.]+)\n\s+width: ([-\d.]+)\n\s+height: ([-\d.]+)/);
    const tex = (t.match(/\n    texture: \{fileID: \d+, guid: (\w+)/) || [])[1];
    if (!rect || !tex || !textureFiles[tex]) return (spriteCache[guid] = null);
    return (spriteCache[guid] = {
      x: +rect[1], y: +rect[2], w: +rect[3], h: +rect[4],
      pivot: vec(field(t, 'm_Pivot')) || { x: 0.5, y: 0.5 },
      ppu: parseFloat(field(t, 'm_PixelsToUnits') || 100),
      texture: textureFiles[tex],
    });
  }

  // Hộp mặc định trong prefab nhân vật: tên GameObject -> {pos, scale, offset, size, active, kind, flags}
  function geometry(prefabFile, hurtGuid, hitGuid) {
    if (geomCache[prefabFile]) return geomCache[prefabFile];
    const ds = docsOf(fs.readFileSync(prefabFile, 'utf8'));
    const byId = Object.fromEntries(ds.filter((d) => d.id).map((d) => [d.id, d]));
    const goName = {}, goActive = {};
    for (const d of ds) if (d.cls === '1') { goName[d.id] = field(d.body, 'm_Name'); goActive[d.id] = parseFloat(field(d.body, 'm_IsActive') || 1) >= 0.5; }
    const boxes = {};
    const get = (n) => (boxes[n] = boxes[n] || { name: n, pos: { x: 0, y: 0 }, scale: { x: 1, y: 1 }, offset: { x: 0, y: 0 }, size: { x: 1, y: 1 } });
    for (const d of ds) {
      const go = (d.body.match(/m_GameObject: \{fileID: (-?\d+)/) || [])[1];
      const n = goName[go];
      if (!n) continue;
      if (d.cls === '4' || d.cls === '224') {
        const fa = (field(d.body, 'm_Father') || '').match(/-?\d+/);
        const fGo = fa && byId[fa[0]] && (byId[fa[0]].body.match(/m_GameObject: \{fileID: (-?\d+)/) || [])[1];
        const parent = goName[fGo];
        if (!/^(Hitboxes|Hurtboxes)$/.test(parent || '') && !/^(Hitboxes|Hurtboxes)$/.test(n)) continue;
        const b = get(n);
        b.parent = parent; b.active = goActive[go];
        b.pos = vec(field(d.body, 'm_LocalPosition')) || b.pos;
        b.scale = vec(field(d.body, 'm_LocalScale')) || b.scale;
      } else if (d.cls === '61' && boxes[n]) {
        boxes[n].offset = vec(field(d.body, 'm_Offset')) || boxes[n].offset;
        boxes[n].size = vec(field(d.body, 'm_Size')) || boxes[n].size;
      } else if (d.cls === '114' && boxes[n]) {
        if (d.body.includes(hurtGuid)) {
          boxes[n].kind = 'hurt';
          const flag = (k) => parseFloat(field(d.body, k) || 1) >= 0.5;
          boxes[n].strike = ['headVulnerable', 'midVulnerable', 'lowVulnerable', 'sweepVulnerable'].some(flag);
        } else if (d.body.includes(hitGuid)) boxes[n].kind = 'hit';
      }
    }
    return (geomCache[prefabFile] = boxes);
  }

  // Curve của clip: float (step/hermite), vector (position/scale), sprite
  function clipData(file) {
    if (clipCache[file]) return clipCache[file];
    const txt = fs.readFileSync(file, 'utf8');
    const section = (name, next) => {
      const s = txt.indexOf('\n  ' + name + ':');
      if (s < 0) return '';
      const e = txt.indexOf('\n  ' + next + ':', s);
      return txt.slice(s, e > s ? e : undefined);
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
    const pos = vectorCurves(section('m_PositionCurves', 'm_ScaleCurves'));
    const scale = vectorCurves(section('m_ScaleCurves', 'm_FloatCurves'));
    const floats = {};
    for (const chunk of section('m_FloatCurves', 'm_PPtrCurves').split(/\n  - curve:\n/).slice(1)) {
      const attr = (chunk.match(/\n    attribute: (.+)/) || [])[1];
      const p = ((chunk.match(/\n    path: ?(.*)/) || [])[1] || '').trim();
      if (!attr) continue;
      const keys = [];
      const re = /time: ([\d.eE+-]+)\n\s+value: ([-\d.eE+]+)\n\s+inSlope: ([-\d.eE+]+|Infinity|-Infinity)\n\s+outSlope: ([-\d.eE+]+|Infinity|-Infinity)/g;
      let m;
      while ((m = re.exec(chunk))) keys.push({ t: parseFloat(m[1]), v: parseFloat(m[2]), in: parseFloat(m[3]), out: parseFloat(m[4]) });
      if (keys.length) (floats[p] = floats[p] || {})[attr] = keys;
    }
    let sprites = [];
    for (const chunk of section('m_PPtrCurves', 'm_SampleRate').split(/\n  - curve:\n/).slice(1)) {
      const attr = (chunk.match(/\n    attribute: (.+)/) || [])[1];
      const p = ((chunk.match(/\n    path: ?(.*)/) || [])[1] || '').trim();
      if (attr !== 'm_Sprite' || p) continue;
      sprites = [...chunk.matchAll(/time: ([\d.eE+-]+)\n\s+value: \{fileID: -?\d+(?:, guid: (\w+))?/g)].map((x) => [parseFloat(x[1]), x[2] || null]);
    }
    return (clipCache[file] = { pos, scale, floats, sprites });
  }

  // Đánh giá curve kiểu Unity (Hermite, slope vô hạn = giữ giá trị) tại frame f (60 fps)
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

  // Các hộp đang bật tại frame f (toạ độ world, tâm + kích thước)
  function boxesAt(clip, geom, f) {
    const out = [];
    const containerOn = (name) => { const c = clip.floats[name] && clip.floats[name].m_IsActive; return c ? stepKeys(c, f) >= 0.5 : (geom[name] ? geom[name].active !== false : true); };
    const containerPos = (name) => { const k = clip.pos[name]; const d = (geom[name] && geom[name].pos) || { x: 0, y: 0 }; return k ? { x: evalKeys(k, f, 'x'), y: evalKeys(k, f, 'y') } : d; };
    for (const b of Object.values(geom)) {
      if (!b.kind || !b.parent) continue;
      if (b.kind === 'hit' && !/^Hitbox\d*$/i.test(b.name)) continue;
      if (b.kind === 'hurt' && !b.strike) continue;
      const p = `${b.parent}/${b.name}`;
      const fl = clip.floats[p] || {};
      const on = fl.m_IsActive ? stepKeys(fl.m_IsActive, f) >= 0.5 : (b.kind === 'hurt' ? b.active !== false : false);
      if (!on || !containerOn(b.parent)) continue;
      const pos = clip.pos[p] ? { x: evalKeys(clip.pos[p], f, 'x'), y: evalKeys(clip.pos[p], f, 'y') } : b.pos;
      const sc = clip.scale[p] ? { x: evalKeys(clip.scale[p], f, 'x'), y: evalKeys(clip.scale[p], f, 'y') } : b.scale;
      const num = (k, d) => (fl[k] ? evalKeys(fl[k], f) : d);
      const size = { x: num('m_Size.x', b.size.x), y: num('m_Size.y', b.size.y) };
      const off = { x: num('m_Offset.x', b.offset.x), y: num('m_Offset.y', b.offset.y) };
      const cp = containerPos(b.parent);
      const w = Math.abs(size.x * sc.x), h = Math.abs(size.y * sc.y);
      if (w < 1e-4 || h < 1e-4) continue;
      out.push({ kind: b.kind, name: b.name, cx: cp.x + pos.x + off.x * sc.x, cy: cp.y + pos.y + off.y * sc.y, w, h });
    }
    return out;
  }

  const spriteAt = (clip, f) => {
    let g = null;
    for (const [t, guid] of clip.sprites) if (t * 60 <= f + 0.01) g = guid;
    return g && sprite(g);
  };

  // Chọn frame (giống Mizuumi): đầu mỗi cửa sổ active + mỗi khi hitbox đổi hình dạng/vị trí
  function pickFrames(clipFile, geom, hits) {
    const clip = clipData(clipFile);
    const frames = [];
    let prevSig = null, prevF = -2;
    const active = [...new Set(hits.flatMap((h) => Array.from({ length: h.end - h.start + 1 }, (_, i) => h.start + i)))].sort((a, b) => a - b);
    for (const f of active) {
      const hb = boxesAt(clip, geom, f).filter((b) => b.kind === 'hit');
      if (!hb.length) { prevSig = null; prevF = f; continue; }
      const sig = hb.map((b) => [b.cx, b.cy, b.w, b.h].map((v) => Math.round(v * 50)).join(',')).sort().join('|');
      if (f !== prevF + 1 || sig !== prevSig) frames.push(f);
      prevSig = sig; prevF = f;
    }
    if (frames.length <= MAX_IMAGES) return frames;
    // quá nhiều (đòn nhiều hit): lấy đều, giữ frame đầu và cuối
    return Array.from({ length: MAX_IMAGES }, (_, i) => frames[Math.round((i * (frames.length - 1)) / (MAX_IMAGES - 1))]);
  }

  async function texture(file) {
    if (!texMeta[file]) {
      const sharp = require('sharp');
      texMeta[file] = await sharp(file).metadata();
    }
    return texMeta[file];
  }

  // Vẽ 1 frame ra file PNG. Trả về false nếu thiếu sprite.
  async function renderFrame(clipFile, geom, f, outFile) {
    const sharp = require('sharp');
    const clip = clipData(clipFile);
    const sp = spriteAt(clip, f);
    if (!sp) return false;
    const meta = await texture(sp.texture);
    const ppu = sp.ppu;
    // toạ độ pixel: gốc = gốc nhân vật, y hướng lên
    const sx0 = -sp.pivot.x * sp.w, sy0 = -sp.pivot.y * sp.h;
    const boxes = boxesAt(clip, geom, f).map((b) => ({ ...b, x0: (b.cx - b.w / 2) * ppu, y0: (b.cy - b.h / 2) * ppu, x1: (b.cx + b.w / 2) * ppu, y1: (b.cy + b.h / 2) * ppu }));
    // khung ảnh: bao sprite (phần có hình) + các hộp
    // rect của sprite (y tính từ đáy texture) có thể lẹm ra ngoài texture 1px -> cắt trong phạm vi ảnh
    const left = Math.max(0, Math.round(sp.x)), top = Math.max(0, Math.round(meta.height - sp.y - sp.h));
    const width = Math.min(meta.width - left, Math.round(sp.w)), height = Math.min(meta.height - top, Math.round(sp.h));
    if (width <= 0 || height <= 0) return false;
    const crop = await sharp(sp.texture).extract({ left, top, width, height }).png().toBuffer();
    const trim = await sharp(crop).trim({ threshold: 0 }).toBuffer({ resolveWithObject: true }).catch(() => null);
    let ix0 = sx0, iy0 = sy0, ix1 = sx0 + sp.w, iy1 = sy0 + sp.h;
    if (trim && trim.info.trimOffsetLeft != null) {
      ix0 = sx0 - trim.info.trimOffsetLeft; ix1 = ix0 + trim.info.width;
      const top = -trim.info.trimOffsetTop; // khoảng cách từ mép trên sprite
      iy1 = sy0 + sp.h - top; iy0 = iy1 - trim.info.height;
    }
    const minX = Math.floor(Math.min(ix0, ...boxes.map((b) => b.x0)) - PAD), maxX = Math.ceil(Math.max(ix1, ...boxes.map((b) => b.x1)) + PAD);
    const minY = Math.floor(Math.min(iy0, ...boxes.map((b) => b.y0)) - PAD), maxY = Math.ceil(Math.max(iy1, ...boxes.map((b) => b.y1)) + PAD);
    const W = maxX - minX, H = maxY - minY;
    const base = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: trim ? trim.data : crop, left: Math.round(ix0 - minX), top: Math.round(maxY - iy1) }])
      .png().toBuffer();
    const big = await sharp(base).resize(W * SCALE, H * SCALE, { kernel: 'nearest' }).png().toBuffer();
    const rect = (b, fill, stroke) => {
      const x = (b.x0 - minX) * SCALE, y = (maxY - b.y1) * SCALE, w = (b.x1 - b.x0) * SCALE, h = (b.y1 - b.y0) * SCALE;
      return `<rect x="${(x + 1).toFixed(1)}" y="${(y + 1).toFixed(1)}" width="${Math.max(1, w - 2).toFixed(1)}" height="${Math.max(1, h - 2).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
    };
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${H * SCALE}">`
      + boxes.filter((b) => b.kind === 'hurt').map((b) => rect(b, 'rgba(74,222,128,0.28)', '#4ade80')).join('')
      + boxes.filter((b) => b.kind === 'hit').map((b) => rect(b, 'rgba(239,68,68,0.32)', '#ef4444')).join('')
      + '</svg>';
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    await sharp(big).composite([{ input: Buffer.from(svg) }]).png({ palette: true, compressionLevel: 9 }).toFile(outFile);
    return true;
  }

  return { geometry, pickFrames, renderFrame };
}

module.exports = { createRenderer, MAX_IMAGES };

/**
 * Trích khung xem trước nhân vật (bên P1) ở màn chọn nhân vật của Idol Showdown, đúng như game vẽ.
 *
 * Nguồn (bản export AssetRipper):
 *  - Game/Scenes/UI/CharacterSelect.unity
 *      CSSPlayerData (playerNum 0) → portrait (Image "PortraitP1"), nameRef (Image "Name"), dummyAnimator ("DummySprite")
 *      CSSButtonData của từng nhân vật → PortraitPosition, ShouldFlip, IdleAnimationName
 *      Canvas 1920x1080 (CanvasScaler m_ReferenceResolution), gốc tọa độ ở giữa, trục y hướng lên.
 *  - MonoBehaviour/<Tên>.asset → FullPortrait (art lớn phía sau) và charHUDIcon (logo tên)
 *  - AnimatorController/CharacterSelectDummyController.controller → clip idle → sprite frame đầu (sprite pixel)
 *
 * Cách game vẽ (CSSPlayerData.cs):
 *  - portrait.anchoredPosition = PortraitPosition; khung giữ nguyên sizeDelta của PortraitP1 (1374x1879, cả texture
 *    portrait cùng tỉ lệ ~0.732). PortraitP1 xoay Y 180° (lật ngang); ShouldFlip đặt scale x = -1 → lật lại.
 *  - DummySprite: SetNativeSize mỗi LateUpdate → khung = ô sprite sheet x scale 5 (128x128 → 640x640, Coco 112x158,
 *    Botan 160x160), pivot (0.5, 0.05). Mọi nhân vật cùng cỡ pixel.
 *  Lưu ý: m_Rect sprite trong bản export AssetRipper là vùng đã bỏ viền trong suốt → không dùng để vẽ (làm méo/đổi cỡ).
 *  - Name: khung 248x124 x scale 1.7, preserveAspect, logo = charHUDIcon.
 *
 * Kết quả: public/select-preview/<key>/portrait.webp | idle.png | name.png (đã vẽ sẵn đúng khung, lật, kéo giãn)
 *          src/data/characterSelectPreview.json (vị trí từng khung theo tọa độ canvas 1920x1080, gốc trên-trái).
 *
 * Dùng: node database/tools/extract_css_preview.js <assets_dir>
 *   vd: node database/tools/extract_css_preview.js E:/unity/isdd/assets
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = process.argv[2];
if (!ROOT) { console.error('Thiếu đường dẫn thư mục assets (chứa AssetRipper_export_*)'); process.exit(1); }
const exportsDirs = fs.readdirSync(ROOT).filter(d => d.startsWith('AssetRipper_export_'))
  .map(d => path.join(ROOT, d, 'ExportedProject', 'Assets')).filter(d => fs.existsSync(d));
const REPO = path.join(__dirname, '..', '..');
const OUT_DIR = path.join(REPO, 'public', 'select-preview');
const OUT_JSON = path.join(REPO, 'src', 'data', 'characterSelectPreview.json');

// tên trong game → key nút trong src/utils/characterButtons.js
const KEY_OF = { Bijou: 'biboo' };

const findFile = (rel) => exportsDirs.map(d => path.join(d, rel)).find(f => fs.existsSync(f));

// guid → đường dẫn asset (quét .meta của vài thư mục, có cache)
const guidIndex = {};
function indexDir(sub) {
  for (const d of exportsDirs) {
    const dir = path.join(d, sub);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.meta')) continue;
      const m = fs.readFileSync(path.join(dir, f), 'utf8').match(/guid: (\w+)/);
      if (m && !guidIndex[m[1]]) guidIndex[m[1]] = path.join(dir, f.slice(0, -5));
    }
  }
}
['MonoBehaviour', 'Sprite', 'Texture2D', 'AnimationClip'].forEach(indexDir);
const byGuid = (g) => { const f = guidIndex[g]; if (!f) throw new Error('Không thấy asset guid ' + g); return f; };

// ---- scene ----
const scenePath = findFile(path.join('Game', 'Scenes', 'UI', 'CharacterSelect.unity'));
if (!scenePath) { console.error('Không thấy CharacterSelect.unity'); process.exit(1); }
const docs = {};
for (const part of fs.readFileSync(scenePath, 'utf8').split(/\n--- !u!/).slice(1)) {
  const m = part.match(/^(\d+) &(-?\d+)/);
  if (m) docs[m[2]] = { cls: +m[1], body: part };
}
const vec = (s) => { const o = {}; for (const [, k, v] of s.matchAll(/(\w+): (-?[\d.e+-]+)/g)) o[k] = +v; return o; };
const field = (body, key) => { const m = body.match(new RegExp('\\n  ' + key.replace(/[<>]/g, '\\$&') + ': (.*)')); return m && m[1]; };
const refId = (body, key) => { const v = field(body, key); return v && v.match(/fileID: (-?\d+)/)[1]; };
const goOf = (compId) => refId(docs[compId].body, 'm_GameObject');
const rectOf = (goId) => Object.entries(docs).find(([, d]) => d.cls === 224 && d.body.includes('m_GameObject: {fileID: ' + goId + '}'));
const rect = (compId) => {
  const go = docs[compId].cls === 1 ? compId : goOf(compId);
  const [id, d] = rectOf(go);
  return { id, pos: vec(field(d.body, 'm_AnchoredPosition')), size: vec(field(d.body, 'm_SizeDelta')),
    scale: vec(field(d.body, 'm_LocalScale')), pivot: vec(field(d.body, 'm_Pivot')), rot: vec(field(d.body, 'm_LocalRotation')),
    father: refId(d.body, 'm_Father') };
};
const rectById = (id) => { const d = docs[id].body; return { pos: vec(field(d, 'm_AnchoredPosition')), size: vec(field(d, 'm_SizeDelta')) }; };

const scaler = Object.values(docs).find(d => /m_ReferenceResolution/.test(d.body));
const CANVAS = vec(field(scaler.body, 'm_ReferenceResolution'));
const p1 = Object.values(docs).find(d => d.cls === 114 && /\n  playerNum: 0/.test(d.body) && /<portrait>k__BackingField/.test(d.body));
if (!p1) { console.error('Không thấy CSSPlayerData của P1'); process.exit(1); }
const portraitRect = rect(refId(p1.body, '<portrait>k__BackingField'));
const nameRect = rect(refId(p1.body, '<nameRef>k__BackingField'));
const dummyRect = rect(refId(p1.body, '<dummyAnimator>k__BackingField'));
// Name và DummySprite nằm trong khung "P1" (tâm canvas → P1)
const p1Panel = rectById(nameRect.father);
const portraitMirrored = Math.abs(portraitRect.rot.y) > 0.5; // xoay Y 180°

// đổi tâm (gốc giữa canvas, y lên) → góc trên-trái (gốc trên-trái, y xuống)
const toTopLeft = (cx, cy, w, h, pivot = { x: 0.5, y: 0.5 }) => ({
  left: CANVAS.x / 2 + cx - w * pivot.x,
  top: CANVAS.y / 2 - cy - h * (1 - pivot.y),
});

// ---- sprite ----
function spriteInfo(file) {
  const s = fs.readFileSync(file, 'utf8');
  const r = s.match(/m_Rect:\s*\n\s*serializedVersion: \d+\s*\n\s*x: ([\d.]+)\s*\n\s*y: ([\d.]+)\s*\n\s*width: ([\d.]+)\s*\n\s*height: ([\d.]+)/);
  return { x: +r[1], y: +r[2], w: +r[3], h: +r[4], tex: s.match(/texture: \{fileID: 2800000, guid: (\w+)/)[1] };
}
// preserveAspect của UnityEngine.UI.Image: thu nhỏ một chiều, phần dư chia theo pivot
function fitPreserve(w, h, boxW, boxH, pivot) {
  const r = w / h;
  if (boxW / boxH > r) { const nw = boxH * r; return { x: (boxW - nw) * pivot.x, y: 0, w: nw, h: boxH }; }
  const nh = boxW / r;
  return { x: 0, y: (boxH - nh) * (1 - pivot.y), w: boxW, h: nh };
}
async function drawInBox(sprite, boxW, boxH, pivot, kernel) {
  const f = fitPreserve(sprite.w, sprite.h, boxW, boxH, pivot);
  const img = await sharp(sprite.buf).resize(Math.round(f.w), Math.round(f.h), { fit: 'fill', kernel }).png().toBuffer();
  return sharp({ create: { width: Math.round(boxW), height: Math.round(boxH), channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: img, left: Math.round(f.x), top: Math.round(f.y) }]).png({ compressionLevel: 9, palette: kernel === 'nearest' });
}

// ---- clip idle của DummySprite ----
const ctlPath = findFile(path.join('AnimatorController', 'CharacterSelectDummyController.controller'));
const idleClip = {};
for (const part of fs.readFileSync(ctlPath, 'utf8').split(/\n--- !u!/)) {
  const n = part.match(/m_Name: (\w+)\s*\n/); const m = part.match(/m_Motion: \{fileID: 7400000, guid: (\w+)/);
  if (n && m) idleClip[n[1]] = m[1];
}
const spritesOfClip = (guid) => [...new Set([...fs.readFileSync(byGuid(guid), 'utf8')
  .matchAll(/value: \{fileID: 21300000, guid: (\w+)/g)].map(m => m[1]))];

// m_Rect AssetRipper xuất ra là vùng bỏ viền trong suốt, còn game dùng nguyên ô của sprite sheet (Korone 112 px cao
// trong ô 128 → 560 px trên màn chọn, không phải 640). Ô suy từ cách các frame của clip xếp trên texture:
// số cột = rộng texture / bước x giữa các frame cùng hàng, số hàng = cao texture / bước y giữa các hàng
// (Korone/Suisei/Ayame 128x128, Coco 112x158, Botan 160x160). Clip chỉ 1 frame mà rect đã 128x128 (Ollie, Ina) → giữ.
async function idleCell(clipGuid) {
  const frames = spritesOfClip(clipGuid).map(g => spriteInfo(byGuid(g)));
  const first = frames[0];
  const meta = await sharp(byGuid(first.tex)).metadata();
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const rows = [...new Set(frames.map(f => Math.round(f.y)))].sort((a, b) => a - b);
  const xSteps = [];
  for (const y of rows) {
    const xs = frames.filter(f => Math.round(f.y) === y).map(f => f.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) xSteps.push(xs[i] - xs[i - 1]);
  }
  let cellW, cellH;
  if (!xSteps.length) { cellW = first.w; cellH = first.h; } else {
    cellW = meta.width / Math.round(meta.width / median(xSteps));
    const ySteps = rows.slice(1).map((y, i) => y - rows[i]);
    cellH = ySteps.length ? meta.height / Math.round(meta.height / median(ySteps)) : meta.height;
  }
  const cx = Math.floor(first.x / cellW) * cellW, cy = Math.floor(first.y / cellH) * cellH;
  const left = Math.round(cx), top = Math.round(meta.height - cy - cellH); // Unity: y tính từ đáy
  const buf = await sharp(byGuid(first.tex)).extract({ left, top, width: Math.round(cellW), height: Math.round(cellH) }).png().toBuffer();
  return { buf, w: cellW, h: cellH };
}

(async () => {
  const buttons = Object.values(docs).filter(d => d.cls === 114 && /<PortraitPosition>k__BackingField/.test(d.body)
    && /<Character>k__BackingField: \{fileID: 11400000/.test(d.body));
  const result = {
    source: 'Idol Showdown CharacterSelect.unity (CSSPlayerData P1, CSSButtonData), MonoBehaviour/<Tên>.asset, CharacterSelectDummyController',
    canvas: { w: CANVAS.x, h: CANVAS.y },
    // mép phải khung P1 = chỗ dải kim cương giữa màn hình bắt đầu
    panelRight: CANVAS.x / 2 + p1Panel.pos.x + p1Panel.size.x / 2,
    characters: {},
  };
  for (const b of buttons) {
    const charGuid = field(b.body, '<Character>k__BackingField').match(/guid: (\w+)/)[1];
    const charAsset = fs.readFileSync(byGuid(charGuid), 'utf8');
    const gameName = charAsset.match(/m_Name: (\w+)/)[1];
    const key = KEY_OF[gameName] || gameName.toLowerCase();
    const pos = vec(field(b.body, '<PortraitPosition>k__BackingField'));
    const shouldFlip = field(b.body, '<ShouldFlip>k__BackingField') === '1';
    const idleName = field(b.body, '<IdleAnimationName>k__BackingField');
    const dir = path.join(OUT_DIR, key);
    fs.mkdirSync(dir, { recursive: true });

    // art lớn: cả texture (m_Rect AssetRipper xuất ra chỉ là vùng bỏ viền trong suốt; texture có tỉ lệ ~0.732 = khung
    // 1374x1879, cắt theo m_Rect rồi kéo vào khung làm méo ảnh, vd Aki 1259x1242) → vào khung, lật nếu cần
    const portraitTex = byGuid(spriteInfo(byGuid(charAsset.match(/<FullPortrait>k__BackingField: \{fileID: 21300000, guid: (\w+)/)[1])).tex);
    const pw = portraitRect.size.x * portraitRect.scale.x, ph = portraitRect.size.y * portraitRect.scale.y;
    let pimg = sharp(portraitTex).resize(Math.round(pw), Math.round(ph), { fit: 'fill' });
    if (portraitMirrored !== shouldFlip) pimg = pimg.flop();
    await pimg.webp({ quality: 80 }).toFile(path.join(dir, 'portrait.webp'));
    const pBox = toTopLeft(pos.x, pos.y, pw, ph, portraitRect.pivot);

    // sprite pixel: LateUpdate gọi SetNativeSize mỗi frame → khung = đúng ô sprite x scale (mọi nhân vật cùng cỡ
    // pixel x5; Coco 112x158 → 560x790, Botan 160x160 → 800x800), pivot (0.5, 0.05) giữ ở vị trí DummySprite
    const idle = await idleCell(idleClip[idleName]);
    const dw = idle.w * dummyRect.scale.x, dh = idle.h * dummyRect.scale.y;
    const idleBuf = await (await drawInBox(idle, dw, dh, dummyRect.pivot, 'nearest')).toBuffer();
    fs.writeFileSync(path.join(dir, 'idle.png'), idleBuf);
    const dBox = toTopLeft(p1Panel.pos.x + dummyRect.pos.x, p1Panel.pos.y + dummyRect.pos.y, dw, dh, dummyRect.pivot);

    // logo tên: cả texture (mọi logo đều 1000x500 = tỉ lệ khung 2:1; m_Rect chỉ là vùng bỏ viền, vẽ theo nó làm logo
    // cái to cái nhỏ, vd Pekora 726x338 phóng to hơn Suisei 996x238)
    const nameTex = byGuid(spriteInfo(byGuid(charAsset.match(/charHUDIcon: \{fileID: 21300000, guid: (\w+)/)[1])).tex);
    const nameMeta = await sharp(nameTex).metadata();
    const name = { buf: await sharp(nameTex).png().toBuffer(), w: nameMeta.width, h: nameMeta.height };
    const nw = nameRect.size.x * nameRect.scale.x, nh = nameRect.size.y * nameRect.scale.y;
    await (await drawInBox(name, nw, nh, nameRect.pivot, 'lanczos3')).toFile(path.join(dir, 'name.png'));
    const nBox = toTopLeft(p1Panel.pos.x + nameRect.pos.x, p1Panel.pos.y + nameRect.pos.y, nw, nh, nameRect.pivot);
    const nFit = fitPreserve(name.w, name.h, nw, nh, nameRect.pivot);

    // mép phải của sprite trong dải chiều cao của logo (để web đặt logo không che sprite)
    const { data, info } = await sharp(idleBuf).raw().toBuffer({ resolveWithObject: true });
    const y0 = Math.max(0, Math.floor(nBox.top + nFit.y - dBox.top)), y1 = Math.min(info.height, Math.ceil(nBox.top + nFit.y + nFit.h - dBox.top));
    let maxX = -1;
    for (let y = y0; y < y1; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > 20 && x > maxX) maxX = x;

    const r1 = (v) => Math.round(v * 10) / 10;
    result.characters[key] = {
      name: gameName,
      portrait: { left: r1(pBox.left), top: r1(pBox.top), w: r1(pw), h: r1(ph) },
      idle: { left: r1(dBox.left), top: r1(dBox.top), w: r1(dw), h: r1(dh) },
      nameLogo: { left: r1(nBox.left), top: r1(nBox.top), w: r1(nw), h: r1(nh), inkLeft: r1(nBox.left + nFit.x) },
      idleRightInNameBand: maxX < 0 ? null : r1(dBox.left + maxX + 1),
    };
    console.log(key.padEnd(7), JSON.stringify(result.characters[key]));
  }
  const sorted = {};
  for (const k of Object.keys(result.characters).sort()) sorted[k] = result.characters[k];
  result.characters = sorted;
  fs.writeFileSync(OUT_JSON, JSON.stringify(result, null, 2) + '\n');
  console.log('Đã ghi', path.relative(REPO, OUT_JSON), 'và', path.relative(REPO, OUT_DIR));
})().catch(e => { console.error(e); process.exit(1); });

/**
 * Trích xuất frame data Idol Showdown từ bản export AssetRipper của game.
 *
 * Cách tính (đã đối chiếu với số liệu Mizuumi Wiki của Pekora):
 *  - AnimatorController (AC_<Tên>.controller): mỗi state đòn đánh -> clip + ActionState (landingLag, armor, meter...)
 *  - AnimationClip (.anim, 60 fps): curve m_IsActive của "Hitboxes/*" -> startup/active; độ dài clip -> recovery;
 *    curve damage/attackLevel/blockRequirement của hitbox (thiếu thì lấy giá trị mặc định trong prefab CH_<Tên>)
 *  - attackLevel -> hitstun/blockstun theo GameplayConstantsStandard.asset
 *  - Adv = stun - (active của hit cuối + recovery)
 *  - On Hit dạng chữ: isKnockdownMove/isHardKnockdown -> SKD/HKD, groundbounce/wallbounce -> Groundbounce/Wallbounce,
 *    attackLevel LAUNCHER hoặc hitKnockback.y > 0 -> Launch
 *  - Đạn: Spawner bật -> prefab đạn (PPtr curve) -> Animator/clip của đạn -> hitbox; vật sinh ra khi đạn nổ
 *    (itemCreatedOnDestroy...) chỉ được cộng damage khi đạn gốc không tự gây damage
 *  - Tên đòn & mô tả: <Tên>Moveset.asset + Languages/en/general.dat
 *  - Ảnh hitbox: vẽ sprite + hurtbox/hitbox ở các frame active (chọn frame như Mizuumi, xem hitbox_render.js)
 *    ra public/hitboxes/game/<nhân vật>/<input>.png, URL ghi vào hitbox_urls. NO_HITBOX_IMAGES=1 để bỏ qua bước vẽ.
 *
 * Dùng: node database/tools/extract_game_framedata.js <thư mục assets của AssetRipper> [file output]
 *   vd: node database/tools/extract_game_framedata.js E:/unity/isdd/assets database/data/game_framedata.json
 */
const fs = require('fs'), path = require('path');
const { createRenderer, MAX_IMAGES } = require('./hitbox_render');
const ROOT = process.argv[2];
const OUT = process.argv[3] || path.join(__dirname, '..', 'data', 'game_framedata.json');
const GAME_VERSION = process.env.GAME_VERSION || '6.0.2';
if (!ROOT || !fs.existsSync(ROOT)) {
  console.error('Thiếu đường dẫn thư mục assets. Dùng: node extract_game_framedata.js <assets_dir> [out.json]');
  process.exit(1);
}
// 2 thư mục export: một chứa AnimatorController, một chứa AnimationClip/MonoBehaviour/prefab
const exportsDirs = fs.readdirSync(ROOT).filter(d => d.startsWith('AssetRipper_export')).map(d => path.join(ROOT, d, 'ExportedProject', 'Assets'));
const A33 = exportsDirs.find(d => fs.existsSync(path.join(d, 'AnimationClip')));
const CTRL = path.join(exportsDirs.find(d => fs.existsSync(path.join(d, 'AnimatorController'))) || '', 'AnimatorController');
if (!A33 || !fs.existsSync(CTRL)) { console.error('Không tìm thấy AnimationClip hoặc AnimatorController trong', ROOT); process.exit(1); }
const CLIPS = A33 + '/AnimationClip';
const HITBOX_GUID = '8dffe0574c74f3b36b045d0c17c67d77';
// Hurtbox.cs: cờ headVulnerable/midVulnerable/lowVulnerable/sweepVulnerable/projectileVulnerable/grabVulnerable
const HURTBOX_GUID = 'fd11b92ea500af15a3df9d4bd9af32fc';
const HURT_KEYS = ['headVulnerable', 'midVulnerable', 'lowVulnerable', 'sweepVulnerable', 'projectileVulnerable', 'grabVulnerable'];
// attackLevel -> [hitstun, blockstun] (GameplayConstantsStandard.asset)
const LV = { 1:[15,12], 2:[18,14], 3:[20,16], 4:[23,18], 5:[25,20], 6:[27,22], 7:[35,14], 8:[0,0] };
const GUARD = { 0:'Mid', 1:'Low', 2:'Overhead', 3:'Throw', 4:'Throw', 5:'Mid' };
const MOT = { 0:'', 1:'6', 2:'4', 3:'8', 4:'2', 5:'3', 6:'1', 7:'9', 8:'7', 9:'236', 10:'214', 11:'22', 12:'44', 13:'66', 14:'[4]6', 15:'[2]8' };
const BTN = { 4:'L', 5:'M', 6:'H', 7:'S', 8:'G', 14:'Overhead' };
const NORMAL = { Standing_L:'5L', Standing_M:'5M', Standing_H:'5H', Crouching_L:'2L', Crouching_M:'2M', Crouching_H:'2H', Crouching_S:'3H',
  Air_L:'j.L', Air_M:'j.M', Air_H:'j.H', Overhead:'Overhead', Throw:'Throw', Grab:'Grab', Burst:'Burst', GuardCancel:'Guard Cancel' };

// bảng dịch tiếng Anh của game: key \x1e value \n
const LOC = {};
for (const line of fs.readFileSync(A33 + '/StreamingAssets/Files/Languages/en/general.dat', 'utf8').split('\n')) {
  const i = line.indexOf('\x1e'); if (i > 0) LOC[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}
const L = k => (k && LOC[k]) || k;
// guid -> clip file
const guidToClip = {};
for (const f of fs.readdirSync(CLIPS)) if (f.endsWith('.anim.meta')) {
  const g = (fs.readFileSync(path.join(CLIPS, f), 'utf8').match(/guid: (\w+)/) || [])[1];
  if (g) guidToClip[g] = f.replace(/\.meta$/, '');
}
const num = (s, k, d = null) => { const m = s.match(new RegExp('\\n\\s*' + k + ': (-?[\\d.]+)')); return m ? parseFloat(m[1]) : d; };
const docs = txt => txt.split(/\n--- !u!/).map(d => ({ id: (d.match(/^\d+ &(-?\d+)/) || [])[1], body: d }));

function parseController(file) {
  const ds = docs(fs.readFileSync(file, 'utf8')); const byId = Object.fromEntries(ds.map(d => [d.id, d.body]));
  const states = [];
  for (const d of ds) if (/^1102 /.test(d.body)) {
    const b = d.body; const name = (b.match(/\n  m_Name: (.*)/) || [])[1];
    const guid = (b.match(/m_Motion: \{fileID: \d+, guid: (\w+)/) || [])[1];
    const beh = [...(b.match(/m_StateMachineBehaviours:\n((?:  - \{fileID: -?\d+\}\n)*)/) || ['', ''])[1].matchAll(/fileID: (-?\d+)/g)].map(m => byId[m[1]]).filter(Boolean);
    const as = beh.find(x => /landingLagFrames/.test(x)) || '';
    // state con mà behaviour chuyển sang (stateToTransitionTo, transitionOnHitConfirmName, stateName...)
    const links = []; for (const x of beh) for (const m of x.matchAll(/\n\s+-? ?(\w+): ([^\n{]+)/g)) links.push({ field: m[1], to: m[2].trim() });
    // chiêu giữ nút (ChargeableMove.cs): thả nút sau minimumCharge frame (hoặc quá maximumCharge) -> tham số Charge
    // = số frame đã giữ; transition theo khoảng Charge (> lo, < hi) sang state thả tương ứng
    const cm = beh.find(x => /\n  minimumCharge: /.test(x));
    const chargeTo = [];
    if (cm) for (const tid of (b.match(/m_Transitions:\n((?:  - \{fileID: -?\d+\}\n)*)/) || ['', ''])[1].matchAll(/fileID: (-?\d+)/g)) {
      const tb = byId[tid[1]] || '';
      const conds = [...tb.matchAll(/m_ConditionMode: (\d+)\n\s+m_ConditionEvent: Charge\n\s+m_EventTreshold: ([\d.-]+)/g)];
      if (!conds.length) continue;
      const lo = Math.max(0, ...conds.filter(c => c[1] === '3').map(c => +c[2]));
      const dst = ((byId[(tb.match(/m_DstState: \{fileID: (-?\d+)/) || [])[1]] || '').match(/\n  m_Name: (.*)/) || [])[1];
      if (dst) chargeTo.push({ lo, dst });
    }
    chargeTo.sort((x, y) => x.lo - y.lo);
    // transition của Animator khi chạm đất (LandedAerialAction): Botan Air_Throw -> AirGrab_Land (cú đập 90 damage)
    for (const tid of (b.match(/m_Transitions:\n((?:  - \{fileID: -?\d+\}\n)*)/) || ['', ''])[1].matchAll(/fileID: (-?\d+)/g)) {
      const tb = byId[tid[1]] || '';
      if (!/m_ConditionEvent: LandedAerialAction\n/.test(tb)) continue;
      const dst = ((byId[(tb.match(/m_DstState: \{fileID: (-?\d+)/) || [])[1]] || '').match(/\n  m_Name: (.*)/) || [])[1];
      if (dst) links.push({ field: 'landTransition', to: dst.trim() });
    }
    // giữ nút để chuyển chiêu (movesToCancel có holdRequired): vd Coco 236L giữ 40f -> 236[L] (QCB_G_grab), Ollie 22[L]
    const holdCancel = [];
    for (const x of beh) if (/\n  holdRequired: 1/.test(x)) for (const m of x.matchAll(/chargeRequirementFrames: (\d+)\n\s+stateName: (.+)/g))
      if (+m[1] > 0 && !holdCancel.some(h => h.to === m[2].trim())) holdCancel.push({ frames: +m[1], to: m[2].trim() });
    // cộng dồn status effect theo thời gian rồi chuyển state (Suisei 22S: 3 lần x 80f -> Comet_spawn gọi sao chổi)
    const sb = beh.find(x => num(x, 'targetStacksUntilTransition', 0) > 0 && /\n  stateToTransitionTo: \S/.test(x));
    const stackTo = sb ? { frames: num(sb, 'framesUntilStackApplied', 0) * num(sb, 'targetStacksUntilTransition', 0), dst: sb.match(/\n  stateToTransitionTo: (.+)/)[1].trim() } : null;
    // state không có clip chỉ để chuyển ngay sang state khác (Sora jS -> Sora_Fall_Air)
    // router theo power-up (Sora jS: có mìn -> DetonateMine, mặc định -> Sora_Fall_Air): lấy nhánh mặc định
    const redirTo = beh.map(x => (x.match(/powerUpToSearchFor: \{fileID: 0\}[^-]*?stateToTransitionTo: (\S.*)/) || x.match(/\n\s+stateToTransitionTo: (\S.*)/) || [])[1]).find(Boolean);
    const redirect = !guid && redirTo ? redirTo.trim() : null;
    states.push({ name, links, chargeTo, holdCancel, stackTo, redirect, minCharge: cm ? num(cm, 'minimumCharge', 0) : 0, speed: num(b, 'm_Speed', 1), clip: guidToClip[guid], landingLag: num(as, 'landingLagFrames', 0), autoCancelOnLand: num(as, 'autoCancelOnLand', 0),
      armor: num(as, 'hitsOfSuperArmor', 0), projArmor: num(as, 'hitsOfProjectileArmor', 0), useMeter: num(as, 'useMeter', 0), isUltimate: num(as, 'isUltimate', 0), hasAction: !!as,
      freeze: num(as, 'useSuperFreeze', 0) ? num(as, 'freezeDurationFrames', 0) : 0 });
  }
  return states;
}
// thuộc tính Hitbox cần đọc (tên trong curve của clip = tên field trong prefab)
const HB_KEYS = ['damage', 'attackLevel', 'blockRequirement', 'hitStunFrames', 'blockStunFrames', 'isKnockdownMove', 'isHardKnockdown',
  'maxNumberOfHits', 'framesUntilMultiHitRefreshes', 'groundbounceFrames', 'groundbounceConditions', 'wallbounceFrames', 'wallbounceConditions', 'isOTGOnly',
  'autoCalculateHitstop', 'hitStopFrames', 'syncMaxHitsAcrossHitboxes'];
const prefabCache = {};
// Đọc prefab: giá trị mặc định của từng hitbox (theo tên GameObject), prefab mặc định của Spawner, Animator controller
function parsePrefab(file) {
  if (prefabCache[file]) return prefabCache[file];
  const ds = docs(fs.readFileSync(file, 'utf8')); const goName = {}, goActive = {};
  for (const d of ds) if (/^1 /.test(d.body)) { goName[d.id] = (d.body.match(/\n  m_Name: (.*)/) || [])[1]; goActive[d.id] = num(d.body, 'm_IsActive', 1); }
  const hitboxes = {}, spawnerItems = {}, hurtboxes = {}, moveLists = [], refs = new Set();
  let controller = null;
  for (const d of ds) {
    const go = (d.body.match(/m_GameObject: \{fileID: (-?\d+)/) || [])[1]; const n = goName[go];
    if (/^95 /.test(d.body)) controller = controller || (d.body.match(/m_Controller: \{fileID: \d+, guid: (\w+)/) || [])[1];
    if (!/^114 /.test(d.body)) continue;
    if (d.body.includes(HURTBOX_GUID)) {
      if (n && !hurtboxes[n]) hurtboxes[n] = { active: goActive[go], ...Object.fromEntries(HURT_KEYS.map(k => [k, num(d.body, k, 1) >= 0.5])), guardPoint: num(d.body, 'guardPoint', 0) >= 0.5 };
      continue;
    }
    // MoveQueue.moveLists: bộ chiêu chung + bộ chiêu riêng, bộ sau ghi đè theo animationName
    const ml = d.body.match(/\n  moveLists:\n((?:  - \{[^\n]*\}\n)*)/);
    if (ml && !moveLists.length) moveLists.push(...[...ml[1].matchAll(/guid: (\w+)/g)].map(m => m[1]));
    if (d.body.includes(HITBOX_GUID)) {
      if (!n || hitboxes[n]) continue;
      const hb = Object.fromEntries(HB_KEYS.map(k => [k, num(d.body, k)]));
      hb['hitKnockback.y'] = parseFloat((d.body.match(/\n  hitKnockback: \{x: [-\d.eE]+, y: ([-\d.eE]+)\}/) || [])[1] || 0);
      if (hb.groundbounceConditions == null) hb.groundbounceConditions = 2; // mặc định AIR_ONLY
      hb.active = goActive[go];
      hitboxes[n] = hb;
      continue;
    }
    const item = (d.body.match(/\n  ItemToSpawnDemo: \{fileID: -?\d+, guid: (\w+)/) || [])[1];
    if (item && n) spawnerItems[n] = item;
    // prefab được tham chiếu (vd itemCreatedOnDestroy: rocket -> vụ nổ)
    for (const m of d.body.matchAll(/\{fileID: -?\d+, guid: (\w+), type: [23]\}/g)) refs.add(m[1]);
  }
  return (prefabCache[file] = { hitboxes, spawnerItems, hurtboxes, moveLists, controller, refs: [...refs] });
}
function parseMoveset(file) {
  const t = fs.readFileSync(file, 'utf8'); const out = {};
  for (const e of t.split(/\n  - animationName: /).slice(1)) {
    const anim = e.split('\n')[0].trim();
    const clean = s => (s || '').replace(/<[^>]+>/g, '').trim();
    const field = k => clean(L(clean((e.match(new RegExp('\\n    ' + k + ': (.*)')) || [])[1])));
    const alt = [...e.matchAll(/- myButtonInput: (\d+)\n\s+myMotionInput: (\d+)/g)].map(m => [+m[1], +m[2]]).find(x => x[1] > 0);
    out[anim] = { anim, displayName: field('displayName'), description: field('description'), alt,
      moveType: num(e, 'moveType'), air: num(e, 'isAerialMove'), btn: num(e, 'myButtonInput'), mot: num(e, 'myMotionInput'),
      // số lần tự cancel vào chính nó (Self-Gatling), InputMove.selfCancelLimit, mặc định 1 = không self-gatling
      selfCancel: num(e, 'selfCancelLimit', 1),
      // khi có status effect này thì dùng overrideSelfCancelLimit (vd Koyori 2L ở stance Gadget = 3)
      selfCancelOverride: num(e, 'overrideSelfCancelLimit', 1),
      selfCancelEffect: (e.match(/\n    statusEffectToSearchForOverrideSelfCancelLimit: \{fileID: -?\d+(?:, guid: (\w+))?/) || [])[1] || null };
  }
  return out;
}
function parseClip(file) {
  const txt = fs.readFileSync(file, 'utf8');
  const stop = parseFloat((txt.match(/m_StopTime: ([\d.eE+-]+)/) || [])[1] || 0);
  const s = txt.indexOf('m_FloatCurves:'), e = txt.indexOf('m_PPtrCurves:');
  const fc = s >= 0 ? txt.slice(s, e > s ? e : undefined) : '';
  const curves = {};
  for (const chunk of fc.split(/\n  - curve:\n/).slice(1)) {
    const attr = (chunk.match(/\n    attribute: (.+)/) || [])[1]; const p = ((chunk.match(/\n    path: ?(.*)/) || [])[1] || '').trim();
    if (!attr) continue; const keys = []; const re = /time: ([\d.eE+-]+)\n\s+value: ([\d.eE+-]+)\n/g; let m;
    while ((m = re.exec(chunk))) keys.push([parseFloat(m[1]), parseFloat(m[2])]);
    if (keys.length) (curves[p] = curves[p] || {})[attr] = keys;
  }
  // PPtr curve trên Spawner: prefab đạn được gán theo thời gian (tên thuộc tính bị làm rối nên nhận theo path)
  const pp = e >= 0 ? txt.slice(e, txt.indexOf('m_SampleRate:', e)) : '';
  const spawnItems = {};
  for (const chunk of pp.split(/\n  - curve:\n/).slice(1)) {
    const p = ((chunk.match(/\n    path: ?(.*)/) || [])[1] || '').trim();
    if (!/spawner|(^|\/)spawnpoint$/i.test(p) || /vfx/i.test(p)) continue;
    spawnItems[p] = [...chunk.matchAll(/time: ([\d.eE+-]+)\n\s+value: \{fileID: -?\d+(?:, guid: (\w+))?/g)].map(m => [parseFloat(m[1]), m[2] || null]);
  }
  return { frames: Math.round(stop * 60), curves, spawnItems };
}
const at = (keys, f) => { let v = keys[0][1]; for (const [kt, kv] of keys) if (kt * 60 <= f + 0.01) v = kv; return v; };
const ranges = arr => { const w = []; for (const f of arr) { const l = w[w.length - 1]; if (l && f === l[1] + 1) l[1] = f; else w.push([f, f]); } return w; };

function makeHit(a, b, v, manualStun) {
  return { start: a, end: b, damage: v('damage'), level: v('attackLevel'), guard: v('blockRequirement'), hs: v('hitStunFrames'), bs: v('blockStunFrames'),
    kd: v('isKnockdownMove'), hkd: v('isHardKnockdown'), kbY: v('hitKnockback.y'),
    gb: v('groundbounceFrames') > 0 && v('groundbounceConditions') !== 2, wb: v('wallbounceFrames') > 0 && v('wallbounceConditions') !== 2, manualStun,
    otgOnly: v('isOTGOnly') >= 0.5, maxHits: v('maxNumberOfHits'), refresh: v('framesUntilMultiHitRefreshes'),
    hitstopFixed: v('autoCalculateHitstop') === 0 ? v('hitStopFrames') : null, sync: v('syncMaxHitsAcrossHitboxes') >= 0.5 };
}
function analyse(clip, defaults, frames, opts = {}) {
  const hits = [];
  for (const [p, attrs] of Object.entries(clip.curves)) {
    if (!/(^|\/)hitbox/i.test(p) || !attrs.m_IsActive) continue;
    const act = []; for (let f = 0; f < frames; f++) if (at(attrs.m_IsActive, f) >= 0.5) act.push(f);
    if (!act.length) continue;
    const def = defaults[p.split('/').pop()] || {};
    for (const [a0, b] of ranges(act)) {
      // hitbox nhiều hit bật liên tục nhưng đổi damage / số hit giữa chừng (Botan 236S cutscene: 5 -> 8 ở frame 81)
      // -> tách đoạn; hitbox 1 hit (Korone 236S 33 -> 30) đã trúng rồi thì không trúng lại, không tách
      const mh = f => (attrs.maxNumberOfHits ? at(attrs.maxNumberOfHits, f) : def.maxNumberOfHits) > 1;
      const cuts = [a0];
      for (let f = a0 + 1; f <= b; f++) if (mh(f - 1) && ['damage', 'maxNumberOfHits'].some(k => attrs[k] && at(attrs[k], f) !== at(attrs[k], f - 1))) cuts.push(f);
      cuts.forEach((a, i) => {
        const v = k => attrs[k] ? at(attrs[k], a) : def[k];
        hits.push({ ...makeHit(a, i + 1 < cuts.length ? cuts[i + 1] - 1 : b, v, !!(attrs.hitStunFrames && attrs.blockStunFrames)), path: p });
      });
    }
  }
  // đạn: hitbox bật sẵn trong prefab, clip không bật/tắt -> coi như active từ frame đầu
  if (opts.alwaysActiveDefaults && !hits.length) {
    for (const [n, def] of Object.entries(defaults)) {
      if (!def.active || !(def.damage > 0 || def.isKnockdownMove)) continue;
      const attrs = Object.entries(clip.curves).find(([p]) => p.split('/').pop() === n)?.[1] || {};
      const v = k => attrs[k] ? at(attrs[k], 0) : def[k];
      hits.push(makeHit(0, Math.max(0, frames - 1), v, false));
    }
  }
  // gom các hitbox cùng cửa sổ thời gian thành 1 hit
  hits.sort((x, y) => x.start - y.start || (y.damage || 0) - (x.damage || 0));
  // hitbox khác bật sau khi hitbox trước đang active, không sync số hit -> trúng riêng (Botan 236H: Hitbox 33, Hitbox2 36,
  // Hitbox 42 = 40x3); hitbox bật cùng frame (thân + đầu của cùng 1 đòn) coi là 1 hit
  const merged = []; for (const h of hits) { const l = merged[merged.length - 1]; if (l && h.start <= l.end && (h.start === l.start || l.sync || h.sync || h.path === l.path)) { l.end = Math.max(l.end, h.end); } else merged.push({ ...h }); }
  // hitbox nhiều hit (Hitbox.cs): trúng lại sau mỗi framesUntilMultiHitRefreshes frame (mặc định 1) khi còn active,
  // tối đa maxNumberOfHits lần -> count = số hit của cửa sổ active (vd Bijou 214L 33x3).
  // Refresh đo theo thời gian thực (HitboxCollisionDataForMultihit.cs) còn clip đứng yên trong hitstop -> mỗi hit
  // chỉ tốn max(1, refresh - hitstop) frame clip. Hitstop = hitStopFrames nếu tắt autoCalculateHitstop, không thì theo
  // cancelLevel của chiêu (GameplayConstantsStandard: đòn thường L 8 / M 12 / H 15, còn lại 12)
  // syncMaxHitsAcrossHitboxes: maxNumberOfHits tính chung số hit cả chiêu (FighterAttackConfirm.NumHits),
  // vd Fubuki 5H: hitbox sau maxHits 2 nhưng hitbox trước đã trúng 1 -> chỉ còn 1 hit (30, 55)
  let done = 0;
  for (const h of merged) {
    const stop = h.hitstopFixed ?? opts.hitstop ?? 12;
    h.count = h.maxHits > 1 ? Math.min(h.maxHits, Math.floor((h.end - h.start) / Math.max(1, (h.refresh ?? 1) - stop)) + 1) : 1;
    if (h.sync && h.maxHits > 1) h.count = Math.max(1, Math.min(h.count, h.maxHits - done));
    done += h.count;
  }
  // spawner (projectile) và hurtbox (invul)
  let spawn = null; const spawned = [];
  // SpawnPoint.cs: đạn được sinh khi spawnProjectileNow chuyển false -> true (Spawner phải đang bật).
  // Clip không có spawnProjectileNow thì coi lúc Spawner bật là lúc sinh đạn.
  for (const [p, attrs] of Object.entries(clip.curves)) if (/spawner|(^|\/)spawnpoint$/i.test(p) && !/vfx/i.test(p) && (attrs.m_IsActive || attrs.spawnProjectileNow)) {
    const trig = attrs.spawnProjectileNow || attrs.m_IsActive;
    let prev = false;
    for (let f = 0; f < frames; f++) {
      const on = at(trig, f) >= 0.5 && (!attrs.spawnProjectileNow || !attrs.m_IsActive || at(attrs.m_IsActive, f) >= 0.5);
      if (on && !prev) { // sinh đạn = prefab đang gán lúc đó (hoặc prefab mặc định của Spawner)
        if (spawn === null || f < spawn) spawn = f;
        const items = clip.spawnItems[p];
        let item = opts.spawnerDefaults?.[p.split('/').pop()] || null;
        if (items && items.length) { item = items[0][1]; for (const [t, g] of items) if (t * 60 <= f + 0.01) item = g; }
        if (item) spawned.push({ frame: f, guid: item, path: p });
      }
      prev = on;
    }
  }
  return { hits: merged, spawn, spawned, invul: invulFrames(clip, opts.hurtboxes || {}, frames) };
}
// Invuln theo Hurtbox.cs: mỗi frame xét các hurtbox đang bật (clip bật/tắt hoặc mặc định trong prefab) và cờ
// *Vulnerable của chúng. Không hurtbox nào nhận đòn đánh + đạn = Full; chỉ không nhận đòn đánh = Strike;
// chỉ không nhận đòn "head" (anti-air) = Head; chỉ không nhận đạn = Projectile; không hurtbox nào bị vật = Grab.
function invulFrames(clip, hurtDefs, frames) {
  const names = Object.keys(hurtDefs);
  const out = { Full: [], Strike: [], Head: [], Projectile: [], Grab: [], Counter: [] };
  if (!names.length) return out;
  const parent = clip.curves['Hurtboxes'] && clip.curves['Hurtboxes'].m_IsActive;
  for (let f = 0; f < frames; f++) {
    const boxes = [];
    if (!parent || at(parent, f) >= 0.5) for (const n of names) {
      const c = clip.curves['Hurtboxes/' + n] || {}, d = hurtDefs[n];
      if (!(c.m_IsActive ? at(c.m_IsActive, f) >= 0.5 : d.active)) continue;
      boxes.push(Object.fromEntries([...HURT_KEYS, 'guardPoint'].map(k => [k, c[k] ? at(c[k], f) >= 0.5 : d[k]])));
    }
    const any = k => boxes.some(b => b[k]);
    const strikeInv = !any('headVulnerable') && !any('midVulnerable') && !any('lowVulnerable') && !any('sweepVulnerable');
    if (strikeInv && !any('projectileVulnerable')) out.Full.push(f);
    else if (strikeInv) out.Strike.push(f);
    else if (!any('headVulnerable')) out.Head.push(f);
    else if (!any('projectileVulnerable')) out.Projectile.push(f);
    if (!any('grabVulnerable')) out.Grab.push(f);
    // guardPoint: trúng hurtbox này thì kẻ tấn công bị khựng (Mizuumi ghi "Counter")
    if (any('guardPoint')) out.Counter.push(f);
  }
  return out;
}

// ---- Đạn / vật thể được sinh ra ----
const prefabIndex = {}, ctrlIndex = {};
(function indexAssets() {
  const walk = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.prefab.meta')) { const g = (fs.readFileSync(p, 'utf8').match(/guid: (\w+)/) || [])[1]; if (g) prefabIndex[g] = p.slice(0, -5); }
  } };
  walk(path.join(A33, 'GameObject'));
  for (const f of fs.readdirSync(CTRL)) if (f.endsWith('.controller.meta')) {
    const g = (fs.readFileSync(path.join(CTRL, f), 'utf8').match(/guid: (\w+)/) || [])[1]; if (g) ctrlIndex[g] = path.join(CTRL, f.slice(0, -5));
  }
})();
const projCache = {};
// Số hit thực tế của đạn khi không đúng min(maxNumberOfHits, durability): Coco 214H trúng 1 lần rồi
// transitionOnHitConfirm sang QCBEX_Followup bắn viên thứ 2 (Mizuumi: 60,60), không phải 60x4
const PROJ_HITS = { CocoFireH: 1 };
// Trả về các hit của 1 prefab đạn (kể cả vật nó sinh ra khi nổ), start tính từ lúc đạn xuất hiện
function projectileHits(guid, depth = 0, seen = new Set()) {
  if (!prefabIndex[guid] || seen.has(guid) || depth > 3) return [];
  seen.add(guid);
  if (projCache[guid] && depth === 0) return projCache[guid];
  const pf = parsePrefab(prefabIndex[guid]);
  const name = path.basename(prefabIndex[guid], '.prefab');
  let hits = [];
  const clips = pf.controller && ctrlIndex[pf.controller] ? parseController(ctrlIndex[pf.controller]).map(s => s.clip).filter(Boolean) : [];
  for (const c of [...new Set(clips)]) {
    const clip = parseClip(path.join(CLIPS, c));
    const a = analyse(clip, pf.hitboxes, clip.frames || 1, { alwaysActiveDefaults: true });
    if (a.hits.length) { hits = a.hits; break; } // state mặc định thường là state đầu tiên có hitbox
  }
  if (!hits.length && !clips.length) hits = analyse({ frames: 1, curves: {}, spawnItems: {} }, pf.hitboxes, 1, { alwaysActiveDefaults: true }).hits;
  hits = hits.filter(h => h.damage > 0 || h.kd).map(h => ({ ...h, src: name }));
  // đạn nhiều hit: BaseProjectile.cs trừ 1 durability mỗi lần trúng (hết nếu destroyOnHitPlayer)
  // -> số hit = min(maxNumberOfHits, durability), vd sao tụ lực của Suisei 23x3, 22x5.
  // Damage từng hit: UpdateProjectileHitboxProps (mỗi frame, trừ frame sinh ra) đặt damage = damage[số hit đã trúng]
  // nếu số đó < số phần tử hitStunFrames (list int32 little-endian dạng hex), vd Korone 236H 46 rồi 60.
  const ptxt = fs.readFileSync(prefabIndex[guid], 'utf8');
  const pdoc = ptxt.split('\n--- ').find(d => /\n  durability: /.test(d)) || '';
  const dura = /\n  destroyOnHitPlayer: 1/.test(pdoc) ? 1 : parseInt((pdoc.match(/\n  durability: (\d+)/) || [])[1] || '1', 10);
  const int32s = k => { const hx = (pdoc.match(new RegExp(`\\n  ${k}: ([0-9a-f]*)\\n`)) || [])[1] || '';
    return Array.from({ length: hx.length >> 3 }, (_, i) => Buffer.from(hx.slice(i * 8, i * 8 + 8), 'hex').readInt32LE(0)); };
  const hsList = int32s('hitStunFrames'), dmgList = int32s('damage');
  // tổng hit của mọi cửa sổ hitbox cũng không quá durability (Ollie 236L: 3 hitbox nhưng chạm là biến mất -> 1 hit)
  let left = PROJ_HITS[name] ?? (pdoc ? dura : Infinity);
  hits = hits.flatMap(h => {
    let cur = h.damage; // giá trị đã đặt được giữ nguyên khi hết list
    const n = Math.min(left, PROJ_HITS[name] ?? Math.max(1, Math.min(h.maxHits || 1, dura)));
    left -= n;
    return Array.from({ length: n }, (_, k) => {
      if (k < hsList.length && k < dmgList.length) cur = dmgList[k];
      return { ...h, damage: cur, count: 1 };
    });
  });
  // vật sinh ra khi đạn nổ/biến mất (không biết chính xác thời điểm -> chỉ lấy damage/thuộc tính)
  // chỉ tính khi đạn gốc không tự gây damage (rocket 0 dmg -> vụ nổ 120), tránh cộng trùng (TNT 100 + vụ nổ 100)
  if (!hits.some(h => h.damage > 0)) {
    for (const r of pf.refs) for (const h of projectileHits(r, depth + 1, seen)) hits.push({ ...h, start: null, end: null, chained: true });
  } else {
    // đạn tự gây damage rồi nổ ra vật có damage khác (Pekora 22S: mũi tên 20 + vụ nổ 25 = (20, 25)x4);
    // vụ nổ cùng damage với hitbox nổ trong clip của vật gốc thì là một (TNT 100)
    const onDestroy = (pdoc.match(/\n  itemCreatedOnDestroy: \{fileID: -?\d+, guid: (\w+)/) || [])[1];
    const own = new Set(hits.map(h => h.damage));
    if (onDestroy) for (const h of projectileHits(onDestroy, depth + 1, seen)) if (h.damage > 0 && !own.has(h.damage)) hits.push({ ...h, start: null, end: null, chained: true });
  }
  // vật trung gian chỉ có Spawner (Suisei 22S: cometSource sinh 5 sao chổi theo clip): damage của từng vật sinh ra
  if (!hits.some(h => h.damage > 0)) {
    for (const c of [...new Set(clips)]) {
      const clip = parseClip(path.join(CLIPS, c));
      const sp = analyse(clip, pf.hitboxes, clip.frames || 1, { spawnerDefaults: pf.spawnerItems }).spawned;
      for (const s of sp) for (const h of projectileHits(s.guid, depth + 1, new Set(seen))) hits.push({ ...h, start: h.start == null ? null : s.frame + h.start, end: h.end == null ? null : s.frame + h.end });
      if (sp.length) break;
    }
  }
  if (depth === 0) projCache[guid] = hits;
  return hits;
}
// Để vẽ ảnh đạn: prefab + clip + frame hitbox đầu tiên của đạn (cùng cách chọn clip như projectileHits).
// Vật không tự có hitbox mà sinh ra vật khác (Aki gọi người -> tia, mìn của Sora -> vụ nổ): vẽ vật ở frame
// Spawner của nó bắn, kèm vật được sinh ra (chain), tối đa 3 tầng.
// seen: các prefab trên nhánh hiện tại (basePrefab của vật được sinh trỏ ngược về chính nó/vật gốc -> tránh lặp)
function projectileShot(guid, depth = 0, seen = new Set()) {
  if (!prefabIndex[guid] || depth > 3 || seen.has(guid)) return null;
  seen = new Set([...seen, guid]);
  const pf = parsePrefab(prefabIndex[guid]);
  const clips = pf.controller && ctrlIndex[pf.controller] ? parseController(ctrlIndex[pf.controller]).map(s => s.clip).filter(Boolean) : [];
  let chained = null;
  for (const c of [...new Set(clips)]) {
    const clip = parseClip(path.join(CLIPS, c));
    const a = analyse(clip, pf.hitboxes, clip.frames || 1, { alwaysActiveDefaults: true, spawnerDefaults: pf.spawnerItems });
    if (a.hits.length) return { prefab: prefabIndex[guid], clip: path.join(CLIPS, c), frame: a.hits[0].start };
    if (!chained) for (const s of a.spawned) {
      if (!projectileHits(s.guid).length) continue;
      const sub = projectileShot(s.guid, depth + 1, seen);
      if (sub) { chained = { prefab: prefabIndex[guid], clip: path.join(CLIPS, c), frame: s.frame, chain: [{ ...sub, spawnerPath: s.path }] }; break; }
    }
  }
  if (chained) return chained;
  // không có clip/Spawner: vật sinh ra khi nổ (itemCreatedOnDestroy) -> đặt tại chỗ vật gốc
  for (const r of pf.refs) {
    if (!projectileHits(r).length) continue;
    const sub = projectileShot(r, depth + 1, seen);
    if (sub) return { prefab: prefabIndex[guid], clip: clips[0] ? path.join(CLIPS, clips[0]) : null, frame: 0, chain: [{ ...sub, spawnerPath: null }] };
  }
  return { prefab: prefabIndex[guid], clip: null, frame: 0 };
}
// Nhãn On Hit theo thuộc tính hitbox (giống quy ước Mizuumi)
function hitLabel(h) {
  if (!h) return null;
  if (h.kd === 1) return h.hkd === 1 ? 'HKD' : h.hkd === 2 ? 'SKD (Counter: HKD)' : 'SKD';
  if (h.gb) return 'Groundbounce';
  if (h.wb) return 'Wallbounce';
  // Launch: attackLevel LAUNCHER hoặc hất lên đủ mạnh. Game dùng y = 4 cho knockback tung combo mặc định
  // (defaultJuggleKnockbackY); y nhỏ (0.13–2.5) chỉ hất nhẹ, không coi là Launch.
  if (h.level === 7 || h.kbY >= LAUNCH_KB_Y) return 'Launch';
  return null;
}
const LAUNCH_KB_Y = 3;
// Tên + input của các đòn chung (SharedLargeMoveset.asset: Overhead = nút OVERHEAD (M+H),
// Burst = nút BURST (L+M+H), GuardCancel = 6 + OVERHEAD); Grab/Throw: 5G hoặc 4G
const UNIVERSAL = { Overhead: 'Universal Overhead (M+H)', Burst: 'Burst (L+M+H)', GuardCancel: 'Superchat Reversal (6M+H)', Throw: 'Throw (5G/4G)' };
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
// guid -> file Moveset (bộ chiêu chung SharedLargeMoveset* + bộ chiêu riêng)
const MOVESET_BY_GUID = {};
// ảnh hitbox: thư mục public của frontend, URL tương ứng
const HITBOX_DIR = path.join(__dirname, '..', '..', 'public', 'hitboxes', 'game');
const HITBOX_URL = '/hitboxes/game';
const HB = createRenderer(exportsDirs);
// đạn dừng lại trong vòng REST_MAX frame sau khi sinh thì ảnh vẽ ở chỗ dừng (đạn spline bay rất lâu như SoraProjectile3 thì không)
const REST_MAX = 150;
const SE_KOYORI_STANCE = '4f7e01f417e7c7847a24472b5fbc9a60'; // MonoBehaviour/SEKoyoriStance.asset
for (const fn of fs.readdirSync(path.join(A33, 'MonoBehaviour'))) if (/Moveset.*\.asset$/.test(fn)) {
  const g = (fs.readFileSync(path.join(A33, 'MonoBehaviour', fn + '.meta'), 'utf8').match(/guid: (\w+)/) || [])[1];
  if (g) MOVESET_BY_GUID[g] = path.join(A33, 'MonoBehaviour', fn);
}
const CHARS = { Fubuki:1, Korone:2, Sora:3, Ayame:4, Suisei:5, Coco:6, Botan:7, Aki:8, Pekora:9, Ina:10, Ollie:11, Koyori:12, Bijou:13 };
// state không phải đòn riêng (cutscene, giữ nút, hồi phục, di chuyển...)
const SKIP_STATE = /shortcut|cutscene|confirm|_recovery|recovery$|landing|_hold|hold$|pushblock|alphacounter|fall|crouch_(reverse|inverse)|^grab \d|_land|_corner|^comet_spawn|^charge_level/i;
// Chiêu giữ nút: state khởi đầu (input) -> state giữ (ChargeableMove; null = chính state khởi đầu) -> state thả theo
// khoảng Charge (đọc từ transition của Animator). Mỗi khoảng 1 dòng; số frame giữ = frame sớm nhất thả được vào
// khoảng đó = max(minimumCharge, cận dưới) + 1. Khoảng đầu khi có state giữ riêng = bấm nhả ngay (không cộng giữ).
// label 'lv': 214L, 214L (Lv2), 214L (Lv3) (Suisei); 'bracket': 214L, 214[L] (ký hiệu giữ nút như Mizuumi)
const CHARGE_MOVES = {
  Suisei: { QCB_L: { hold: 'Charge', label: 'lv' }, QCB_M: { hold: 'Charge 0', label: 'lv' } },
  Bijou: { QCB_L: { hold: null, label: 'bracket' }, QCB_M: { hold: null, label: 'bracket' }, QCB_H: { hold: null, label: 'bracket' } },
  Ollie: { QCB_M: { hold: 'Charge', label: 'bracket' } },
};
// giữ nút không tạo chiêu riêng (Bijou 22S giữ = kéo dài thế phản đòn)
const HOLD_SKIP = { Bijou: ['DD_S'] };
// state không hitbox vẫn là chiêu riêng (Koyori đổi stance 22S, lượn j.214L theo stance)
const KEEP_STATES = { Koyori: ['EnterStance', 'LeaveStance', 'Glide_offense', 'Glide_defense'] };
// state dùng chung 1 mục Moveset nhưng game có tên/mô tả riêng (general.dat "<Nhân vật>_<khóa>_Name/_Description"):
// Koyori 22S vào stance (SEKoyoriStance = Gadget) / rời stance (về Chemistry)
const STATE_LOC = { Koyori: { EnterStance: 'DD_SE', LeaveStance: 'DD_SC' } };
// Ảnh hitbox có thêm tư thế chuẩn bị (frame trong clip của đòn) đặt bên trái, cho đòn lao người khó hình dung
// (Bijou 236S: frame 40 = tư thế cuối trước khi lao, ngay sau super freeze)
const LEAD_IN = { Bijou: { '236S': 40 } };
// ảnh tư thế của chiêu không đánh: vị trí frame trong đoạn (mặc định 0.4), đổi riêng từng chiêu (0.5 = giữa)
const POSE_AT = { Coco: { 'j.S': 0.5 } };
// ảnh đạn thêm trước ảnh vụ nổ:
// - flying: N -> 1 ảnh mọi đạn của chiêu đang bay, N frame sau đạn sinh cuối (Pekora 22H: bom xanh + bom đỏ nổ
//   chồng lên nhau, ảnh vụ nổ không cho thấy có 2 quả)
// - placed: clip -> ảnh vật vừa đặt xuống, dùng clip chờ nổ của nó (Pekora 22L: bom đỏ, clip có hitbox là lúc nổ)
const SHOT_EXTRA = { Pekora: { '22H': { flying: 12 }, '22L': { placed: 'pekora_tnt_idle.anim' } } };
// damage không tính được chỉ từ file game (số hit phụ thuộc lúc đối thủ nằm trong hitbox, refresh theo thời gian thực
// gồm cả hitstop): ghi theo Mizuumi. Botan 236S: cutscene 5x16 rồi 8x12 (game đổi damage 5 -> 8 ở frame 81)
const DAMAGE_FIX = { Botan: { '236S': '255(1, 78, 5x16, 8x12)' } };
function notationOf(ms) {
  // input chính là S không hướng (Ollie) -> dùng input thay thế có hướng
  let btn = ms.btn, mot = ms.mot;
  if (btn === 7 && ms.alt && [4, 5, 6].includes(ms.alt[0])) { btn = ms.alt[0]; mot = ms.alt[1]; }
  if (!BTN[btn]) return null; // không có nút bấm -> không phải đòn nhập trực tiếp
  return (ms.air ? 'j.' : '') + (MOT[mot] || (ms.air ? '' : '5')) + BTN[btn];
}
// Damage theo kiểu Mizuumi: 1 hit -> số; nhiều hit -> "tổng(từng hit)", hit liên tiếp bằng nhau gộp "18x16"
function fmtDamage(parts) {
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0];
  const groups = [];
  for (const d of parts) { const g = groups[groups.length - 1]; if (g && g[0] === d) g[1]++; else groups.push([d, 1]); }
  if (groups.length === 1 && groups[0][1] > 1) return `${groups[0][0]}x${groups[0][1]}`;
  // cả chuỗi là 1 cụm lặp lại (Suisei 22S: 5, 45 mỗi sao chổi x5) -> "250((5, 45)x5)"
  for (let p = 2; p <= parts.length / 2; p++) {
    if (parts.length % p || !parts.every((d, i) => d === parts[i % p])) continue;
    return `${parts.reduce((x, y) => x + y, 0)}((${parts.slice(0, p).join(', ')})x${parts.length / p})`;
  }
  return `${parts.reduce((x, y) => x + y, 0)}(${groups.map(([d, n]) => n > 1 ? `${d}x${n}` : d).join(', ')})`;
}
// Tên chiêu: chuẩn theo command list trong game (tên trong Moveset, theo input); Mizuumi chỉ dùng cho
// phần game không đặt tên (ký hiệu follow-up 236L~L, stance c./g....). Gộp follow-up/cinematic vào chiêu gốc.
// Bảng: database/data/mizuumi_names.json
// mô tả chiêu tiếng Việt (game chỉ có en/jp): { "<câu tiếng Anh trong game>": "<bản dịch>" }
const DESC_VI_FILE = path.join(__dirname, '..', 'data', 'move_descriptions_vi.json');
const DESC_VI = fs.existsSync(DESC_VI_FILE) ? JSON.parse(fs.readFileSync(DESC_VI_FILE, 'utf8')) : {};
const missingVi = new Set();
const MIZUUMI = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'mizuumi_names.json'), 'utf8'));
function applyMizuumi(ch, moves, gameNames) {
  const cfg = MIZUUMI[ch] || {};
  const used = new Set();
  const byInput = new Map(moves.map(m => [m.input, m]));
  const remove = m => moves.splice(moves.indexOf(m), 1);
  // 1) gộp / bỏ
  for (const m of [...moves]) {
    if (!(m.input in cfg)) continue;
    used.add(m.input);
    const v = cfg[m.input];
    if (v === null) { remove(m); continue; }
    if (typeof v === 'string' && v.startsWith('+')) {
      const p = byInput.get(v.slice(1));
      if (!p) throw new Error(`mizuumi_names.json: ${ch} "${m.input}" gộp vào "${v.slice(1)}" không tồn tại`);
      // đòn túm (không damage) vẫn ghi 0 như Mizuumi: 170(0, 170)
      const grab = p.guard === 'Throw' || /Unblockable/.test(p.properties || '');
      p._dmg = [...(p._dmg.length || !grab ? p._dmg : [0]), ...m._dmg];
      p.DAMAGE = fmtDamage(p._dmg);
      // kết quả khi trúng lấy theo đoạn cuối (KD, Launch...)
      if (m.ADV_ON_HIT != null && !/^[+-]?\d+$/.test(String(m.ADV_ON_HIT))) p.ADV_ON_HIT = m.ADV_ON_HIT;
      // damage follow-up đã ghi trong cột Sát thương (140(40, 100)) -> không thêm thuộc tính
      const props = (p.properties || '').split(', ').filter(x => x && !/^Biến thể/.test(x));
      p.properties = [...new Set(props)].join(', ') || null;
      // không lấy aliases của follow-up: tránh chiêu gốc khớp nhầm dòng follow-up cũ trong DB
      remove(m);
    }
  }
  // 2) đổi tên
  for (const m of moves) {
    const v = cfg[m.input];
    if (typeof v !== 'string' || v.startsWith('+')) {
      if (v === undefined && m.move_type !== 'normal' && !/^(Throw|Overhead|Burst|Guard Cancel)$/.test(m.input)) console.warn(`  ! ${ch}: "${m.input}" (${m.CHAR_MOVE}) chưa có tên Mizuumi`);
      continue;
    }
    const base = m.input.replace(/\s*\([^)]*\)\s*$/, '');
    // "@" / "{name}" = tên trong command list của game ứng với input gốc
    // "@" = tên game của input gốc; trong chuỗi "=..." thì "{name}" = tên game của input gốc, "{236L}" = tên game của input đó
    const gameName = key => {
      const n = gameNames[key];
      if (!n) throw new Error(`mizuumi_names.json: ${ch} "${m.input}" cần tên game của "${key}" nhưng game không có`);
      return n;
    };
    const [nm, label] = v.split('|');
    const display = v.startsWith('=') ? v.slice(1).replace(/\{([^}]+)\}/g, (_, k) => gameName(k === 'name' ? base : k))
      : `${nm === '@' ? gameName(base) : nm}${label ? ' – ' + label : ''} (${base})`;
    if (display !== m.CHAR_MOVE) m.aliases = [...new Set([...(m.aliases || []), m.CHAR_MOVE])];
    m.CHAR_MOVE = display;
    // state không gắn với Moveset (vd Coco "DD S") nhưng là chiêu motion -> nhóm Special Attacks
    const shownInput = (display.match(/\(([^()]*)\)$/) || [])[1] || '';
    if (m.move_type === 'normal' && /^(j\.)?(\d{2,}|\[\d\])/.test(shownInput)) m.move_type = 'special';
    // đòn có tên + input hướng (vd Korone "Orayo! (6M)") -> Command Normals
    else if (m.move_type === 'normal' && /^[^(]+\S \((j\.)?[1-9][LMH](~[LMH])*\)$/.test(display)) m.move_type = 'command_normal';
  }
  // đòn thường hướng 4/6 không tên (vd Botan 4M) cũng là command normal; 3H là đòn thường (nút S khi ngồi)
  for (const m of moves) {
    if (m.move_type === 'normal' && /^(j\.)?[4689][LMH]$/.test(m.input)) m.move_type = 'command_normal';
    let props = (m.properties || '').split(', ').filter(x => x && !/^Biến thể/.test(x));
    // đòn vật dạng special/super = Command Grab (đã bao hàm không đỡ được)
    if (m.guard === 'Throw' && m.move_type !== 'throw') props = ['Command Grab', ...props.filter(x => x !== 'Unblockable')];
    m.properties = props.join(', ') || null;
  }
  for (const m of moves) { delete m._dmg; if (m.aliases && !m.aliases.length) delete m.aliases; }
  for (const k of Object.keys(cfg)) if (!used.has(k) && !moves.some(m => m.input === k)) console.warn(`  ! ${ch}: mizuumi_names.json có "${k}" nhưng game không có đòn này`);
}

// ===== Ảnh hitbox cho chiêu Collab (COLLAB_HITBOX_OUT=<file.json>, gọi từ extract_game_collabdata.js) =====
// Prefab Resources/collab_prefabs/CO_<Tên>_callin|offcollab có cấu trúc như nhân vật (Animator + Hitbox + Spawner):
// mỗi state (bỏ bản *_loopable dùng cho chế độ tập) -> frame hitbox trên người collab (chọn như Mizuumi) + mỗi loại
// đạn 1 ảnh ở frame sinh đầu tiên; tối đa MAX_IMAGES ảnh. Chiêu không có hitbox/đạn gây damage (buff, khiên, sóng đẩy)
// -> 1 ảnh tư thế (chỉ hurtbox) ở giữa động tác. Ghi public/hitboxes/collab/<slug>/<kind>[_n].png.
const COLLAB_HB_DIR = path.join(__dirname, '..', '..', 'public', 'hitboxes', 'collab');
const COLLAB_HB_URL = '/hitboxes/collab';
const COLLAB_KIND = { callin: 'star_call_in', offcollab: 'off_collab' };
// renderer riêng cho collab: bỏ lớp chớp trắng phủ màn hình (vd suisei_ult_white trong Time Slow của Ame)
const HBC = createRenderer(exportsDirs, { respectAlpha: true, skipSprite: (sp) => /(_white|SquareWhite)\.png$/i.test(sp.texture) }); // + Square x30 chớp màn hình (Moona call-in)
// 2 ảnh gần như giống hệt (sóng Kanata lặp lại, xe tải Risu chạy ngang) -> chỉ giữ ảnh đầu
async function nearlySame(a, b) {
  const sharp = require('sharp');
  const px = (file) => sharp(file).flatten({ background: '#000' }).resize(24, 24, { fit: 'fill' }).greyscale().raw().toBuffer();
  const [x, y] = await Promise.all([px(a), px(b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d += Math.abs(x[i] - y[i]);
  return d / x.length < 10;
}
// Chiêu collab mà cách tự động vẽ sai (đạn do script sinh, vật phủ kín sân, collab ghép từ nhiều sprite...):
// cấu hình riêng theo '<slug>/<callin|offcollab>':
//   allLayers: vẽ mọi sprite đang bật + hitbox (R-TRUS: tay/chân là sprite con không chạm hitbox)
//   replace: bỏ ảnh tự động; before / after: thêm ảnh trước / sau ảnh tự động; shotNote: ghi chú cho ảnh đạn tự động
// Mỗi ảnh = { label, crop: {x0,x1,y0,y1} (world), pieces: [...] }; mỗi piece là 1 prefab vẽ tại 1 frame:
//   { prefab (mặc định prefab collab), clip (mặc định clip đầu của controller), frame, at: [x, y],
//     spawnAt: [frame, spawnerPath] (đặt tại Spawner của prefab collab ở frame đó, kể cả targetPointLocked),
//     partner: true (đồng đội giả = PreviewCharacter của prefab, sprite đứng yên Fubuki mà dev dùng trong editor),
//     hits: false (không vẽ hitbox) }
const COLLAB_FIX = {
  'flayon/callin': { allLayers: true },
  // khiên đặt xuống (FlayonCollabHomingShield, Spawner frame 30) trước ảnh vụ nổ khi bị đánh trúng
  'flayon/offcollab': { allLayers: true, shotNote: 'khi nổ', before: [{ label: '31 (Projectile, khiên)', pieces: [
    { clip: 'CO_Flayon_offcollab.anim', frame: 30 },
    { prefab: 'FlayonCollabHomingShield.prefab', clip: 'CO_flayon_homingshield.anim', frame: 12, spawnAt: [30, 'Spawner'] },
  ] }] },
  // biển + sóng cố tình phủ kín sân -> chỉ lấy đoạn gần Kanata + 1 con sóng (CO_Kanata_wave, speed 7)
  'kanata/offcollab': { replace: true, images: [{ label: '6 (sóng: Projectile)', crop: { x0: -1.6, x1: 3.6, y0: -1.9 }, pieces: [
    { clip: 'CO_Kanata_offcollab.anim', frame: 5, hits: false },
    { prefab: 'CO_Kanata_wave.prefab', frame: 10, at: [2.2, 0] },
  ] }] },
  // lực hút phủ cả sân (2 hitbox rộng 20) -> lấy đoạn gần Moona; frame 5-12 là chớp trắng (Burst) che hết -> frame 21
  'moona/offcollab': { replace: true, images: [{ label: '21', crop: { x0: -3.2, x1: 3.2, y0: -1.6, y1: 2.2 }, pieces: [
    { clip: 'CO_moona_offcollab.anim', frame: 20 },
  ] }] },
  // 3 hạt dẻ (CO_Risu_nutfollow, do RisuProjectile sinh) lơ lửng trên đầu đồng đội; bấm đòn thường -> hạt dẻ lao ra
  'risu/offcollab': { replace: true, images: [
    { label: '1 (3 hạt dẻ trên đầu đồng đội)', pieces: [
      { clip: 'CO_Risu_Offcollab.anim', frame: 30, hits: false },
      { partner: true },
      { prefab: 'CO_Risu_nutfollow.prefab', clip: 'CO_Risu_nut_loop.anim', frame: 5, at: [-0.5, 0.25] },
    ] },
    { label: '14 (hạt dẻ tấn công: Projectile)', pieces: [
      { partner: true },
      { prefab: 'CO_Risu_nutfollow.prefab', clip: 'CO_Risu_Nut_attack.anim', frame: 13, at: [-0.5, 0.25] },
    ] },
  ] },
  // ninja (CO_Iroha_Ninja, IrohaOffCollabProjectile sinh mỗi 18 frame) nhảy vào rồi bị Iroha chém (CO_Iroha_Ninja_slash)
  'iroha/offcollab': { replace: true, images: [
    { label: 'ninja 2 (Iroha lao vào ninja)', pieces: [{ prefab: 'CO_Iroha_Ninja_slash.prefab', clip: 'CO_Iroha_ninja.anim', frame: 1 }] },
    { label: 'ninja 4 (chém: Projectile)', pieces: [{ prefab: 'CO_Iroha_Ninja_slash.prefab', clip: 'CO_Iroha_ninja.anim', frame: 3 }] },
  ] },
  // ghim bản đồ (CO_Azki_pin) rơi xuống chỗ đối thủ (Spawner targetPointLocked, frame 22)
  'azki/callin': { replace: true, images: [{ label: '23 (Projectile)', pieces: [
    { clip: 'CO_Azki_callin.anim', frame: 22, hits: false },
    { prefab: 'CO_Azki_pin.prefab', clip: 'CO_Azki_pin.anim', frame: 3, spawnAt: [22, 'Spawner'] },
  ] }] },
  'azki/offcollab': { before: [{ label: '3 (khởi động)', pieces: [{ clip: 'CO_Azki_offcollab.anim', frame: 2, hits: false }] }] },
  // xung thời gian: hitbox 8x5 bật từ frame 2, vòng bánh răng (Gears) chỉ hiện từ ~frame 8 -> lấy frame 17 (hitbox bật lại)
  'ame/offcollab': { replace: true, images: [
    { label: 'callin_startup 16', pieces: [{ clip: 'CO_ame_callin_startup.anim', frame: 15 }] },
    { label: 'offcollab 17', pieces: [{ clip: 'CO_ame_offcollab.anim', frame: 16 }] },
  ] },
  // xung đẩy 2 bên (Hitbox + Hitbox (1), frame 25-55) quanh Fauna và đồng đội (CO_Fauna_Effect chỉ là hitbox
  // kích hoạt 0 damage, không sprite -> không vẽ)
  'fauna/offcollab': { replace: true, images: [{ label: '25', pieces: [
    { partner: true },
    { clip: 'AC_Fauna_offcollab.anim', frame: 24 },
  ] }] },
  // đứng chờ bị đánh (charging: Hitbox (1) bật suốt) -> trúng thì dừng thời gian: hitbox 50x50 phủ cả màn -> cắt gần Kronii
  'kronii/offcollab': { replace: true, images: [
    { label: 'charging 31 (chờ bị đánh)', pieces: [{ clip: 'CO_kronii_offcollab_charging.anim', frame: 30 }] },
    { label: '7 (dừng thời gian)', crop: { x0: -2, x1: 2, y0: -1.3, y1: 1.7 }, pieces: [{ clip: 'CO_kronii_offcollab.anim', frame: 6 }] },
  ] },
  // 3 mầm cây ở 3 khoảng cách cố định (Spawner frame 30 / 50 / 70) -> 1 ảnh lúc cả 3 đã mọc
  'fauna/callin': { replace: true, images: [{ label: '31 + 51 + 71 (Projectile)', pieces: [
    { clip: 'AC_Fauna_callin.anim', frame: 90, hits: false },
    { prefab: 'CO_Fauna_saplingMine.prefab', clip: 'AC_Fauna_sap_place.anim', frame: 19, spawnAt: [30, 'Spawner'] },
    { prefab: 'CO_Fauna_saplingMine.prefab', clip: 'AC_Fauna_sap_place.anim', frame: 19, spawnAt: [50, 'Spawner'] },
    { prefab: 'CO_Fauna_saplingMine.prefab', clip: 'AC_Fauna_sap_place.anim', frame: 19, spawnAt: [70, 'Spawner'] },
  ] }] },
};
const PREVIEW_PARTNER_SPRITE = '569b7d3d1d7d97f4ab11b43d6cb0fe52'; // fubuki_idle_0: PreviewCharacter của prefab collab
const findClip = (name) => exportsDirs.map(d => path.join(d, 'AnimationClip', name)).find(f => fs.existsSync(f));
const findPrefabByName = (name) => Object.values(prefabIndex).find(p => path.basename(p) === name);
// Vẽ 1 ảnh ghép từ nhiều prefab (COLLAB_FIX)
async function renderCollabComposite(collabPrefab, collabCtrl, img, outFile) {
  const layers = [], boxes = [];
  const t0 = HBC.tree(collabPrefab);
  for (const pc of img.pieces) {
    if (pc.partner) {
      const n = Object.values(t0.nodes).find(x => x.name === 'PreviewCharacter');
      const sp = HBC.sprite((n && n.sprite && n.sprite.guid) || PREVIEW_PARTNER_SPRITE);
      const p = (n && n.pos) || { x: -0.5, y: 0.25 };
      if (sp) layers.push({ name: 'partner', root: false, sprite: sp, m: [1, 0, 0, 1, p.x + (pc.at ? pc.at[0] : 0), p.y + (pc.at ? pc.at[1] : 0)] });
      continue;
    }
    const prefab = pc.prefab ? findPrefabByName(pc.prefab) || path.join(path.dirname(collabPrefab), pc.prefab) : collabPrefab;
    if (!fs.existsSync(prefab)) throw new Error('không thấy prefab ' + pc.prefab);
    let clip = pc.clip ? findClip(pc.clip) : null;
    if (!clip) {
      const pf = parsePrefab(prefab), ctrl = pf.controller && (ctrlIndex[pf.controller] || collabCtrl[pf.controller]);
      const st = ctrl && parseController(ctrl).find(s => s.clip);
      clip = st ? findClip(st.clip) || path.join(CLIPS, st.clip) : null;
    }
    let base = [1, 0, 0, 1, pc.at ? pc.at[0] : 0, pc.at ? pc.at[1] : 0];
    if (pc.spawnAt) {
      const ownClip = findClip(img.pieces.find(x => !x.prefab && !x.partner).clip);
      base = HBC.spawnBase(collabPrefab, ownClip, pc.spawnAt[0], pc.spawnAt[1]);
      if (!base) throw new Error('không tính được vị trí Spawner ' + pc.spawnAt[1]);
    }
    const sc = HBC.scene(HBC.tree(prefab), clip, pc.frame || 0, { base, hitFilter: pc.hits === false ? () => false : (nm) => /^Hitbox\d*( \(\d+\))?$/i.test(nm) }); // Hitbox, Hitbox2, Hitbox (1)
    layers.push(...sc.layers.map(L => ({ ...L, root: false })));
    boxes.push(...sc.boxes.filter(b => b.kind === 'hit'));
  }
  return HBC.renderParts({ layers, boxes, crop: img.crop }, outFile);
}
async function renderCollabHitboxes(outJson) {
  const dir = exportsDirs.map(d => path.join(d, 'Resources', 'collab_prefabs')).find(d => fs.existsSync(d));
  if (!dir) throw new Error('Không thấy Resources/collab_prefabs');
  // controller của collab có thể nằm ở bản export khác với thư mục CTRL
  const ctrlAll = {};
  for (const d of exportsDirs) {
    const cd = path.join(d, 'AnimatorController');
    if (fs.existsSync(cd)) for (const f of fs.readdirSync(cd)) if (f.endsWith('.controller.meta')) {
      const g = (fs.readFileSync(path.join(cd, f), 'utf8').match(/guid: (\w+)/) || [])[1]; if (g) ctrlAll[g] = path.join(cd, f.slice(0, -5));
    }
  }
  const bodyHit = (p) => /^Hitbox\d*$/i.test(p.split('/').pop()); // bỏ HitboxEmpty (hitbox giả 0 damage)
  const dealsDamage = (guid) => projectileHits(guid).some(h => h.damage > 0 || h.kd);
  const result = {};
  // COLLAB_ONLY=<regex tên prefab>: chỉ vẽ lại vài chiêu (thử nghiệm; JSON ra chỉ có các chiêu đó)
  const only = process.env.COLLAB_ONLY ? new RegExp(process.env.COLLAB_ONLY, 'i') : null;
  if (!process.env.NO_HITBOX_IMAGES && !only) fs.rmSync(COLLAB_HB_DIR, { recursive: true, force: true });
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.prefab')).sort()) {
    const mm = f.match(/^CO_(\w+?)_(callin|offcollab)\.prefab$/i);
    if (!mm || (only && !only.test(f))) continue;
    const slug = mm[1].toLowerCase(), kind = COLLAB_KIND[mm[2].toLowerCase()];
    const fix = COLLAB_FIX[`${slug}/${mm[2].toLowerCase()}`] || {};
    if (only && !process.env.NO_HITBOX_IMAGES) {
      const sd = path.join(COLLAB_HB_DIR, slug), pre = kind === 'star_call_in' ? 'call-in' : 'off-collab';
      if (fs.existsSync(sd)) for (const x of fs.readdirSync(sd)) if (x.startsWith(pre)) fs.rmSync(path.join(sd, x));
    }
    const prefab = path.join(dir, f);
    const pf = parsePrefab(prefab);
    const ctrl = ctrlAll[pf.controller];
    if (!ctrl) { console.warn(`  ! ${f}: không thấy AnimatorController`); continue; }
    const seenClip = new Set();
    const states = parseController(ctrl).filter(s => s.clip && !/loopable/i.test(s.name) && !seenClip.has(s.clip) && seenClip.add(s.clip));
    const images = [];
    const seenShot = new Set();
    for (const st of fix.replace ? [] : states) {
      const clipFile = path.join(CLIPS, st.clip);
      const clip = parseClip(clipFile);
      // hitbox bật sẵn trong prefab mà clip không bật/tắt (Iroha/Kiara Off-Collab) -> active cả clip
      const a = analyse(clip, pf.hitboxes, clip.frames || 1, { spawnerDefaults: pf.spawnerItems, alwaysActiveDefaults: true });
      const hits = a.hits.filter(h => h.path == null || bodyHit(h.path));
      for (const fr of hits.length ? HBC.pickFrames(prefab, clipFile, hits) : []) images.push({ state: st.name, clip: clipFile, frame: fr });
      // mỗi loại đạn gây damage: 1 ảnh ở lần sinh đầu tiên (sóng/tên lửa sinh lặp lại cùng loại -> 1 ảnh)
      for (const s of a.spawned) {
        if (seenShot.has(s.guid) || !dealsDamage(s.guid)) continue;
        seenShot.add(s.guid);
        const shot = projectileShot(s.guid);
        if (shot && shot.prefab) images.push({ state: st.name, clip: clipFile, frame: s.frame, shots: [{ ...shot, spawnerPath: s.path }] });
      }
    }
    images.sort((x, y) => states.findIndex(s => s.name === x.state) - states.findIndex(s => s.name === y.state) || x.frame - y.frame);
    let picked = images;
    if (picked.length > MAX_IMAGES) {
      // giữ ít nhất 1 ảnh đạn nếu có, phần còn lại rải đều
      const shots = picked.filter(x => x.shots), body = picked.filter(x => !x.shots);
      const keepShots = shots.slice(0, Math.min(shots.length, Math.max(1, MAX_IMAGES - body.length)));
      const room = MAX_IMAGES - keepShots.length;
      const bodyPick = body.length <= room ? body : Array.from({ length: room }, (_, i) => body[Math.round((i * (body.length - 1)) / Math.max(1, room - 1))]);
      picked = [...new Set([...bodyPick, ...keepShots])].sort((x, y) => images.indexOf(x) - images.indexOf(y));
    }
    const multiState = new Set(picked.map(x => x.state)).size > 1;
    const out = [];
    const fileOf = (i, n) => `${slug}/${kind === 'star_call_in' ? 'call-in' : 'off-collab'}${n > 1 ? '_' + (i + 1) : ''}.png`;
    const jobs = [...(fix.before || []), ...(fix.images || []), ...picked, ...(fix.after || [])].map(j => (j.pieces ? { composite: j } : j));
    const bodyOpts = fix.allLayers ? { allLayers: true, hits: true } : {};
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i], file = fileOf(i, jobs.length);
      const ok = process.env.NO_HITBOX_IMAGES ? fs.existsSync(path.join(COLLAB_HB_DIR, file))
        : await (j.composite ? renderCollabComposite(prefab, ctrlAll, j.composite, path.join(COLLAB_HB_DIR, file))
          : j.shots ? HBC.renderProjectile(prefab, j.clip, j.frame, j.shots, path.join(COLLAB_HB_DIR, file), bodyOpts)
          : HBC.renderFrame(prefab, j.clip, j.frame, path.join(COLLAB_HB_DIR, file), bodyOpts)).catch(e => e);
      if (ok === true && !j.composite && !process.env.NO_HITBOX_IMAGES && out.length && await nearlySame(path.join(COLLAB_HB_DIR, out[out.length - 1].file), path.join(COLLAB_HB_DIR, file))) {
        fs.rmSync(path.join(COLLAB_HB_DIR, file)); continue;
      }
      const stateLabel = j.state ? j.state.replace(/^(AC|CO|C)_/i, '').replace(new RegExp('^' + slug + '_', 'i'), '') : '';
      if (ok === true) out.push({ file, label: j.composite ? j.composite.label : `${multiState ? stateLabel + ' ' : ''}${j.frame + 1}${j.shots ? ` (Projectile${fix.shotNote ? ', ' + fix.shotNote : ''})` : ''}` });
      else console.warn(`  ! ${f}: không vẽ được ${file}${ok && ok.message ? ': ' + ok.message : ''}`);
    }
    // bỏ ảnh trùng/hỏng làm lệch số thứ tự -> đặt lại tên file liền số
    if (!process.env.NO_HITBOX_IMAGES) out.forEach((o, i) => {
      const nf = fileOf(i, out.length);
      if (nf !== o.file) { fs.renameSync(path.join(COLLAB_HB_DIR, o.file), path.join(COLLAB_HB_DIR, nf)); o.file = nf; }
    });
    // không có hitbox/đạn (hoặc vẽ không được) -> ảnh tư thế ở clip dài nhất, thử vài vị trí tới khi có sprite
    if (!out.length) {
      const main = states.map(st => ({ st, clipFile: path.join(CLIPS, st.clip), n: parseClip(path.join(CLIPS, st.clip)).frames || 1 })).sort((x, y) => y.n - x.n)[0];
      const file = fileOf(0, 1);
      for (const r of main ? [0.4, 0.5, 0.3, 0.6, 0.2, 0.7, 0.1] : []) {
        const fr = Math.round((main.n - 1) * r);
        const ok = process.env.NO_HITBOX_IMAGES ? fs.existsSync(path.join(COLLAB_HB_DIR, file)) : await HBC.renderFrame(prefab, main.clipFile, fr, path.join(COLLAB_HB_DIR, file), { allLayers: true }).catch(e => e);
        if (ok === true) { out.push({ file, label: `${fr + 1} (tư thế)`, pose: true }); break; }
      }
      if (!out.length) console.warn(`  ! ${f}: không có ảnh nào`);
    }
    (result[slug] = result[slug] || {})[kind] = out.length
      ? { hitbox_urls: out.map(o => `${COLLAB_HB_URL}/${o.file}`), hitbox_caption: 'Frame ' + out.map(o => o.label).join(', '), hitbox_pose: out.some(o => o.pose) }
      : { hitbox_urls: [], hitbox_caption: null, hitbox_pose: false };
    console.log(`${f.padEnd(28)} ${out.length} ảnh  ${result[slug][kind].hitbox_caption || ''}`);
  }
  fs.writeFileSync(outJson, JSON.stringify(result, null, 2) + '\n');
}
if (process.env.COLLAB_HITBOX_OUT) {
  renderCollabHitboxes(process.env.COLLAB_HITBOX_OUT).catch((e) => { console.error('Lỗi:', e); process.exit(1); });
  return; // chỉ vẽ collab, không chạy phần nhân vật
}

// ===== Chỉ số nhân vật (STATS_OUT=<file.json>): HP, di chuyển, nhảy/dash/backdash, ngũ giác màn chọn nhân vật =====
// Chỉ đọc file game rồi ghi file chỉ số, không chạy phần frame data (game_framedata.json chỉ được đọc để lấy reversal).
if (process.env.STATS_OUT) {
  writeCharacterStats(process.env.STATS_OUT);
  return;
}
function writeCharacterStats(outFile) {
  const sceneDir = exportsDirs.map(d => path.join(d, 'Game', 'Scenes', 'UI', 'CharacterSelect.unity')).find(f => fs.existsSync(f));
  if (!sceneDir) { console.error('Không thấy CharacterSelect.unity'); process.exit(1); }
  // CSSButtonData trên ô chọn nhân vật: FullName, Info (sao độ khó), Offense/Defense/Range/Speed/Damage thang 0-6
  // (Stats.cs kẹp 0..6, StatsRadarChart.cs vẽ bán kính 50 * giá trị / 6)
  const radarByName = {};
  for (const d of docs(fs.readFileSync(sceneDir, 'utf8'))) {
    const b = d.body; const full = (b.match(/\n  <FullName>k__BackingField: (.*)/) || [])[1];
    if (!full || !/<Offense>k__BackingField/.test(b)) continue;
    const f = k => num(b, `<${k}>k__BackingField`, 0);
    radarByName[full.trim().toUpperCase()] = {
      difficulty: ((b.match(/\n  <Info>k__BackingField: (.*)/) || [])[1] || '').split('★').length - 1,
      radar: { speed: f('Speed'), damage: f('Damage'), defense: f('Defense'), range: f('Range'), offense: f('Offense') },
    };
  }
  // Reversal: chiêu riêng có Full/Strike invuln từ frame 1 (cùng quy tắc cột Kháng đòn), lấy từ game_framedata.json.
  // Đòn chung (Superchat Reversal 6M+H, Burst) nhân vật nào cũng có -> không ghi.
  const fd = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')).characters || {} : {};
  const reversalOf = ch => {
    const moves = (fd[ch] && fd[ch].moves) || [];
    const isRev = m => /(^|, )1~\d+ (Full|Strike)/.test(m.INVULNERABILITY || '') && !/^Burst/.test(m.CHAR_MOVE);
    const label = m => `${(m.CHAR_MOVE.match(/\(([^)]+)\)\s*$/) || [])[1] || m.CHAR_MOVE} (${m.START_UP}F)`;
    return moves.filter(m => isRev(m) && m.move_type !== 'universal').map(label).join(', ') || null;
  };
  const invText = inv => {
    const parts = [];
    for (const k of ['Full', 'Strike', 'Head', 'Projectile']) for (const [x, y] of ranges(inv[k] || [])) parts.push(`${x + 1}~${y + 1} ${k}`);
    for (const [x, y] of ranges(inv.Grab || [])) if (!ranges(inv.Full || []).some(([p, q]) => p <= x && y <= q)) parts.push(`${x + 1}~${y + 1} Grab`);
    return parts.join(', ') || null;
  };
  const out = {};
  for (const [ch, wikiId] of Object.entries(CHARS)) {
    const prefabFile = `${A33}/Resources/character_prefabs/CH_${ch}.prefab`;
    const pf = parsePrefab(prefabFile);
    const states = Object.fromEntries(parseController(`${CTRL}/AC_${ch}.controller`).map(s => [s.name, s]));
    // số frame của state = frame clip / tốc độ state (JumpSquat chạy tốc độ 2: clip 4 frame = 2 frame trong trận)
    const stateFrames = name => { const s = states[name]; if (!s || !s.clip) return null; return Math.ceil(parseClip(`${CLIPS}/${s.clip}`).frames / (s.speed || 1)); };
    // HP: Health.maxHealth trong prefab nhân vật
    const prefabTxt = fs.readFileSync(prefabFile, 'utf8');
    const health = prefabTxt.split(/\n--- !u!/).find(x => /guid: 165aabbfc0d5a5c615724937a766e992/.test(x));
    // di chuyển: <Tên>Data.asset (CharacterGameData)
    const gd = fs.readFileSync(`${A33}/MonoBehaviour/${ch}Data.asset`, 'utf8');
    const g = k => num(gd, `<${k}>k__BackingField`);
    // backdash: tổng frame + invuln theo hurtbox (Hurtbox.cs), như cột Kháng đòn
    const bd = states.BackDash; const bdClip = bd && bd.clip ? parseClip(`${CLIPS}/${bd.clip}`) : null;
    const bdInv = bdClip ? invulFrames(bdClip, pf.hurtboxes, bdClip.frames) : {};
    // dash (ForwardDashState.cs): hủy sang đòn đánh ngay, thả nút tiến thì dừng sau breakAnimationFrame + clip DashBreak
    const ctrlTxt = fs.readFileSync(`${CTRL}/AC_${ch}.controller`, 'utf8');
    const breakAt = num(ctrlTxt, 'breakAnimationFrame');
    // khớp theo từ đầu tên ("NINOMAE INA'NIS" -> Ina)
    const radarKey = Object.keys(radarByName).find(n => n.split(/\s+/).some(w => w.startsWith(ch.toUpperCase())));
    out[wikiId] = {
      name: ch,
      hp: health ? num(health, 'maxHealth') : null,
      walk_speed: g('WalkSpeed'), back_walk_speed: g('BackWalkSpeed'), run_speed: g('RunSpeed'),
      jump_startup: stateFrames('JumpSquat'),
      dash: { frames: stateFrames('Dash'), min_frames: states.DashBreak ? breakAt : null, break_frames: stateFrames('DashBreak') },
      backdash: { frames: bdClip ? Math.ceil(bdClip.frames / (bd.speed || 1)) : null, invulnerability: invText(bdInv) },
      reversal: reversalOf(ch),
      ...(radarKey ? radarByName[radarKey] : {}),
    };
    console.log(ch.padEnd(8), JSON.stringify(out[wikiId]));
  }
  const json = { source: `Idol Showdown ${GAME_VERSION} (CH_*.prefab Health, *Data.asset, AnimatorController, CharacterSelect.unity)`,
    version: GAME_VERSION, generatedAt: new Date().toISOString().slice(0, 10), characters: out };
  fs.writeFileSync(outFile, JSON.stringify(json, null, 2) + '\n');
  console.log('Đã ghi', outFile);
}

const result = {};
for (const [ch, wikiId] of Object.entries(CHARS)) {
  const states = parseController(`${CTRL}/AC_${ch}.controller`);
  const charPrefab = parsePrefab(`${A33}/Resources/character_prefabs/CH_${ch}.prefab`);
  const defaults = charPrefab.hitboxes;
  const charPrefabFile = `${A33}/Resources/character_prefabs/CH_${ch}.prefab`;
  const moveset = parseMoveset(`${A33}/MonoBehaviour/${ch}Moveset.asset`);
  // Self-Gatling: gộp moveLists theo thứ tự trong prefab (MoveList.AppendMoveList: bộ sau ghi đè theo animationName)
  const selfCancel = {};
  for (const g of charPrefab.moveLists) if (MOVESET_BY_GUID[g]) for (const [anim, m] of Object.entries(parseMoveset(MOVESET_BY_GUID[g]))) selfCancel[anim] = m;
  // state con -> state cha (theo liên kết trong behaviour), bỏ các liên kết chung như knockdown/dash
  const stateNames = new Set(states.map(s => s.name));
  const parentOf = {};
  for (const s of states) for (const l of s.links) {
    if (l.to === s.name || !stateNames.has(l.to) || /fasterKnockdown|breakAnimation/.test(l.field)) continue;
    (parentOf[l.to] = parentOf[l.to] || []).push(s.name);
  }
  const strip = n => n.replace(/ \d+$/, '').replace(new RegExp('^' + ch + '_', 'i'), '');
  // tìm chiêu gốc có trong moveset/NORMAL bằng cách đi ngược liên kết (BFS)
  const ancestorOf = (name) => {
    const seen = new Set([name]); let q = [name];
    while (q.length) {
      const next = [];
      for (const n of q) for (const p of parentOf[n] || []) {
        if (seen.has(p)) continue; seen.add(p);
        const pb = strip(p);
        if (NORMAL[pb] || (moveset[pb] && notationOf(moveset[pb]))) return pb;
        next.push(p);
      }
      q = next;
    }
    return null;
  };
  // nhãn biến thể từ tên state con: bỏ tên chiêu gốc, ký hiệu nút/motion -> "Rekka 2", "Follow-up", "Sukonbu"...
  const variantLabel = (child, anc) => {
    let s = child.startsWith(anc) ? child.slice(anc.length) : child;
    s = s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
    s = s.replace(/\b(?:DD|QCF|QCB|QCH|DF|DB)(?:EX)?\b|\b[1-9]?[LMHSG]\b/g, ' ').replace(/follow ?-?up/ig, 'Follow-up');
    s = s.replace(/\s+/g, ' ').trim();
    return s ? cap(s) : 'Follow-up';
  };
  // Ghép nhiều clip nối tiếp (chiêu tụ lực): phân tích từng đoạn rồi dời frame theo vị trí đoạn.
  // segs: [{ clip, frames, noSpawn }] -> { clip: { frames }, a, parts: [{ clipFile, off, n }] }
  const chainAnalyse = (segs) => {
    const a = { hits: [], spawn: null, spawned: [], invul: { Full: [], Strike: [], Head: [], Projectile: [], Grab: [], Counter: [] } };
    const parts = [];
    let off = 0;
    for (const sg of segs) {
      const c = parseClip(path.join(CLIPS, sg.clip));
      const n = sg.frames ?? c.frames;
      if (n <= 0) continue;
      const x = analyse(c, defaults, n, { spawnerDefaults: charPrefab.spawnerItems, hurtboxes: charPrefab.hurtboxes });
      a.hits.push(...x.hits.map(h => ({ ...h, start: h.start + off, end: h.end + off })));
      if (!sg.noSpawn) {
        if (x.spawn !== null && a.spawn === null) a.spawn = x.spawn + off;
        a.spawned.push(...x.spawned.map(s => ({ ...s, frame: s.frame + off })));
      }
      for (const k of Object.keys(a.invul)) a.invul[k].push(...x.invul[k].map(f => f + off));
      parts.push({ clipFile: path.join(CLIPS, sg.clip), off, n });
      off += n;
    }
    return { clip: { frames: off }, a, parts };
  };
  // chiêu tụ lực -> mỗi cấp 1 state ảo (chain = các đoạn clip, chargeLabel = nhãn biến thể)
  const stateByName = Object.fromEntries(states.map(s => [s.name, s]));
  if (process.env.DEBUG_LINKS) for (const s of states) if (new RegExp(process.env.DEBUG_LINKS).test(ch + "/" + s.name)) console.error("LINK", ch, s.name, s.clip, JSON.stringify(s.links.filter(l => /state|transition|name/i.test(l.field) && !/^(autoExit|transitionToAction|preview)/.test(l.field))));
  const chargeDst = new Set(); // state thả của chiêu giữ nút (đã gộp vào state ảo, không tách dòng riêng)
  const moveStates = states.flatMap(st => {
    const cfg = CHARGE_MOVES[ch] && CHARGE_MOVES[ch][st.name];
    if (!cfg) {
      const out = [];
      // state chỉ chuyển tiếp (không clip) -> dùng clip của state đích
      // chỉ khi state đích bị bỏ qua (SKIP_STATE) và chiêu có tên trong command list (không phải key "..._Name" chưa dịch)
      if (!st.clip && st.redirect && stateByName[st.redirect]?.clip && SKIP_STATE.test(st.redirect) && moveset[st.name] && !/_Name$/.test(moveset[st.name].displayName)) {
        chargeDst.add(st.redirect);
        return [{ ...st, clip: stateByName[st.redirect].clip, hasAction: true }];
      }
      // cộng dồn rồi chuyển state -> 1 dòng gồm đoạn chờ + state đích
      if (st.stackTo && stateByName[st.stackTo.dst]?.clip) {
        chargeDst.add(st.stackTo.dst);
        out.push({ ...st, chain: [{ clip: st.clip, frames: st.stackTo.frames }, { clip: stateByName[st.stackTo.dst].clip }] });
      } else out.push(st);
      // giữ nút -> thêm dòng 22[L]: đoạn giữ + state đích
      if (st.clip && !(HOLD_SKIP[ch] || []).includes(st.name)) for (const h of st.holdCancel) {
        const d = stateByName[h.to];
        if (!d || !d.clip) continue;
        out.push({ ...st, hasAction: true, chargeBracket: true, keepHitless: true, chain: [{ clip: st.clip, frames: h.frames }, { clip: d.clip }], confirmOf: h.to });
      }
      return out;
    }
    const hold = cfg.hold ? stateByName[cfg.hold] : null;
    const H = hold || st;
    return H.chargeTo.map(({ lo, dst }, i) => {
      const d = stateByName[dst];
      if (!d || !d.clip) return null;
      chargeDst.add(dst);
      const held = Math.max(H.minCharge, lo) + 1;
      const holdSeg = hold ? (i ? [{ clip: hold.clip, frames: held, noSpawn: true }] : []) : [];
      const startSeg = hold ? { clip: st.clip } : { clip: st.clip, frames: held };
      return {
        ...st, hasAction: true, chargeHeld: hold ? (i ? held : 0) : held,
        chargeLabel: cfg.label === 'lv' ? (i ? `Lv${i + 1}` : null) : null, chargeBracket: cfg.label === 'bracket' && i > 0,
        chain: [startSeg, ...holdSeg, { clip: d.clip }],
      };
    }).filter(Boolean);
  });
  const moves = [];
  const dbgSt = process.env.DEBUG_STATES && new RegExp(process.env.DEBUG_STATES, 'i').test(ch);
  for (const st of moveStates) {
    if (dbgSt) console.error('STATE', ch, JSON.stringify(st.name), 'clip=' + (st.clip || '-'), 'action=' + !!st.hasAction, SKIP_STATE.test(st.name) ? 'SKIP' : '');
    if (!st.chain && chargeDst.has(st.name)) continue;
    if (!st.clip || !st.hasAction || (!st.chain && SKIP_STATE.test(st.name))) continue;
    const stance = (st.name.match(/_(offense|defense)$/i) || [])[1];
    // "Air_Swirl 0" là bản sao của "Air_Swirl" trong Animator -> coi như "Air_Swirl"; "Fubuki_X" -> "X"
    const base = (stance ? st.name.slice(0, -stance.length - 1) : st.name).replace(/ \d+$/, '').replace(new RegExp('^' + ch + '_', 'i'), '');
    let ms = moveset[base] || moveset[base + 'E'] || moveset[base + 'C'];
    let notation = NORMAL[base] || (ms && notationOf(ms));
    let variant = null, alias = null;
    let baseNot = notation; // input gốc không kèm biến thể/stance (vd "236L")
    if (!notation) {
      // biến thể / follow-up: tìm tên state gốc dài nhất là tiền tố (vd QCF_L_rekka_2 -> 236L)
      const keys = [...Object.keys(NORMAL), ...Object.keys(moveset)].sort((x, y) => y.length - x.length);
      let k = keys.find(k => base.toLowerCase().startsWith(k.toLowerCase()) && base.length > k.length);
      variant = (k ? base.slice(k.length) : base).replace(/^[_\s!]+/, '').replace(/_/g, ' ').trim();
      if (!k) {
        alias = variant; // tên cũ kiểu 'Oruyanke L' đã từng được nhập vào DB
        // tên state không theo chiêu gốc (vd Fubuki "Oruyanke_L", Coco "DD_Followup") -> đi ngược liên kết Animator
        const anc = ancestorOf(st.name);
        if (anc) {
          k = anc; variant = variantLabel(base, anc);
          const nm = moveset[anc] && L(moveset[anc].displayName);
          // state chính của chiêu (tên trùng tên chiêu, vd "Oruyanke" của "Oruyanke (Slow)") -> không coi là biến thể
          if (nm && nm.toLowerCase().includes(variant.toLowerCase())) variant = '';
          // đoạn cinematic của Ultimate (vd coco_ult_1) không phải đòn riêng
          if (/^(ult\b|confirm)/i.test(variant)) continue;
        }
      }
      if (!k && /ult|callin|jumpwhiff/i.test(base)) continue;
      if (k) { ms = moveset[k] || null; notation = NORMAL[k] || notationOf(moveset[k]); }
      else notation = '';
      baseNot = notation;
      notation = ((notation ? notation + ' ' : '') + (k ? (variant ? `(${variant})` : '') : variant)).trim();
      if (process.env.DEBUG_SKIP) console.error('VARIANT', ch, st.name, '->', notation);
    }
    const stanceLabel = stance ? stance[0].toUpperCase() + stance.slice(1).toLowerCase() : null;
    if (stance) notation += ' (' + stanceLabel + ')';
    // cấp tụ lực (Lv2, Lv3) = biến thể của chiêu
    if (st.chargeLabel) { notation += ` (${st.chargeLabel})`; variant = st.chargeLabel; }
    // giữ nút: 214L -> 214[L] (nút cuối trong ngoặc vuông)
    if (st.chargeBracket) { notation = notation.replace(/([LMHS])(?=$| )/, '[$1]'); variant = 'Charged'; }
    let clip, a, clipParts;
    if (st.chain) ({ clip, a, parts: clipParts } = chainAnalyse(st.chain));
    else {
      clip = parseClip(path.join(CLIPS, st.clip));
      a = analyse(clip, defaults, clip.frames, { spawnerDefaults: charPrefab.spawnerItems, hurtboxes: charPrefab.hurtboxes,
        hitstop: /^(j\.)?\d?[LMH]$/.test(baseNot || '') ? { L: 8, M: 12, H: 15 }[baseNot.slice(-1)] : 12 });
      clipParts = [{ clipFile: path.join(CLIPS, st.clip), off: 0, n: clip.frames }];
    }
    if (dbgSt) console.error('  ->', notation, 'hits=' + a.hits.length, 'spawn=' + a.spawn);
    // chiêu không có hitbox (di chuyển, buff, đổi stance...) vẫn giữ nếu là chiêu nhập trực tiếp trong command list
    const hitless = !a.hits.length && a.spawn === null && !(st.name === 'Grab' || st.name === 'Throw');
    if (hitless && !(st.keepHitless || (KEEP_STATES[ch] || []).includes(st.name) || (ms && !variant && notation && !/shortcut/i.test(st.name)))) continue;
    // hit của đạn: start/end tính theo frame của đòn (frame sinh đạn + frame hitbox của đạn); vật sinh ra khi nổ không có mốc thời gian
    const proj = [];
    // prefab mang tên nhân vật khác (vd Spawner của Ina còn sót "Pekora mortar") -> dữ liệu rác, bỏ qua
    const foreign = new RegExp('(^|[^a-z])(' + Object.keys(CHARS).filter(c => c !== ch).join('|') + ')', 'i');
    const shotSpawns = []; // lần sinh đạn có gây hit -> vẽ ảnh đạn
    for (const s of a.spawned) for (const h of projectileHits(s.guid)) {
      if (foreign.test(h.src)) continue;
      proj.push({ ...h, start: h.start == null ? null : s.frame + h.start, end: h.end == null ? null : s.frame + h.end });
      if (!shotSpawns.includes(s)) shotSpawns.push(s);
    }
    // DEBUG_MOVE=<regex trên "Nhân vật/state"> -> in chi tiết hit để kiểm tra
    if (process.env.DEBUG_MOVE && new RegExp(process.env.DEBUG_MOVE, 'i').test(`${ch}/${st.name}`)) {
      console.error(`${ch}/${st.name}`, JSON.stringify({ frames: clip.frames, hits: a.hits, spawned: a.spawned, proj }, null, 1));
    }
    const air = /^j\./.test(notation);
    const first = a.hits[0], last = a.hits[a.hits.length - 1];
    const projTimed = proj.filter(h => h.start != null).sort((x, y) => x.start - y.start);
    const firstAny = [first, projTimed[0]].filter(Boolean).sort((x, y) => x.start - y.start)[0];
    const lastAny = proj.length ? proj[proj.length - 1] : last;
    let startup = firstAny ? firstAny.start + 1 : (a.spawn !== null ? a.spawn + 1 : null);
    // super freeze: animation vẫn chạy nhưng đối thủ bị đóng băng -> startup tính sau freeze
    const freeze = st.freeze > 0 && startup > st.freeze ? st.freeze : 0;
    if (freeze) startup -= freeze;
    // invuln: frame tính như startup (trừ super freeze), ghi kiểu Mizuumi "1~8 Full", "5~14 Head", "6~36 Grab".
    // Đòn vật (Grab/Throw) đang túm đối thủ nên không xét.
    const inv = {};
    if (!/^(Grab|Throw)$/.test(st.name)) for (const [k, fr] of Object.entries(a.invul)) inv[k] = ranges([...new Set(fr.map(x => Math.max(0, x - freeze)))]);
    const invParts = [];
    for (const k of ['Full', 'Strike', 'Head', 'Projectile', 'Counter']) for (const [x, y] of inv[k] || []) invParts.push(`${x + 1}~${y + 1} ${k}`);
    // Grab: chỉ ghi khi dài hơn khoảng Full (Full đã gồm cả không bị vật trong khoảng đó)
    // đòn trên không vốn không bị vật mặt đất bắt -> không ghi Grab
    if (!air) for (const [x, y] of inv.Grab || []) if (!(inv.Full || []).some(([p, q]) => p <= x && y <= q)) invParts.push(`${x + 1}~${y + 1} Grab`);
    // số frame có hitbox (hit chồng nhau như Botan 236H chỉ đếm 1 lần)
    const activeSet = new Set(a.hits.flatMap(h => Array.from({ length: h.end - h.start + 1 }, (_, k) => h.start + k)));
    const active = activeSet.size ? activeSet.size : null;
    const endF = last ? last.end : (a.spawn ?? null);
    // chiêu không đánh (lướt, đổi stance...): ghi tổng số frame như Mizuumi (Coco j.S: 37)
    // (state nối tiếp sang state khác khi hết clip, vd Coco 22S vào thế bò khi giữ nút -> tổng frame không xác định)
    const continues = st.links.some(l => l.field === 'transitionOnMoveCompletionName' && l.to && l.to !== '0');
    let recovery = endF !== null ? clip.frames - endF - 1 : (hitless && !continues ? clip.frames : null);
    if (air && st.autoCancelOnLand) recovery = st.landingLag;
    const stun = h => { const lv = LV[h.level]; return lv ? { hs: lv[0], bs: lv[1] } : { hs: h.hs, bs: h.bs }; };
    let onBlock = null, onHit = null;
    const ult = !!(st.isUltimate || (ms && ms.moveType === 4));
    // adv dạng số chỉ tính được khi hit cuối là hitbox trên người nhân vật (đạn phụ thuộc khoảng cách bay)
    if (!proj.length && last && !air && !/Throw|Grab/.test(notation) && (LV[last.level] || (last.level === 0 && last.manualStun)) && GUARD[last.guard] !== 'Throw') {
      const s = stun(last); const tail = (last.end - last.start + 1) + recovery;
      onBlock = s.bs != null ? s.bs - tail : null; onHit = s.hs != null ? s.hs - tail : null;
      if (ult) onHit = null;
      if (typeof onHit === 'number') onHit = (onHit > 0 ? '+' : '') + onHit;
    }
    // đòn chỉ trúng đối thủ đang nằm (OTG): không bị đỡ, adv không có ý nghĩa
    const otgOnly = !!(first && first.otgOnly);
    if (otgOnly) { onBlock = null; onHit = 'OTG'; }
    // knockdown / bounce / launch thay cho số
    if (!/Throw|Grab/.test(notation)) onHit = hitLabel(lastAny) || onHit;
    const dmg = [...a.hits, ...proj].flatMap(h => Array(h.count || 1).fill(h.damage)).filter(x => x != null && x > 0);
    // damage của state nối khi trúng (transitionOnHitConfirm), cả hitbox lẫn đạn sinh ra trong clip đó:
    // - giữ nút chuyển sang đòn vật (Coco 236[L] -> QCB_G_grab)
    // - Super: đoạn cinematic sau khi trúng (Fubuki Ultimate -> fubuki_ultimate_confirm), tiếp theo
    //   transitionOnMoveCompletion (Botan -> Botan_ult_cutscene, Suisei followUp -> nổ). Chỉ đi vào state cinematic
    //   (confirm/cutscene/coco_ult_1/*ultimate_followUp*, các state này không thành dòng riêng — mizuumi_names đặt null)
    const cineState = n => SKIP_STATE.test(n) || /_ult_\d+$|ultimate_follow/i.test(n);
    const seen = new Set([st.name]);
    // Chiêu thường cũng vậy: hitbox "bắt" rồi chuyển sang state *_confirm gây damage (Koyori g.236M/H, c.214H)
    for (let cur = st.confirmOf ? stateByName[st.confirmOf] : st, i = 0; cur && i < 4; i++) {
      // đòn vật 0 damage trên không (Botan j.G: túm -> Air_Throw -> chạm đất AirGrab_Land đập 90) đi theo cả state ném
      // (vật mặt đất như Coco 22L đã gộp state ném bằng "+" trong mizuumi_names)
      const grab0 = i === 0 && a.hits.length && a.hits.every(h => !(h.damage > 0)) && GUARD[a.hits[0].guard] === 'Throw';
      const nx = cur.links.find(l => (l.field === 'transitionOnHitConfirmName' || (i > 0 && /^(transitionOnMoveCompletionName|landTransition)$/.test(l.field)))
        && stateByName[l.to] && stateByName[l.to].clip && !seen.has(l.to)
        && (st.confirmOf || cineState(l.to) || (grab0 && stateByName[l.to].links.some(x => x.field === 'landTransition'))));
      cur = nx && stateByName[nx.to];
      if (!cur) break;
      seen.add(cur.name);
      const cc = parseClip(path.join(CLIPS, cur.clip));
      const ca = analyse(cc, defaults, cc.frames, { spawnerDefaults: charPrefab.spawnerItems });
      const cd = ca.hits.map(h => ({ t: h.start, d: Array(h.count || 1).fill(h.damage) }));
      for (const s of ca.spawned) for (const h of projectileHits(s.guid)) if (!foreign.test(h.src)) cd.push({ t: s.frame + (h.start ?? 0), d: Array(h.count || 1).fill(h.damage) });
      if (process.env.DEBUG_CHAIN) console.error('CHAIN', ch, st.name, '->', cur.name, JSON.stringify(ca.hits.map(h => [h.start, h.end, h.damage, h.count, h.maxHits, h.refresh])));
      dmg.push(...cd.sort((x, y) => x.t - y.t).flatMap(x => x.d).filter(x => x > 0));
      // kết quả khi trúng theo hit cuối của đoạn cinematic (SKD, HKD, Launch...) như khi gộp follow-up bằng "+"
      const lastCine = ca.hits.filter(h => h.damage > 0).pop();
      const lb = lastCine && !/Throw|Grab/.test(notation) && hitLabel(lastCine);
      if (lb) onHit = lb;
    }
    // Thuộc tính = thuật ngữ đã có trong Glossary (Projectile, Armor, Unblockable, OTG, Command Grab...),
    // không giải thích lại; số frame/damage/animation đã nằm ở các cột, mục (EX, Super) đã có tiêu đề mục.
    const props = [];
    if (a.spawn !== null) props.push('Projectile');
    // 99 = không giới hạn; không dùng dấu phẩy (thuộc tính được tách theo dấu phẩy)
    const hitCount = n => (n >= 99 ? '' : ` (${n} hit)`);
    if (st.armor > 0) props.push(`Armor${hitCount(st.armor)}`);
    if (st.projArmor > 0) props.push(`Armor chống Projectile${hitCount(st.projArmor)}`);
    const guardHit = first || proj[0];
    if (guardHit && guardHit.guard === 5) props.push('Air Unblockable');
    if (guardHit && guardHit.guard === 3) props.push('Unblockable');
    if (otgOnly) props.push('OTG');
    const INV_TERM = { Full: 'Invulnerability', Strike: 'Strike Invulnerability', Head: 'Head Invulnerability', Projectile: 'Projectile Invulnerability', Grab: 'Grab Invulnerability', Counter: 'Counter (Guard Point)' };
    for (const k of Object.keys(INV_TERM)) if (invParts.some(p => p.endsWith(' ' + k))) props.push(INV_TERM[k]);
    // QueuedMove.CanCancelIntoItself: đòn trên không không tự cancel được dù selfCancelLimit > 1
    const sc = selfCancel[base];
    // SEKoyoriStance = stance Gadget: Animator chuyển sang state *_offense khi có effect này (g.2L Self-Gatling 3)
    const scLimit = sc ? (sc.selfCancelEffect === SE_KOYORI_STANCE && /offense/i.test(stance || '') ? sc.selfCancelOverride : sc.selfCancel) : 1;
    if (!variant && !/^j\./.test(notation) && !(ms && ms.air) && scLimit > 1) props.push(`Self-Gatling: ${scLimit}`);
    if (variant && !/^[1-9][LMHS]$/.test(variant)) props.unshift('Biến thể / follow-up');
    // vài tên trong game có dấu nháy bao ngoài ('Essence of Insertion: Tail-Slam') -> bỏ
    // ảnh hitbox: frame của hitbox trên người nhân vật (chọn như Mizuumi) + ảnh đạn (nhân vật ở frame ném,
    // đạn ở điểm sinh), mỗi frame sinh đạn 1 ảnh; tổng tối đa MAX_IMAGES ảnh, luôn có ít nhất 1 ảnh đạn nếu có đạn
    // frame của đòn (frame) -> clip của đoạn chứa nó + frame trong clip đó (local), cho chiêu ghép nhiều clip
    const clipFile = clipParts[0].clipFile;
    const partOf = (f) => clipParts.find((p) => f >= p.off && f < p.off + p.n) || clipParts[clipParts.length - 1];
    const hbImages = clipParts.flatMap((p) => {
      const hs = a.hits.filter((h) => h.start >= p.off && h.start < p.off + p.n).map((h) => ({ ...h, start: h.start - p.off, end: Math.min(h.end, p.off + p.n - 1) - p.off }));
      return (hs.length ? HB.pickFrames(charPrefabFile, p.clipFile, hs) : []).map((f) => ({ frame: f + p.off, clip: p.clipFile, local: f }));
    }).slice(0, MAX_IMAGES);
    const spawnFrames = [...new Set(shotSpawns.map((x) => x.frame))].sort((x, y) => x - y);
    const shotsAt = (sf) => shotSpawns.filter((x) => x.frame === sf).map((x) => ({ ...projectileShot(x.guid), spawnerPath: x.path })).filter((x) => x.prefab);
    // đạn bay tới 1 chỗ rồi đứng yên (Mine.cs chậm dần, spline tới nút cuối; tối đa REST_MAX frame) -> vẽ ở chỗ dừng
    const rests = (x) => { const r = HB.restFrame(x.prefab); return r != null && r <= REST_MAX; };
    // nhiều đạn đứng yên sinh ở các frame khác nhau (4 mũi tên xếp hàng của Pekora 22S) -> gộp thành 1 ảnh,
    // nhân vật ở frame sinh đạn cuối, mỗi đạn đặt theo Spawner ở frame sinh của nó
    const allShots = spawnFrames.map((sf) => ({ sf, p: partOf(sf), shots: shotsAt(sf) }));
    if (spawnFrames.length > 1 && allShots.every((g) => g.shots.length && g.shots.every((x) => rests(x) && !x.chain) && g.p === allShots[0].p)) {
      const last = allShots[allShots.length - 1];
      hbImages.push({ frame: last.sf, frames: [...spawnFrames], clip: last.p.clipFile, local: last.sf - last.p.off, rest: true,
        shots: allShots.flatMap((g) => g.shots.map((x) => ({ ...x, rest: true, spawnLocal: g.sf - g.p.off }))), shotLabel: ' (Projectile, vị trí dừng)' });
      spawnFrames.length = 0;
    }
    const extra = SHOT_EXTRA[ch]?.[notation] || {};
    if (extra.flying && spawnFrames.length) {
      const last = allShots[allShots.length - 1], T = Math.min(last.sf - last.p.off + extra.flying, last.p.n - 1);
      hbImages.push({ frame: last.sf, frames: [...spawnFrames], clip: last.p.clipFile, local: T, rest: true, shotLabel: ' (Projectile, đang bay)',
        shots: allShots.filter((g) => g.p === last.p).flatMap((g) => g.shots.map((x) => ({ ...x, chain: undefined, spawnLocal: g.sf - g.p.off, after: T - (g.sf - g.p.off) }))) });
    }
    for (const sf of spawnFrames.slice(0, Math.max(1, MAX_IMAGES - hbImages.length))) {
      const shots = shotsAt(sf).map((x) => (rests(x) ? { ...x, rest: true } : x));
      const p = partOf(sf);
      if (extra.flying || extra.placed) {
        if (extra.placed) hbImages.push({ frame: sf, clip: p.clipFile, local: sf - p.off, rest: true, shotLabel: ' (Projectile, đặt xuống)',
          shots: shots.map((x) => ({ ...x, clip: path.join(CLIPS, extra.placed), frame: 0, after: 0, chain: undefined })) });
        hbImages.push({ frame: sf, clip: p.clipFile, local: sf - p.off, shots, shotLabel: ' (Projectile, khi nổ)' });
        continue;
      }
      // đạn đổi hitbox khi trúng / sau 1 lúc (lựu đạn Botan nổ, mìn Sora kích nổ): thêm ảnh đạn lúc đang bay
      // (hitbox của chính nó, không vẽ vật sinh ra) trước ảnh vụ nổ; renderer bỏ ảnh nếu đạn không có hitbox
      const ownBox = (x) => Object.values(HB.tree(x.prefab).nodes).some((n) => n.kind === 'hit'); // đạn tự có hitbox
      const phased = shots.filter((x) => x.chain && ownBox(x));
      // ảnh "đang bay" vẽ ở chỗ sinh; ảnh vụ nổ / đạn đứng yên vẽ ở chỗ dừng (giữ đúng vị trí, không dời sang phải)
      if (phased.length) hbImages.push({ frame: sf, clip: p.clipFile, local: sf - p.off, shots: phased.map((x) => ({ ...x, chain: undefined, ownOnly: true, rest: false })), shotLabel: ' (Projectile, đang bay)', phaseA: true });
      const rest = shots.some((x) => x.rest);
      if (shots.length) hbImages.push({ frame: sf, clip: p.clipFile, local: sf - p.off, shots, ...(rest ? { rest, shotLabel: ' (Projectile, vị trí dừng)' } : {}),
        ...(phased.length ? { shotLabel: rest ? ' (Projectile, khi nổ/trúng ở vị trí dừng)' : ' (Projectile, khi nổ/trúng)', phaseB: true } : {}) });
      if (process.env.DEBUG_SHOT && new RegExp(process.env.DEBUG_SHOT).test(`${ch}/${st.name}`)) console.log(ch, st.name, sf, JSON.stringify(shots, null, 1));
    }
    // chiêu không gây damage (lướt, nhảy, đổi stance, buff...): vẫn có 1 ảnh tư thế (hurtbox) ở giữa động tác —
    // đoạn chính là clip cuối của chuỗi (chiêu giữ nút: đoạn thả), lấy frame ~40% độ dài đoạn đó
    if (!hbImages.length && !a.hits.length && !shotSpawns.length) {
      const p = clipParts[clipParts.length - 1];
      const local = Math.min(p.n - 1, Math.max(0, Math.round((p.n - 1) * (POSE_AT[ch]?.[notation] ?? 0.4))));
      // frame dự phòng khi frame chọn không có sprite (Coco 22S: thân hình đổi sang object khác) -> thử các đoạn còn lại
      const alt = clipParts.flatMap((q) => [0.5, 0.6, 0.7, 0.8, 0.3, 0.2, 0].map((r) => ({ clip: q.clipFile, local: Math.round((q.n - 1) * r), frame: Math.round((q.n - 1) * r) + q.off })));
      hbImages.push({ frame: local + p.off, clip: p.clipFile, local, pose: true, alt });
    }
    const locKey = STATE_LOC[ch]?.[st.name];
    const name = locKey && LOC[`${ch}_${locKey}_Name`] ? LOC[`${ch}_${locKey}_Name`].replace(/<[^>]+>/g, '').trim()
      : ms && !/_Name$/.test(ms.displayName) ? ms.displayName.replace(/^['"](.*)['"]$/, '$1') : null;
    // mô tả như command list trong game: key "<Nhân vật>_<animation>_Description" trong general.dat trước
    // (trường description của Moveset hay trỏ nhầm key, vd Coco QCB_H mang mô tả của Command Grab)
    // Koyori: bỏ "[Gadget Stance]" ở đầu (tên chiêu đã có c./g.)
    const locDesc = ms && (LOC[`${ch}_${locKey || ms.anim}_Description`] || '').replace(/<[^>]+>/g, '').replace(/^\[[^\]]*\]\s*/, '').trim();
    const desc = locDesc || (ms && !/_Desc/.test(ms.description) ? ms.description : null);
    // Tên hiển thị: chiêu đặc biệt/EX/Ultimate = "Tên trong game (input)", biến thể/stance chèn sau tên:
    // "Asura's Fury (Close) – Rekka 2 (236L)", trên không giữ "j." trong input: "Aerial Blizzard – Lucky (j.214L)".
    // Đòn thường/command normal giữ ký hiệu (5L, 6H...); "input" giữ ký hiệu cũ để khớp dữ liệu đã có trong DB.
    let display = notation;
    if (UNIVERSAL[base]) display = UNIVERSAL[base];
    else if (name && ms.moveType >= 2 && baseNot) {
      const extra = [variant && cap(variant), stanceLabel].filter(Boolean).join(', ');
      display = `${name}${extra ? ' – ' + extra : ''} (${baseNot})`;
    }
    moves.push({ state: st.name, CHAR_MOVE: display, input: notation, ...(alias && alias !== notation ? { aliases: [alias] } : {}), name,
      // nhóm như command list trong game: Command Normals / Special Attacks / STAR Specials (moveType 3, bản EX
      // tốn meter) / Super STAR Attacks (moveType 4); đòn chung (Throw, Overhead, Burst, Superchat Reversal) = universal
      move_type: /^(Throw|Grab)$/.test(base) ? 'throw' : UNIVERSAL[base] ? 'universal' : ult ? 'super'
        : (ms && ms.moveType === 3 ? 'star_special' : ms && ms.moveType === 2 ? 'special' : (ms && ms.moveType === 1 ? 'command_normal' : 'normal')),
      DAMAGE: DAMAGE_FIX[ch]?.[notation] ?? fmtDamage(dmg), _dmg: dmg,
      START_UP: startup, ACTIVE: active, RECOVERY: recovery,
      ADV_ON_BLOCK: onBlock, ADV_ON_HIT: onHit,
      // trường null có chủ đích (đòn OTG không bị đỡ) -> trình nhập ghi null thay vì giữ số cũ
      // chiêu không đánh (lướt, đổi stance...): game không có startup/active/adv -> ghi null, không giữ số cũ
      // (số cũ có thể của dòng khác từng khớp tên, vd Coco 22S từng mang frame data state DD_S thừa)
      ...((otgOnly || (!a.hits.length && !shotSpawns.length)) ? { knownNull: [
        ...(otgOnly ? ['ADV_ON_BLOCK'] : []),
        ...(!a.hits.length && !shotSpawns.length ? Object.entries({ START_UP: startup, ACTIVE: active, RECOVERY: recovery, ADV_ON_BLOCK: onBlock, ADV_ON_HIT: onHit }).filter(([, v]) => v == null).map(([k]) => k) : []),
      ] } : {}),
      guard: guardHit ? (GUARD[guardHit.guard] || 'Mid') : null,
      INVULNERABILITY: invParts.join(', ') || 'None',
      properties: props.join(', ') || null,
      // game chỉ có mô tả tiếng Anh/Nhật -> bản dịch trong move_descriptions_vi.json (khóa = câu tiếng Anh);
      // description_en để trình nhập nhận ra mô tả tiếng Anh cũ trong DB và thay bằng bản tiếng Việt
      description: desc ? (DESC_VI[desc] || (missingVi.add(desc), desc)) : null,
      ...(desc ? { description_en: desc } : {}),
      ...(hbImages.length ? { _hb: { prefab: charPrefabFile, clip: clipFile, images: hbImages, freeze } } : {}) });
  }
  // trùng ký hiệu: giống hệt frame data -> bỏ bản sau; khác -> thêm tên state cho phân biệt
  const seen = {};
  for (const m of [...moves]) {
    const k = m.input.toLowerCase(), sig = [m.START_UP, m.ACTIVE, m.RECOVERY, m.DAMAGE].join('/');
    if (seen[k] === sig) { moves.splice(moves.indexOf(m), 1); continue; }
    if (seen[k]) { const sfx = ` (${m.state.replace(/_/g, ' ')})`; m.input += sfx; m.CHAR_MOVE += sfx; }
    seen[k] = seen[k] || sig;
  }
  const g = moves.find(m => m.state === 'Grab'), t = moves.find(m => m.state === 'Throw');
  // state Grab = đòn túm (startup), state Throw = hoạt ảnh ném (damage) -> gộp thành 1 dòng
  if (g && t) { g.CHAR_MOVE = UNIVERSAL.Throw; g.input = 'Throw'; g.DAMAGE = t.DAMAGE; g.guard = 'Throw'; g.move_type = 'throw'; g.properties = null; moves.splice(moves.indexOf(t), 1); }
  // tên trong command list của game theo input ("236L" -> "Acrobatic Array")
  // Game tra tên theo key "<Nhân vật>_<animation>_Name" trong general.dat trước, không có mới dùng displayName
  // của Moveset (vd Aki QCB_L: displayName chép nhầm "Good Boy", command list hiện "Bad boy").
  // Koyori có 2 bộ chiêu: *C = Chemistry (Mizuumi ghi "c.236L"), *E = Gadget ("g.236L").
  const gameNames = {};
  for (const [anim, ms] of Object.entries(moveset)) {
    const n = notationOf(ms);
    const nm = (LOC[`${ch}_${anim}_Name`] || ms.displayName || '').replace(/<[^>]+>/g, '').replace(/^['"](.*)['"]$/, '$1').trim();
    if (!n || !nm || /_Name$/.test(nm)) continue;
    const mode = ch === 'Koyori' && (anim.match(/^(?:QC[FB]_[LMH]|DD_S|JS)(C|E)$/) || [])[1];
    const key = mode ? n.replace(/^(j\.)?/, `$1${mode === 'C' ? 'c' : 'g'}.`) : n;
    if (!gameNames[key]) gameNames[key] = nm;
  }
  if (process.env.DUMP_GAME_NAMES) console.error(ch, JSON.stringify(gameNames));
  applyMizuumi(ch, moves, gameNames);
  // tên file ảnh hitbox theo input ("236L (Rekka 2)" -> "236l-rekka-2"), nhiều frame thì thêm _2, _3...
  const usedSlug = new Set();
  for (const m of moves) {
    if (!m._hb) continue;
    let slug = m.input.toLowerCase().replace(/\./g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'move';
    while (usedSlug.has(slug)) slug += '-b';
    usedSlug.add(slug);
    Object.assign(m._hb, { ch, slug });
    nameImages(m);
  }
  result[ch] = { wikiId, moves };
  // DEBUG_MISSING=1: chiêu có trong command list (Moveset) nhưng không ra dòng nào
  if (process.env.DEBUG_MISSING) for (const [k, m] of Object.entries(moveset)) {
    const n = notationOf(m); if (!n) continue;
    if (!moves.some(x => x.input === n || x.input.startsWith(n + ' ') || (x.aliases || []).includes(n))) console.error('MISSING', ch, k, n, JSON.stringify(m.displayName), 'type=' + m.moveType);
  }
}
// tên file + chú thích frame của các ảnh hitbox 1 đòn (m._hb.ch/slug/images)
function nameImages(m) {
  const { ch, slug, images } = m._hb;
  const dir = ch.toLowerCase();
  const n = images.length;
  // số frame tính như startup (frame 1 = frame đầu, trừ super freeze); ảnh đạn ghi frame ném đạn
  // ảnh có tư thế chuẩn bị (LEAD_IN) ghi "1→14" (frame tư thế chuẩn bị → frame trúng)
  const lead = LEAD_IN[ch] && LEAD_IN[ch][m.input];
  const fr = (f) => Math.max(1, f + 1 - m._hb.freeze);
  images.forEach((im, i) => {
    im.file = `${dir}/${slug}${n > 1 ? '_' + (i + 1) : ''}.png`;
    if (lead != null && i === 0 && !im.shots && lead < im.frame) im.leadIn = lead;
    im.label = (im.leadIn != null ? `${fr(im.leadIn)}→` : '') + (im.frames ? im.frames.map(fr).join(' + ') : fr(im.frame)) + (im.shots ? im.shotLabel || ' (Projectile)' : '');
  });
}
const ORDER = ['5L', '5M', '5H', '2L', '2M', '2H', '3H', 'j.L', 'j.M', 'j.H'];
const rank = m => {
  const i = ORDER.findIndex(o => m.input === o || m.input.startsWith(o + ' '));
  if (i >= 0) return i;
  // cùng thứ tự mục với bảng trên web (src/utils/moveSections.js)
  return 20 + ['normal', 'command_normal', 'special', 'star_special', 'super', 'throw', 'universal'].indexOf(m.move_type) * 10
    + ['Overhead', 'Guard Cancel', 'Burst'].indexOf(m.input) + 1;
};
for (const r of Object.values(result)) {
  // trong cùng nhóm: xếp theo input (236L, 236M...) để chiêu cùng motion đứng cạnh nhau
  // khóa sắp xếp = input trong tên hiển thị (đã theo Mizuumi), vd "Tōmatō Slice (214L)" -> "214L"
  // nút xếp theo L, M, H, S, G (thay vì abc)
  const key = m => ((m.CHAR_MOVE.match(/\(([^()]*)\)$/) || [])[1] || m.input).replace(/[LMHSG]/g, c => 'LMHSG'.indexOf(c));
  r.moves.sort((x, y) => rank(x) - rank(y) || key(x).localeCompare(key(y), 'en', { numeric: true }) || x.CHAR_MOVE.localeCompare(y.CHAR_MOVE));
  if (!process.env.KEEP_STATE) for (const m of r.moves) delete m.state;
}
// gom việc vẽ ảnh hitbox (async) rồi bỏ dữ liệu nội bộ khỏi JSON
(async () => {
  // ảnh đạn "đang bay": chạy thử renderer, đạn không có hitbox nào hiện ra (vd người Aki triệu hồi) -> bỏ ảnh đó,
  // ảnh vụ nổ/vật sinh ra còn lại ghi "(Projectile)" như thường; đặt lại tên file cho liền số
  for (const r of Object.values(result)) for (const m of r.moves) if (m._hb) {
    const ims = m._hb.images;
    for (let i = 0; i < ims.length; i++) {
      const im = ims[i];
      if (!im.phaseA) continue;
      if (await HB.renderProjectile(m._hb.prefab, im.clip, im.local ?? im.frame, im.shots, null, { dryRun: true }).catch(() => false)) continue;
      ims.splice(i--, 1);
      const b = ims[i + 1];
      if (b && b.phaseB) { if (b.rest) b.shotLabel = ' (Projectile, vị trí dừng)'; else delete b.shotLabel; }
    }
    nameImages(m);
  }
  const hbJobs = [];
  for (const r of Object.values(result)) for (const m of r.moves) if (m._hb) {
    for (const im of m._hb.images) hbJobs.push({ prefab: m._hb.prefab, clip: m._hb.clip, ...im, move: m });
    delete m._hb;
  }
  // vẽ lại toàn bộ ảnh hitbox (xóa ảnh cũ để đòn đổi tên/bị bỏ không để lại file thừa).
  // NO_HITBOX_IMAGES=1: không vẽ, chỉ giữ URL của ảnh đã có sẵn.
  const failed = new Set();
  if (!process.env.NO_HITBOX_IMAGES) {
    fs.rmSync(HITBOX_DIR, { recursive: true, force: true });
    for (const j of hbJobs) {
      const out = path.join(HITBOX_DIR, j.file);
      // j.local = frame trong clip j.clip (chiêu ghép nhiều clip); j.frame = frame tính trên cả đòn
      const f = j.local ?? j.frame;
      let ok = await (j.shots ? HB.renderProjectile(j.prefab, j.clip, f, j.shots, out, { keepPlace: j.rest || /normal/.test(j.move.move_type) }) : HB.renderFrame(j.prefab, j.clip, f, out, { leadIn: j.leadIn })).catch((e) => e);
      // ảnh tư thế: frame đầu không vẽ được -> thử frame/đoạn khác, sửa lại chú thích theo frame vẽ được
      for (const a of (ok !== true && j.alt) || []) {
        ok = await HB.renderFrame(j.prefab, a.clip, a.local, out, {}).catch((e) => e);
        if (ok === true) { j.label = String(Math.max(1, a.frame + 1 - (j.freeze || 0))); break; }
      }
      if (ok !== true) {
        failed.add(j.file);
        console.warn(`  ! Không vẽ được ảnh hitbox ${j.file}: ${ok === false ? 'thiếu sprite/hitbox' : ok.message}`);
      }
    }
    console.log(`Đã vẽ ${hbJobs.length - failed.size}/${hbJobs.length} ảnh hitbox vào ${HITBOX_DIR}`);
  } else for (const j of hbJobs) if (!fs.existsSync(path.join(HITBOX_DIR, j.file))) failed.add(j.file);
  // URL + chú thích frame chỉ gồm các ảnh có file
  const okJobs = new Map();
  for (const j of hbJobs) if (!failed.has(j.file)) (okJobs.get(j.move) || okJobs.set(j.move, []).get(j.move)).push(j);
  for (const [m, js] of okJobs) {
    m.hitbox_urls = js.map((j) => `${HITBOX_URL}/${j.file}`);
    m.hitbox_caption = 'Frame ' + js.map((j) => j.label).join(', ');
  }
  const out = { source: 'Idol Showdown ' + GAME_VERSION + ' (AnimationClip/AnimatorController/Moveset)', version: GAME_VERSION, generatedAt: new Date().toISOString().slice(0, 10),
    // mô tả tiếng Việt do script dịch (move_descriptions_vi.json): importer nhận ra và thay được, không coi là người viết
    generated_descriptions: [...new Set(Object.values(DESC_VI))], characters: result };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
  for (const [ch, r] of Object.entries(result)) console.log(ch.padEnd(8), r.moves.length, 'đòn');
  console.log('Đã ghi', OUT);
  if (missingVi.size) {
    console.warn(`  ! ${missingVi.size} mô tả chưa có bản dịch trong move_descriptions_vi.json (đang để tiếng Anh)`);
    if (process.env.DUMP_MISSING_VI) fs.writeFileSync(process.env.DUMP_MISSING_VI, JSON.stringify([...missingVi], null, 2));
  }
})().catch((e) => { console.error('Lỗi:', e); process.exit(1); });

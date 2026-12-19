import { useEffect, useRef, useState } from 'react';
import characterProfiles from '../../../database/data/character_profiles_vi.json';
import { CHARACTER_ROSTER_ORDER } from '../../utils/characterButtons';
import { findGameStats } from '../../data/gameCharacterStats';
import { drawDotFrame, prefersStill } from '../collab/DotPattern';
import './HomeScreen.css';

// Trang chủ: banner luân phiên (ảnh Idol Showdown Media Kit), 4 ô vào wiki, dải chân dung 13 nhân vật
// tự mở từ trái sang phải và khung poster của nhân vật đang mở. Ảnh nằm ở public/home/.
const IMG = '/home/';

// Ảnh banner: mỗi ảnh một kiểu (boxart, banner Sora, key art Next Fest, holonatsu, ảnh chụp trong game, banner YouTube)
const HERO_SLIDES = [
  { src: 'hero1.webp', pos: 'center 35%' },
  { src: 'hero2.webp', pos: 'right center' },
  { src: 'hero3.webp', pos: 'center' },
  { src: 'hero4.webp', pos: '62% center' },
  { src: 'hero5.webp', pos: 'center', pixel: true },
  { src: 'hero6.webp', pos: 'center' },
];
const HERO_INTERVAL = 8000;
const STRIP_INTERVAL = 4000;
// Thời gian ảnh poster mờ đi trước khi đổi sang nhân vật mới
const SWAP_DELAY = 350;

const CHARACTERS = CHARACTER_ROSTER_ORDER
  .map((key) => ({ key, ...characterProfiles.characters[key] }))
  .filter((c) => c.name)
  .map((c) => ({ ...c, radar: findGameStats({ id: c.id, name: c.name })?.radar || null }));

// Ngũ giác chỉ số của màn chọn nhân vật (StatsRadarChart.cs): 5 trục cách nhau 72° theo chiều kim đồng hồ từ đỉnh,
// bán kính 50 * giá trị / 6. Ảnh lưới Radar-Chart 138x138, mesh RadarGraph lệch (2.9, -4.65) so với tâm ảnh
// (CharacterSelect.unity) -> tâm (71.9, 73.65) trong ảnh. Nhãn trên ảnh: SPD, DMG, DEF, ZON (tầm đánh), OFF.
const RADAR_AXES = [
  ['speed', 'Tốc độ'],
  ['damage', 'Sát thương'],
  ['defense', 'Phòng thủ'],
  ['range', 'Tầm đánh'],
  ['offense', 'Tấn công'],
];
const RADAR_CX = 71.9;
const RADAR_CY = 73.65;
const RADAR_R = 50;
const RADAR_MAX = 6;

// Giá trị đổi dần trong ~0,3 giây như game (CSSDataUpdater chạy coroutine tăng/giảm từng nấc)
function useTweened(target, duration = 300) {
  const [vals, setVals] = useState(target);
  const fromRef = useRef(target);
  const key = target.join(',');
  useEffect(() => {
    const from = fromRef.current;
    if (prefersStill()) {
      fromRef.current = target;
      setVals(target);
      return undefined;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / duration);
      const e = 1 - (1 - k) ** 3;
      const cur = target.map((v, i) => from[i] + (v - from[i]) * e);
      fromRef.current = cur;
      setVals(cur);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return vals;
}

function RadarChart({ radar }) {
  const vals = useTweened(RADAR_AXES.map(([k]) => Number(radar?.[k]) || 0));
  const points = vals.map((v, i) => {
    const a = (i * 72 * Math.PI) / 180;
    const r = (RADAR_R * Math.max(0, Math.min(RADAR_MAX, v))) / RADAR_MAX;
    return `${(RADAR_CX + r * Math.sin(a)).toFixed(2)},${(RADAR_CY - r * Math.cos(a)).toFixed(2)}`;
  }).join(' ');
  const label = RADAR_AXES.map(([k, name]) => `${name} ${radar?.[k] ?? 0}/6`).join(', ');
  return (
    <figure className="home2-radar" role="img" aria-label={`Chỉ số trong game: ${label}`}>
      <span className="home2-radar-chart">
        <img src={`${IMG}radar-chart.png`} alt="" />
        <svg viewBox="0 0 138 138" aria-hidden="true">
          <polygon points={points} />
        </svg>
      </span>
    </figure>
  );
}

const formatDate = (value) => String(value || '').slice(0, 10).split('-').reverse().join('/');

// Tóm tắt 1 dòng của patch: bỏ dòng tiêu đề mục ("Sửa lỗi:") và link bài gốc
const summarizePatch = (content) => String(content || '')
  .split('\n')
  .map((line) => line.replace(/^[-•*]\s*/, '').trim())
  .filter((line) => line && !line.endsWith(':') && !/^Bài gốc/i.test(line))
  .join(' · ');

const Stars = ({ value }) => {
  const d = Math.max(0, Math.min(6, Number(value) || 0));
  return (
    <span className="home2-stars" aria-label={`Độ khó ${d} trên 6`}>
      {'★'.repeat(d)}<i>{'★'.repeat(6 - d)}</i>
    </span>
  );
};

// Nền chấm bi chuyển động của nút Quay lại trong game, chỉ vẽ khi đang bật
function HoverDots({ active }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!active || !ref.current) return undefined;
    const still = prefersStill();
    let raf = 0;
    const draw = (now) => {
      if (ref.current) drawDotFrame(ref.current, still ? 0 : now, { alpha: 0.5, scale: 0.4 });
      if (!still) raf = requestAnimationFrame(draw);
    };
    draw(performance.now());
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return <canvas ref={ref} className={`home2-dots${active ? ' is-on' : ''}`} aria-hidden="true" />;
}

// Theo dõi rê chuột / focus bàn phím để bật chấm bi
const useHover = () => {
  const [on, setOn] = useState(false);
  const handlers = {
    onPointerEnter: () => setOn(true),
    onPointerLeave: () => setOn(false),
    onFocus: () => setOn(true),
    onBlur: () => setOn(false),
  };
  return [on, handlers];
};

function HomeTile({ className = '', count, art, title, text, onClick }) {
  const [hover, handlers] = useHover();
  return (
    <button type="button" className={`home2-tile ${className}`} onClick={onClick} {...handlers}>
      {count != null && <span className="home2-count">{count}</span>}
      {art}
      <span className="home2-tile-lab">
        <HoverDots active={hover} />
        <span className="home2-tile-title">{title}</span>
        <span className="home2-tile-text">{text}</span>
      </span>
    </button>
  );
}

export default function HomeScreen({ latestPatch, onNavigate, onOpenCharacter }) {
  const still = prefersStill();

  // Banner: chỉ tải ảnh đang hiện và ảnh kế tiếp
  const [slide, setSlide] = useState(0);
  const [loadedSlides, setLoadedSlides] = useState(() => new Set([0, 1]));
  useEffect(() => {
    setLoadedSlides((prev) => {
      const next = (slide + 1) % HERO_SLIDES.length;
      if (prev.has(slide) && prev.has(next)) return prev;
      return new Set([...prev, slide, next]);
    });
    if (still) return undefined;
    const t = setTimeout(() => setSlide((s) => (s + 1) % HERO_SLIDES.length), HERO_INTERVAL);
    return () => clearTimeout(t);
  }, [slide, still]);

  // Dải chân dung: ô đang mở chạy từ trái sang phải; bấm 1 ô để mở ngay
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (still) return undefined;
    const t = setTimeout(() => setActive((i) => (i + 1) % CHARACTERS.length), STRIP_INTERVAL);
    return () => clearTimeout(t);
  }, [active, still]);

  // Khung poster đi theo ô đang mở: mờ đi, đổi ảnh, hiện lại khi ảnh mới tải xong
  const [shown, setShown] = useState(0);
  const [swapping, setSwapping] = useState(false);
  useEffect(() => {
    if (active === shown) return undefined;
    setSwapping(true);
    const t = setTimeout(() => setShown(active), SWAP_DELAY);
    return () => clearTimeout(t);
  }, [active, shown]);
  useEffect(() => {
    // Tải trước poster kế tiếp; nếu ảnh lỗi / đã có trong cache thì vẫn hiện lại sau tối đa 1,5 giây
    const next = CHARACTERS[(shown + 1) % CHARACTERS.length];
    if (next) new Image().src = `${IMG}big_${next.key}.webp`;
    const t = setTimeout(() => setSwapping(false), 1500);
    return () => clearTimeout(t);
  }, [shown]);

  const [dlHover, dlHandlers] = useHover();
  const stageChar = CHARACTERS[shown];
  const patchSummary = summarizePatch(latestPatch?.content);

  return (
    <main className="home2">
      <section className="home2-hero" aria-label="Banner Idol Showdown">
        {HERO_SLIDES.map((s, i) => (
          <div
            key={s.src}
            className={`home2-slide${i === slide ? ' is-on' : ''}${s.pixel ? ' is-pixel' : ''}`}
            style={loadedSlides.has(i) ? { backgroundImage: `url(${IMG}${s.src})`, backgroundPosition: s.pos } : undefined}
            aria-hidden="true"
          />
        ))}
        <div className="home2-hero-card">
          <h1>Wiki tiếng Việt cho Idol Showdown</h1>
          <p className="home2-lead">Frame data, thuật ngữ và patch notes cho người mới chơi game đối kháng.</p>
          <p className="home2-meta">
            Phát hành: <b>06/05/2023</b>
            <br />
            Cập nhật: <b>{formatDate(latestPatch?.release_date)} ({latestPatch?.version})</b>
            <br />
            Nhà phát triển: <b>Besto Game Team</b>
          </p>
          <a
            className="home2-download"
            href="https://store.steampowered.com/app/1742020/Idol_Showdown/"
            target="_blank"
            rel="noreferrer"
            {...dlHandlers}
          >
            <HoverDots active={dlHover} />
            Tải miễn phí trên Steam
          </a>
        </div>
        <div className="home2-credit">Ảnh: Idol Showdown Media Kit</div>
        <div className="home2-hero-dots">
          {HERO_SLIDES.map((s, i) => (
            <button
              key={s.src}
              type="button"
              className={i === slide ? 'is-on' : ''}
              aria-label={`Banner ${i + 1}`}
              aria-pressed={i === slide}
              onClick={() => setSlide(i)}
            />
          ))}
        </div>
      </section>

      <div className="home2-wrap">
        {latestPatch && (
          <button type="button" className="home2-patch" onClick={() => onNavigate('news')}>
            <span className="home2-patch-tag">MỚI</span>
            <span className="home2-patch-title">{latestPatch.title} · {formatDate(latestPatch.release_date)}</span>
            <span className="home2-patch-text">{patchSummary}</span>
          </button>
        )}

        <h2 className="home2-sec">Vào wiki</h2>
        <div className="home2-tiles">
          <HomeTile
            count={CHARACTERS.length}
            onClick={() => onNavigate('selection')}
            title="Frame Data"
            text="Startup, On Block, hitbox từng đòn của 13 nhân vật"
            art={(
              <span className="home2-art is-hitbox">
                <img src="/hitboxes/game/fubuki/5h_1.png" alt="Hitbox đòn 5H của Fubuki" loading="lazy" />
                <span className="home2-art-cap">Fubuki 5H · <b>hitbox</b> / <i>hurtbox</i></span>
              </span>
            )}
          />
          <HomeTile
            count={16}
            onClick={() => onNavigate('collab')}
            title="Collab"
            text="STAR Call-In và Off-Collab của từng assist"
            art={(
              <span className="home2-art is-collab">
                <img src={`${IMG}c_rtrus.webp`} alt="R-TRUS" loading="lazy" />
                <img src={`${IMG}c_fubuzilla.webp`} alt="Fubuzilla" loading="lazy" />
                <img src={`${IMG}c_kronii.webp`} alt="Ouro Kronii" loading="lazy" />
              </span>
            )}
          />
          <HomeTile
            onClick={() => onNavigate('glossary')}
            title="Glossary"
            text="Thuật ngữ đối kháng, cơ bản tới nâng cao"
            art={<span className="home2-art" style={{ backgroundImage: `url(${IMG}glossary.webp)` }} />}
          />
          <HomeTile
            onClick={() => onNavigate('news')}
            title="News"
            text={`Tóm tắt patch notes tiếng Việt, tới bản ${latestPatch?.version?.replace(/^v/, '') || 'mới nhất'}`}
            art={<span className="home2-art" style={{ backgroundImage: `url(${IMG}news.webp)`, backgroundPosition: 'left center' }} />}
          />
        </div>

        <div className="home2-strip" aria-label="Chân dung 13 nhân vật">
          {CHARACTERS.map((c, i) => (
            <button
              key={c.key}
              type="button"
              className={`home2-ch${i === active ? ' is-on' : ''}`}
              aria-label={`Xem ${c.name}`}
              aria-pressed={i === active}
              onClick={() => setActive(i)}
            >
              <img className="home2-por" src={`${IMG}por_${c.key}.webp`} alt="" loading="lazy" />
              <span className="home2-ch-info" aria-hidden="true">
                <img className="home2-ch-logo" src={`${IMG}logo_${c.key}.webp`} alt="" loading="lazy" />
                <span className="home2-diff"><span className="home2-diff-label">Độ khó</span> <Stars value={c.difficulty} /></span>
              </span>
            </button>
          ))}
        </div>

        {stageChar && (
          <section className={`home2-stage${swapping ? ' is-swapping' : ''}`} aria-live="polite" aria-label="Nhân vật đang xem">
            <div className="home2-stage-bg" style={{ backgroundImage: `url(${IMG}big_${stageChar.key}.webp)` }} aria-hidden="true" />
            <div className="home2-stage-fig">
              <img
                key={stageChar.key}
                src={`${IMG}big_${stageChar.key}.webp`}
                alt={`Poster ${stageChar.name}`}
                onLoad={() => setSwapping(false)}
              />
            </div>
            <div className="home2-stage-txt">
              <div className="home2-stage-head">
                <div className="home2-stage-id">
                  <img className="home2-stage-logo" src={`${IMG}logo_${stageChar.key}.webp`} alt="" />
                  <h3>{stageChar.name}</h3>
                  <p className="home2-stage-type">{stageChar.type}</p>
                  <p className="home2-diff">Độ khó <Stars value={stageChar.difficulty} /></p>
                </div>
                {stageChar.radar && <RadarChart radar={stageChar.radar} />}
              </div>
              <p className="home2-stage-desc">{stageChar.description}</p>
              <button type="button" className="home2-stage-btn" onClick={() => onOpenCharacter(stageChar)}>
                Xem frame data
              </button>
            </div>
          </section>
        )}

        <div className="home2-intro">
          <section className="home2-box">
            <h3>Idol Showdown là gì?</h3>
            <p>
              Game đối kháng 2D miễn phí trên Steam, do Besto Games (một nhóm indie mê game đối kháng và hololive)
              làm. Có 13 nhân vật, 16 collab assist và chơi online bằng rollback netcode.
            </p>
            <p>Special có thể ra bằng S + nút lực thay cho nhập lệnh, nên người mới vào khá nhanh.</p>
          </section>
          <section className="home2-box">
            <h3>Mới chơi? Bắt đầu từ đây</h3>
            <ol className="home2-steps">
              <li><b>1</b><span>Đọc <button type="button" onClick={() => onNavigate('glossary-basic')}>Glossary cơ bản</button>: startup, on block, combo.</span></li>
              <li><b>2</b><span>Chọn nhân vật dễ (độ khó 1): Fubuki, Ayame, Suisei.</span></li>
              <li><b>3</b><span>Xem <button type="button" onClick={() => onNavigate('selection')}>frame data</button> để biết đòn nào an toàn khi bị đỡ.</span></li>
            </ol>
          </section>
        </div>
      </div>

      <div className="home2-band" role="img" aria-label="Bóng 13 nhân vật Idol Showdown" />
      <p className="home2-source">Hình ảnh: Idol Showdown Media Kit · Besto Game Team</p>
    </main>
  );
}

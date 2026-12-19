import { useEffect, useMemo, useState } from 'react';
import { collabApi } from '../../api/collab.api';
import { COLLAB_FALLBACK } from '../../data/collabFallbackData';
import iconStarAssist from '../../assets/ui/game/icon-star-assist.png';
import iconOffCollab from '../../assets/ui/game/icon-off-collab.png';
import collabLabel from '../../assets/ui/game/collab-label.png';
import DotPattern from './DotPattern';
import GameBackButton from '../GameBackButton';
import { buildGlossaryIndex, findGlossaryTerm } from '../../utils/glossaryLinks';
import { GlossaryTermLink, GlossaryText } from '../glossary/GlossaryTermLink';
import './Collab.css';

const KIND_INFO = {
  star_call_in: {
    label: 'STAR Call-In',
    hint: 'Gọi collab vào đánh một đòn, tốn thanh STAR.',
    icon: iconStarAssist,
  },
  off_collab: {
    label: 'Off-Collab',
    hint: 'Collab ở lại hỗ trợ một thời gian, tốn thanh Superchat.',
    icon: iconOffCollab,
  },
};

const METER_LABEL = { star: 'STAR', superchat: 'Superchat' };
// Thanh năng lượng → thuật ngữ Glossary
const METER_TERM = { star: 'star meter', superchat: 'superchat (assist) meter' };
// Số ô của thanh năng lượng trong game (Star-Meter 4 ô, Superchat-Meter 3 ô)
const METER_MAX = { star: 4, superchat: 3 };


// "Frame 24, 27 (Projectile), 61 (tư thế)" -> nhãn riêng cho từng ảnh (dấu phẩy trong ngoặc không tách)
function captionParts(caption, n) {
  const parts = String(caption || '').replace(/^Frame\s*/i, '').split(/,\s*(?![^()]*\))/).filter(Boolean);
  return Array.from({ length: n }, (_, i) => (parts[i] ? `Frame ${parts[i]}` : ''));
}

function sortMoves(moves = []) {
  const order = { star_call_in: 0, off_collab: 1 };
  return [...moves].sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9));
}

// Tag thuộc tính có trong Glossary: chữ trắng như tag thường, rê chuột / focus = hiệu ứng của nút Trang chủ
// (viền xanh + nền chấm bi chuyển động) trong khung tag.
function GlossaryTagLink({ label, onClick }) {
  const [active, setActive] = useState(false);
  return (
    <button
      type="button"
      className="collab-tag linked"
      onClick={onClick}
      onPointerEnter={() => setActive(true)}
      onPointerLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      title="Xem trong Glossary"
    >
      <DotPattern running={active} />
      {label}
    </button>
  );
}

// initialSlug / onActiveChange: App nhớ collab đang mở để nút Back của Glossary quay lại đúng collab đó
export default function CollabScreen({ glossaries = [], onOpenGlossary, onBackHome, initialSlug, onActiveChange }) {
  const [collabs, setCollabs] = useState(COLLAB_FALLBACK);
  const [activeSlug, setActiveSlugState] = useState(initialSlug || COLLAB_FALLBACK[0]?.slug);
  const setActiveSlug = (slug) => {
    setActiveSlugState(slug);
    if (onActiveChange) onActiveChange(slug);
  };
  const [showEnglish, setShowEnglish] = useState(false);
  const [zoom, setZoom] = useState(null); // { url, title, caption }

  useEffect(() => {
    if (!zoom) return undefined;
    const onKey = (e) => e.key === 'Escape' && setZoom(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom]);

  // Lấy từ API nếu backend đã có dữ liệu collab, không thì giữ dữ liệu trích từ game
  useEffect(() => {
    let cancelled = false;
    collabApi
      .list()
      .then((data) => {
        if (!cancelled && Array.isArray(data) && data.length > 0) {
          setCollabs([...data].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const glossaryIndex = useMemo(() => buildGlossaryIndex(glossaries), [glossaries]);

  const active = collabs.find((c) => c.slug === activeSlug) || collabs[0];

  return (
    <main className="collab-screen" aria-label="Danh sách Collab">
      <div className="collab-container">
        <aside className="collab-roster-panel">
          <div className="collab-roster-header">
            {onBackHome && <GameBackButton label="Trang chủ" onClick={onBackHome} />}
            <h1 className="collab-title">
              <img src={collabLabel} alt="Collab" />
            </h1>
          </div>
          <p className="collab-intro">
            {/* "collab", STAR Call-In, Off-Collab gạch chân, bấm mở mục tương ứng trong Glossary */}
            <GlossaryText
              text="Trước trận, mỗi người chơi chọn thêm 1 collab đi kèm nhân vật. Collab có 2 chiêu: "
              index={glossaryIndex}
              onOpen={onOpenGlossary}
            />
            <b>
              <GlossaryText text="STAR Call-In" index={glossaryIndex} onOpen={onOpenGlossary} />
            </b>{' '}
            và{' '}
            <b>
              <GlossaryText text="Off-Collab" index={glossaryIndex} onOpen={onOpenGlossary} />
            </b>
            .
          </p>
          <div className="collab-roster" role="listbox" aria-label="Chọn collab">
            {collabs.map((c) => (
              <button
                type="button"
                key={c.slug}
                role="option"
                aria-selected={c.slug === active?.slug}
                className={`collab-tile ${c.slug === active?.slug ? 'active' : ''}`}
                onClick={() => setActiveSlug(c.slug)}
                title={c.full_name || c.name}
              >
                {c.image_url ? <img src={c.image_url} alt="" /> : <span className="collab-tile-fallback">{c.name[0]}</span>}
                <span className="collab-tile-name">{c.name}</span>
              </button>
            ))}
          </div>
        </aside>

        {active && (
          <article className="collab-detail" key={active.slug}>
            <header className="collab-detail-head">
              {active.image_url && <img className="collab-detail-portrait" src={active.image_url} alt={active.name} />}
              <div>
                <h2 className="collab-detail-name">{active.full_name || active.name}</h2>
                <p className="collab-detail-sub">Collab #{active.sort_order}</p>
              </div>
              <label className="collab-lang-toggle">
                <input type="checkbox" checked={showEnglish} onChange={(e) => setShowEnglish(e.target.checked)} />
                Mô tả gốc (tiếng Anh)
              </label>
            </header>

            <div className="collab-moves">
              {sortMoves(active.moves).map((m) => {
                const kind = KIND_INFO[m.kind] || { label: m.kind, hint: '' };
                const notes = showEnglish && m.notes_en?.length ? m.notes_en : m.notes || [];
                const images = Array.isArray(m.hitbox_urls) && m.hitbox_urls.length ? m.hitbox_urls : m.hitbox_url ? [m.hitbox_url] : [];
                const caps = captionParts(m.hitbox_caption, images.length);
                return (
                  <section className={`collab-move ${m.kind}`} key={m.id ?? m.kind}>
                    <div className="collab-move-top">
                      <span className="collab-move-kind" title={kind.hint}>
                        {kind.icon && <img className="collab-move-kind-icon" src={kind.icon} alt="" />}
                        <GlossaryTermLink term={glossaryIndex.get(kind.label.toLowerCase())} onOpen={onOpenGlossary}>
                          {kind.label}
                        </GlossaryTermLink>
                      </span>
                      {m.meter_cost != null && (
                        <span
                          className={`collab-meter ${m.meter_type}`}
                          title={`Tốn ${m.meter_cost} thanh ${METER_LABEL[m.meter_type] || m.meter_type}`}
                        >
                          {METER_MAX[m.meter_type] && (
                            <span className="collab-meter-bar" aria-hidden="true">
                              {Array.from({ length: METER_MAX[m.meter_type] }, (_, i) => (
                                <i key={i} className={i < m.meter_cost ? 'on' : ''} />
                              ))}
                            </span>
                          )}
                          <span className="collab-meter-text">
                            {m.meter_cost} thanh{' '}
                            <GlossaryTermLink term={glossaryIndex.get(METER_TERM[m.meter_type])} onOpen={onOpenGlossary}>
                              {METER_LABEL[m.meter_type] || m.meter_type}
                            </GlossaryTermLink>
                          </span>
                        </span>
                      )}
                    </div>
                    <h3 className="collab-move-name">{m.name}</h3>
                    <p className="collab-move-desc">
                      <GlossaryText
                        text={showEnglish && m.description_en ? m.description_en : m.description}
                        index={glossaryIndex}
                        onOpen={onOpenGlossary}
                      />
                    </p>
                    {m.tags?.length > 0 && (
                      <ul className="collab-tags" aria-label="Thuộc tính">
                        {m.tags.map((t) => {
                          const g = findGlossaryTerm(glossaryIndex, t);
                          return (
                            <li key={t}>
                              {g && onOpenGlossary ? (
                                <GlossaryTagLink label={t} onClick={() => onOpenGlossary(g)} />
                              ) : (
                                <span className="collab-tag">{t}</span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {notes.length > 0 && (
                      <ul className="collab-notes">
                        {notes.map((n) => (
                          <li key={n}>
                            <GlossaryText text={n} index={glossaryIndex} onOpen={onOpenGlossary} />
                          </li>
                        ))}
                      </ul>
                    )}
                    {images.length > 0 && (
                      <div className="collab-hitbox">
                        <p className="collab-hitbox-title">
                          {m.hitbox_pose ? 'Hình ảnh (chiêu không có hitbox gây sát thương)' : 'Hitbox'}
                          {!m.hitbox_pose && <span className="collab-hitbox-legend"><i className="hit" /> hitbox <i className="hurt" /> hurtbox</span>}
                        </p>
                        <div className={`collab-hitbox-grid n${Math.min(images.length, 4)}`}>
                          {images.map((url, i) => (
                            <button
                              type="button"
                              key={url}
                              className="collab-hitbox-item"
                              onClick={() => setZoom({ url, title: m.name, caption: caps[i] })}
                              title="Bấm để phóng to"
                            >
                              <img src={url} alt={`${m.name} ${caps[i]}`} loading="lazy" />
                              {caps[i] && <span>{caps[i]}</span>}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </article>
        )}
      </div>

      {zoom && (
        <div className="collab-zoom" role="dialog" aria-modal="true" aria-label={zoom.title} onClick={() => setZoom(null)}>
          <figure onClick={(e) => e.stopPropagation()}>
            <button type="button" className="collab-zoom-close" onClick={() => setZoom(null)} aria-label="Đóng">×</button>
            <img src={zoom.url} alt={zoom.title} />
            <figcaption>
              <b>{zoom.title}</b> {zoom.caption}
            </figcaption>
          </figure>
        </div>
      )}
    </main>
  );
}

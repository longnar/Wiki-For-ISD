import { useEffect, useMemo, useState } from 'react';
import { collabApi } from '../../api/collab.api';
import { COLLAB_FALLBACK } from '../../data/collabFallbackData';
import './Collab.css';

const KIND_INFO = {
  star_call_in: {
    label: 'STAR Call-In',
    hint: 'Gọi collab vào đánh một đòn, tốn thanh STAR.',
  },
  off_collab: {
    label: 'Off-Collab',
    hint: 'Collab ở lại hỗ trợ một thời gian, tốn thanh Superchat.',
  },
};

const METER_LABEL = { star: 'STAR', superchat: 'Superchat' };

// Các tên tra được của 1 thuật ngữ: "Invincible (Invulnerability)" → invincible (invulnerability), invincible, invulnerability
function glossaryKeys(term) {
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

function sortMoves(moves = []) {
  const order = { star_call_in: 0, off_collab: 1 };
  return [...moves].sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9));
}

export default function CollabScreen({ glossaries = [], onOpenGlossary, onBackHome }) {
  const [collabs, setCollabs] = useState(COLLAB_FALLBACK);
  const [activeSlug, setActiveSlug] = useState(COLLAB_FALLBACK[0]?.slug);
  const [showEnglish, setShowEnglish] = useState(false);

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

  const glossaryIndex = useMemo(() => {
    const map = new Map();
    for (const g of glossaries) for (const k of glossaryKeys(g.term)) if (!map.has(k)) map.set(k, g);
    return map;
  }, [glossaries]);

  const active = collabs.find((c) => c.slug === activeSlug) || collabs[0];

  return (
    <main className="collab-screen" aria-label="Danh sách Collab">
      <div className="collab-container">
        <aside className="collab-roster-panel">
          <div className="collab-roster-header">
            {onBackHome && (
              <button type="button" className="collab-back-btn" onClick={onBackHome}>
                ← Trang chủ
              </button>
            )}
            <h1 className="collab-title">Collab</h1>
          </div>
          <p className="collab-intro">
            Trước trận, mỗi người chơi chọn thêm 1 collab đi kèm nhân vật. Collab có 2 chiêu: <b>STAR Call-In</b> và{' '}
            <b>Off-Collab</b>.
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
                return (
                  <section className={`collab-move ${m.kind}`} key={m.id ?? m.kind}>
                    <div className="collab-move-top">
                      <span className="collab-move-kind" title={kind.hint}>{kind.label}</span>
                      {m.meter_cost != null && (
                        <span className={`collab-meter ${m.meter_type}`}>
                          {m.meter_cost} thanh {METER_LABEL[m.meter_type] || m.meter_type}
                        </span>
                      )}
                    </div>
                    <h3 className="collab-move-name">{m.name}</h3>
                    <p className="collab-move-desc">{showEnglish && m.description_en ? m.description_en : m.description}</p>
                    {m.tags?.length > 0 && (
                      <ul className="collab-tags" aria-label="Thuộc tính">
                        {m.tags.map((t) => {
                          const g = glossaryIndex.get(t.toLowerCase());
                          return (
                            <li key={t}>
                              {g && onOpenGlossary ? (
                                <button type="button" className="collab-tag linked" onClick={() => onOpenGlossary(g)} title="Xem trong Glossary">
                                  {t}
                                </button>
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
                          <li key={n}>{n}</li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          </article>
        )}
      </div>
    </main>
  );
}

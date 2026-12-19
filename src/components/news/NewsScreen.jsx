import { useState, useEffect, useMemo } from 'react';
import GameBackButton from '../GameBackButton';
import { api } from '../../api/client';
import { INITIAL_NEWS_PATCHES } from '../../data/newsData';
import NewsJsonImportModal from './NewsJsonImportModal';
import { GlossaryText } from '../glossary/GlossaryTermLink';
import { buildGlossaryIndex } from '../../utils/glossaryLinks';
import './NewsStyles.css';

// Tách link http(s) trong nội dung thành thẻ <a> (link bài gốc trên Steam, link giải đấu...)
// Thuật ngữ có trong Glossary được gạch chân, bấm để mở (mỗi thuật ngữ link lần đầu trong bài)
// Link bài Steam rất dài (steamstore-a.akamaihd.net/news/externalpost/...) -> hiện chữ ngắn
const linkLabel = (url) => (/steamstore-a\.akamaihd\.net|steamcommunity\.com|store\.steampowered\.com/.test(url)
  ? 'xem trên Steam ↗'
  : url);

// Ngày dạng 2026-09-17 -> 17/09/2026
const formatViDate = (value) => String(value || '').slice(0, 10).split('-').reverse().join('/');

function renderContent(text, glossaryIndex, onOpenGlossary) {
  return String(text || '').split(/(https?:\/\/[^\s]+)/g).map((part, i) => (
    /^https?:\/\//.test(part)
      ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="figma-news-link" title={part}>{linkLabel(part)}</a>
      : <GlossaryText key={i} text={part} index={glossaryIndex} onOpen={onOpenGlossary} />
  ));
}

// glossaries / onOpenGlossary: link thuật ngữ sang Glossary
// initialPatchId / onActivePatchChange: App nhớ bản đang xem để nút Back của Glossary quay lại đúng bản đó
export default function NewsScreen({
  isAuthenticated = false,
  onBackHome,
  glossaries = [],
  onOpenGlossary,
  initialPatchId = null,
  onActivePatchChange,
}) {
  const [patches, setPatches] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activePatchId, setActivePatchId] = useState(initialPatchId);
  const glossaryIndex = useMemo(() => buildGlossaryIndex(glossaries), [glossaries]);

  useEffect(() => {
    if (onActivePatchChange) onActivePatchChange(activePatchId);
  }, [activePatchId]);
  const [isEditing, setIsEditing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [majorOnly, setMajorOnly] = useState(false);

  // Form state cho Admin
  const [formData, setFormData] = useState({
    title: '',
    version: '',
    release_date: '',
    content: ''
  });

  // Tải danh sách bản cập nhật từ Database (hoặc fallback nếu DB offline)
  const fetchPatches = async () => {
    setIsLoading(true);
    try {
      const data = await api.getNews();
      if (Array.isArray(data) && data.length > 0) {
        setPatches(data);
        if (!activePatchId || !data.some((p) => p.id === activePatchId)) {
          setActivePatchId(data[0].id);
        }
      } else {
        // Fallback local data
        setPatches(INITIAL_NEWS_PATCHES);
        if (!activePatchId) setActivePatchId(INITIAL_NEWS_PATCHES[0].id);
      }
    } catch {
      // Backend hoặc DB chưa kết nối -> Dùng dữ liệu khởi tạo
      setPatches(INITIAL_NEWS_PATCHES);
      if (!activePatchId) setActivePatchId(INITIAL_NEWS_PATCHES[0].id);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPatches();
  }, []);

  const activePatch = patches.find((p) => p.id === activePatchId) || patches[0];
  const visiblePatches = majorOnly ? patches.filter((p) => Number(p.is_major)) : patches;

  const handleSelectPatch = (patch) => {
    setActivePatchId(patch.id);
    setIsEditing(false);
    setIsCreating(false);
  };

  // Mở form chỉnh sửa (Admin)
  const handleStartEdit = () => {
    if (!activePatch) return;
    setFormData({
      title: activePatch.title || '',
      version: activePatch.version || '',
      release_date: activePatch.release_date
        ? String(activePatch.release_date).substring(0, 10)
        : '',
      content: activePatch.content || ''
    });
    setIsEditing(true);
    setIsCreating(false);
  };

  // Mở form tạo mới (Admin)
  const handleStartCreate = () => {
    const today = new Date().toISOString().substring(0, 10);
    setFormData({
      title: 'Balance Patch v...',
      version: 'v5.x.x',
      release_date: today,
      content: 'Hệ thống:\n- ...\n\nNhân vật:\n- ...'
    });
    setIsCreating(true);
    setIsEditing(false);
  };

  // Xóa bản Patch (Admin)
  const handleDeletePatch = async () => {
    if (!activePatch) return;
    const confirmDelete = window.confirm(`Bạn có chắc chắn muốn xóa bản cập nhật "${activePatch.title}"?`);
    if (!confirmDelete) return;

    try {
      await api.deleteNews(activePatch.id);
    } catch {
      // Nếu API lỗi (offline), cập nhật state local
      setPatches((prev) => prev.filter((p) => p.id !== activePatch.id));
    }
    await fetchPatches();
    setIsEditing(false);
    setIsCreating(false);
  };

  // Lưu form (Thêm mới hoặc Cập nhật) vào Database
  const handleSaveForm = async (e) => {
    e.preventDefault();

    if (!formData.title.trim()) {
      alert('Vui lòng nhập tiêu đề bản cập nhật.');
      return;
    }

    const payload = {
      title: formData.title.trim(),
      version: formData.version.trim() || 'v5.x',
      release_date: formData.release_date || new Date().toISOString().substring(0, 10),
      content: formData.content
    };

    try {
      if (isCreating) {
        const res = await api.createNews(payload);
        await fetchPatches();
        if (res?.patch?.id) setActivePatchId(res.patch.id);
      } else if (isEditing && activePatch) {
        await api.updateNews(activePatch.id, payload);
        await fetchPatches();
      }
    } catch (err) {
      // Fallback local update nếu DB offline
      if (isCreating) {
        const newPatch = { ...payload, id: Date.now() };
        setPatches([newPatch, ...patches]);
        setActivePatchId(newPatch.id);
      } else {
        setPatches(patches.map((p) => (p.id === activePatch.id ? { ...p, ...payload } : p)));
      }
      console.warn('Lưu cục bộ do backend chưa sẵn sàng:', err.message);
    }

    setIsEditing(false);
    setIsCreating(false);
  };

  const handleCancelForm = () => {
    setIsEditing(false);
    setIsCreating(false);
  };

  return (
    <main className="figma-news-screen" aria-label="Màn hình tin tức cập nhật">
      {/* Khung tong the (Figma Node 396:263) */}
      <section className="figma-news-container">
        {/* COT TRAI: DANH SACH BAN PATCH */}
        <aside className="figma-news-sidebar" aria-label="Danh sách các bản cập nhật">
          <div className="figma-news-sidebar-header">
            <div className="figma-news-header-actions">
              {/* Nút về trang chủ (kiểu nút menu game) */}
              <GameBackButton label="Trang chủ" onClick={() => onBackHome?.()} ariaLabel="Quay lại trang chính" />
              <h2 className="figma-news-sidebar-title">
                <span>Patch Notes</span>
              </h2>
            </div>

            {/* Nút thêm mới / nhập JSON dành cho Admin */}
            {isAuthenticated && (
              <div className="figma-news-header-actions">
                <button
                  type="button"
                  className="figma-news-add-btn"
                  onClick={() => setIsImportOpen(true)}
                  title="Nhập danh sách patch notes từ file JSON"
                >
                  📦 Nhập JSON
                </button>
                <button
                  type="button"
                  className="figma-news-add-btn"
                  onClick={handleStartCreate}
                  title="Thêm bản cập nhật mới"
                >
                  + Thêm
                </button>
              </div>
            )}
          </div>

          <label className="figma-news-filter">
            <input type="checkbox" checked={majorOnly} onChange={(e) => setMajorOnly(e.target.checked)} />
            Chỉ bản cập nhật lớn
            <span className="figma-news-filter-count">{visiblePatches.length}/{patches.length}</span>
          </label>

          <div className="figma-news-list" role="tablist">
            {isLoading && patches.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8' }}>
                Đang tải...
              </div>
            ) : (
              visiblePatches.map((patch) => {
                const isActive = activePatch?.id === patch.id;
                const dateStr = patch.release_date
                  ? String(patch.release_date).substring(0, 10)
                  : '';
                return (
                  <button
                    type="button"
                    key={patch.id}
                    role="tab"
                    aria-selected={isActive}
                    className={`figma-news-patch-item ${isActive ? 'active' : ''}`}
                    onClick={() => handleSelectPatch(patch)}
                  >
                    <div className="figma-news-patch-name">
                      <span>{patch.title}</span>
                      {Number(patch.is_major) ? <span className="figma-news-badge-major">Bản lớn</span> : null}
                    </div>
                    {dateStr && <div className="figma-news-patch-date">{formatViDate(dateStr)}</div>}
                  </button>
                );
              })
            )}

            {!isLoading && patches.length === 0 && (
              <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8' }}>
                Chưa có bản cập nhật nào.
              </div>
            )}
          </div>
        </aside>

        {/* COT PHAI: CHI TIET NOI DUNG HOAC FORM SOAN THAO */}
        <article className="figma-news-content-panel">
          {isEditing || isCreating ? (
            /* Che do soan thao Admin */
            <form className="figma-news-form" onSubmit={handleSaveForm}>
              <div className="figma-news-form-grid">
                <div className="figma-news-field">
                  <label className="figma-news-label" htmlFor="patch-title-input">
                    Tiêu đề bản cập nhật
                  </label>
                  <input
                    id="patch-title-input"
                    type="text"
                    className="figma-news-input"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder="VD: Balance Patch v5.2.0"
                    required
                  />
                </div>

                <div className="figma-news-field">
                  <label className="figma-news-label" htmlFor="patch-version-input">
                    Phiên bản
                  </label>
                  <input
                    id="patch-version-input"
                    type="text"
                    className="figma-news-input"
                    value={formData.version}
                    onChange={(e) => setFormData({ ...formData, version: e.target.value })}
                    placeholder="VD: v5.2.0"
                  />
                </div>
              </div>

              <div className="figma-news-field" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <label className="figma-news-label" htmlFor="patch-content-textarea">
                  Nội dung chi tiết (Patch Notes)
                </label>
                <textarea
                  id="patch-content-textarea"
                  className="figma-news-textarea"
                  value={formData.content}
                  onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                  placeholder="Nhập nội dung: hệ thống, nhân vật, collab..."
                  rows={14}
                  required
                />
              </div>

              <div className="figma-news-form-actions">
                <button type="button" className="figma-news-btn-cancel" onClick={handleCancelForm}>
                  Hủy
                </button>
                <button type="submit" className="figma-news-btn-save">
                  {isCreating ? 'Đăng' : 'Lưu'}
                </button>
              </div>
            </form>
          ) : (
            /* Che do xem thong thuong */
            activePatch && (
              <>
                <header className="figma-news-article-header">
                  <div className="figma-news-article-title-wrap">
                    <h1 className="figma-news-article-title">{activePatch.title}</h1>
                    <div className="figma-news-article-meta">
                      {activePatch.version && <span>Phiên bản: {activePatch.version}</span>}
                      {activePatch.release_date && (
                        <>
                          <span>-</span>
                          <span>Ngày phát hành: {formatViDate(activePatch.release_date)}</span>
                        </>
                      )}
                      {Number(activePatch.is_major) ? <span className="figma-news-badge-major">Bản cập nhật lớn</span> : null}
                    </div>
                  </div>

                  {/* Thanh cong cu Admin (Khong dung emoji/icon) */}
                  {isAuthenticated && (
                    <div className="figma-news-admin-actions">
                      <button
                        type="button"
                        className="figma-news-btn-edit"
                        onClick={handleStartEdit}
                        title="Chỉnh sửa bản cập nhật"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        className="figma-news-btn-delete"
                        onClick={handleDeletePatch}
                        title="Xóa bản cập nhật"
                      >
                        Xóa
                      </button>
                    </div>
                  )}
                </header>

                <div className="figma-news-body-scroll">
                  <pre className="figma-news-body-text">{renderContent(activePatch.content, glossaryIndex, onOpenGlossary)}</pre>
                </div>
              </>
            )
          )}
        </article>
      </section>

      <NewsJsonImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onSuccess={() => fetchPatches()}
      />
    </main>
  );
}

import { useState, useEffect } from 'react';
import { reportApi } from '../../api/report.api';
import './ReportStyles.css';

const REPORT_CATEGORIES = [
  { id: 'framedata', label: '📊 Sai Frame Data' },
  { id: 'glossary', label: '📖 Sửa / Bổ sung Glossary' },
  { id: 'feature', label: '💡 Đề xuất tính năng' },
  { id: 'ui_ux', label: '🎨 Giao diện (UI/UX)' },
  { id: 'bug', label: '🐛 Lỗi hệ thống' },
  { id: 'other', label: '📝 Khác' },
];

export default function ReportModal({ isOpen, onClose, pageContext = '' }) {
  const [category, setCategory] = useState('framedata');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [images, setImages] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0) return;

    const remainingSlots = Math.max(0, 3 - images.length);
    const toAdd = selected.slice(0, remainingSlots).map((file) => ({
      file,
      preview: URL.createObjectURL(file),
    }));

    if (selected.length > remainingSlots) {
      setErrorMsg('Tối đa chỉ đính kèm được 3 ảnh minh họa.');
    } else {
      setErrorMsg('');
    }

    setImages((prev) => [...prev, ...toAdd]);
    e.target.value = '';
  };

  const handleRemoveImage = (idxToRemove) => {
    setImages((prev) => {
      const target = prev[idxToRemove];
      if (target?.preview) URL.revokeObjectURL(target.preview);
      return prev.filter((_, idx) => idx !== idxToRemove);
    });
  };

  const resetForm = () => {
    images.forEach((item) => {
      if (item.preview) URL.revokeObjectURL(item.preview);
    });
    setCategory('framedata');
    setTitle('');
    setDescription('');
    setReporterName('');
    setContactInfo('');
    setImages([]);
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (title.trim().length < 5) {
      setErrorMsg('Tiêu đề cần ít nhất 5 ký tự.');
      return;
    }
    if (description.trim().length < 10) {
      setErrorMsg('Nội dung mô tả chi tiết cần ít nhất 10 ký tự.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('category', category);
      formData.append('title', title.trim());
      formData.append('description', description.trim());
      if (pageContext) formData.append('page_context', pageContext);
      if (reporterName.trim()) formData.append('reporter_name', reporterName.trim());
      if (contactInfo.trim()) formData.append('contact_info', contactInfo.trim());
      images.forEach((item) => {
        if (item.file) formData.append('images', item.file);
      });

      const res = await reportApi.create(formData);
      setSuccessMsg(
        res?.message ||
          'Cảm ơn bạn đã đóng góp! Báo cáo của bạn đã được gửi tới đội ngũ Admin.',
      );
      images.forEach((item) => {
        if (item.preview) URL.revokeObjectURL(item.preview);
      });
      setImages([]);
      setTitle('');
      setDescription('');
    } catch (err) {
      setErrorMsg(err?.message || 'Không thể gửi báo cáo lúc này, vui lòng thử lại sau.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="report-modal-overlay" onClick={handleClose} role="dialog" aria-modal="true" aria-label="Gửi báo cáo hoặc đề xuất cải thiện">
      <div className="report-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="report-modal-header">
          <h2 className="report-modal-title">Báo Lỗi &amp; Đề Xuất Cải Thiện</h2>
          <button type="button" className="report-modal-close" onClick={handleClose} aria-label="Đóng">
            ✕
          </button>
        </div>

        {pageContext && (
          <div className="report-context-pill">
            <span>📍 Ngữ cảnh hiện tại:</span>
            <strong>{pageContext}</strong>
          </div>
        )}

        {successMsg ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="report-alert-success">
              ✅ {successMsg}
            </div>
            <div className="report-actions">
              <button type="button" className="report-btn-submit" onClick={handleClose}>
                Đóng
              </button>
            </div>
          </div>
        ) : (
          <form className="report-form" onSubmit={handleSubmit}>
            <div className="report-field">
              <span className="report-label">Phân loại góp ý (*)</span>
              <div className="report-category-grid">
                {REPORT_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`report-category-pill ${category === cat.id ? 'active' : ''}`}
                    onClick={() => setCategory(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="report-field">
              <label className="report-label" htmlFor="report-title-input">
                Tiêu đề ngắn gọn (*)
              </label>
              <input
                id="report-title-input"
                type="text"
                className="report-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Frame data đòn 5H của Kiryu Coco bị sai On Block..."
                maxLength={200}
                required
              />
            </div>

            <div className="report-field">
              <label className="report-label" htmlFor="report-desc-textarea">
                Mô tả chi tiết (*)
              </label>
              <textarea
                id="report-desc-textarea"
                className="report-textarea"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Mô tả rõ lỗi gặp phải, thông số đúng hoặc tính năng bạn muốn đề xuất cập nhật..."
                maxLength={3000}
                required
              />
            </div>

            <div className="report-row-2">
              <div className="report-field">
                <label className="report-label" htmlFor="report-name-input">
                  Tên / Nickname (Tùy chọn)
                </label>
                <input
                  id="report-name-input"
                  type="text"
                  className="report-input"
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  placeholder="VD: HololiveFan"
                  maxLength={100}
                />
              </div>

              <div className="report-field">
                <label className="report-label" htmlFor="report-contact-input">
                  Discord / Email (Tùy chọn)
                </label>
                <input
                  id="report-contact-input"
                  type="text"
                  className="report-input"
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  placeholder="Để Admin liên hệ lại nếu cần"
                  maxLength={150}
                />
              </div>
            </div>

            <div className="report-field">
              <label className="report-label" htmlFor="report-images-input">
                Ảnh chụp màn hình minh họa (Tối đa 3 ảnh)
              </label>
              <input
                id="report-images-input"
                type="file"
                accept="image/*"
                multiple
                className="report-file-input"
                onChange={handleFileChange}
                disabled={images.length >= 3}
              />
              {images.length > 0 && (
                <div className="report-thumbnails">
                  {images.map((item, idx) => (
                    <div key={`${item.preview}-${idx}`} className="report-thumb-item">
                      <img src={item.preview} alt={`Ảnh ${idx + 1}`} className="report-thumb-img" />
                      <button
                        type="button"
                        className="report-thumb-del"
                        onClick={() => handleRemoveImage(idx)}
                        aria-label={`Xóa ảnh ${idx + 1}`}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {errorMsg && <div className="report-alert-error">⚠️ {errorMsg}</div>}

            <div className="report-actions">
              <button type="button" className="report-btn-cancel" onClick={handleClose}>
                Hủy
              </button>
              <button type="submit" className="report-btn-submit" disabled={submitting}>
                {submitting ? 'Đang gửi...' : 'Gửi Báo Cáo'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

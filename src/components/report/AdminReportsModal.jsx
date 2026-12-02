import { useState, useEffect, useCallback } from 'react';
import { reportApi } from '../../api/report.api';
import './ReportStyles.css';

const STATUS_LABELS = {
  pending: 'Chờ xử lý',
  in_progress: 'Đang làm',
  resolved: 'Đã xong',
  rejected: 'Từ chối',
};

const CATEGORY_LABELS = {
  bug: '🐛 Lỗi hệ thống',
  framedata: '📊 Frame Data',
  glossary: '📖 Glossary',
  feature: '💡 Đề xuất tính năng',
  ui_ux: '🎨 UI/UX',
  other: '📝 Khác',
};

function parseImageUrls(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function AdminReportsModal({ isOpen, onClose, onCountsChanged }) {
  const [reports, setReports] = useState([]);
  const [counts, setCounts] = useState({ total: 0, pending: 0, in_progress: 0, resolved: 0, rejected: 0 });
  const [filterStatus, setFilterStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noteDrafts, setNoteDrafts] = useState({});

  const fetchReports = useCallback(async (statusVal = filterStatus) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await reportApi.listAdmin(statusVal ? { status: statusVal } : {});
      const list = Array.isArray(res?.reports) ? res.reports : [];
      setReports(list);
      if (res?.counts) {
        setCounts(res.counts);
        onCountsChanged?.(res.counts);
      }
      const drafts = {};
      list.forEach((r) => {
        drafts[r.id] = r.admin_note || '';
      });
      setNoteDrafts(drafts);
    } catch (err) {
      setErrorMsg(err?.message || 'Không thể tải danh sách báo cáo.');
    } finally {
      setLoading(false);
    }
  }, [filterStatus, onCountsChanged]);

  useEffect(() => {
    if (isOpen) {
      fetchReports(filterStatus);
    }
  }, [isOpen, filterStatus, fetchReports]);

  if (!isOpen) return null;

  const handleUpdateStatus = async (reportId, nextStatus) => {
    try {
      await reportApi.updateAdmin(reportId, {
        status: nextStatus,
        admin_note: noteDrafts[reportId] ?? '',
      });
      await fetchReports(filterStatus);
    } catch (err) {
      alert(err?.message || 'Cập nhật thất bại.');
    }
  };

  const handleSaveNote = async (report) => {
    try {
      await reportApi.updateAdmin(report.id, {
        status: report.status,
        admin_note: noteDrafts[report.id] ?? '',
      });
      await fetchReports(filterStatus);
    } catch (err) {
      alert(err?.message || 'Lưu ghi chú thất bại.');
    }
  };

  const handleDelete = async (reportId) => {
    if (!window.confirm('Bạn có chắc muốn xóa báo cáo này?')) return;
    try {
      await reportApi.removeAdmin(reportId);
      await fetchReports(filterStatus);
    } catch (err) {
      alert(err?.message || 'Xóa báo cáo thất bại.');
    }
  };

  return (
    <div className="report-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Quản lý báo cáo người dùng">
      <div className="report-modal-card admin-wide" onClick={(e) => e.stopPropagation()}>
        <div className="report-modal-header">
          <h2 className="report-modal-title">Quản Lý Báo Cáo &amp; Đề Xuất ({counts.total})</h2>
          <button type="button" className="report-modal-close" onClick={onClose} aria-label="Đóng">
            ✕
          </button>
        </div>

        <div className="admin-reports-toolbar">
          <button
            type="button"
            className={`admin-status-tab ${filterStatus === '' ? 'active' : ''}`}
            onClick={() => setFilterStatus('')}
          >
            Tất cả ({counts.total})
          </button>
          <button
            type="button"
            className={`admin-status-tab ${filterStatus === 'pending' ? 'active' : ''}`}
            onClick={() => setFilterStatus('pending')}
          >
            Chờ xử lý ({counts.pending})
          </button>
          <button
            type="button"
            className={`admin-status-tab ${filterStatus === 'in_progress' ? 'active' : ''}`}
            onClick={() => setFilterStatus('in_progress')}
          >
            Đang làm ({counts.in_progress})
          </button>
          <button
            type="button"
            className={`admin-status-tab ${filterStatus === 'resolved' ? 'active' : ''}`}
            onClick={() => setFilterStatus('resolved')}
          >
            Đã xong ({counts.resolved})
          </button>
          <button
            type="button"
            className={`admin-status-tab ${filterStatus === 'rejected' ? 'active' : ''}`}
            onClick={() => setFilterStatus('rejected')}
          >
            Từ chối ({counts.rejected})
          </button>
        </div>

        {errorMsg && <div className="report-alert-error">⚠️ {errorMsg}</div>}

        {loading ? (
          <p style={{ fontSize: '19px', color: '#94a3b8' }}>Đang tải danh sách...</p>
        ) : reports.length === 0 ? (
          <p style={{ fontSize: '19px', color: '#94a3b8' }}>Không có báo cáo nào trong mục này.</p>
        ) : (
          <div className="admin-reports-list">
            {reports.map((rep) => {
              const imgs = parseImageUrls(rep.image_urls);
              return (
                <article key={rep.id} className="admin-report-item">
                  <div className="admin-report-top">
                    <h3 className="admin-report-title">
                      #{rep.id} — {rep.title}
                    </h3>
                    <div className="admin-report-meta">
                      <span>{CATEGORY_LABELS[rep.category] || rep.category}</span>
                      {rep.page_context && <span>📍 {rep.page_context}</span>}
                      <span>👤 {rep.reporter_name || 'Ẩn danh'}</span>
                      {rep.contact_info && <span>📬 {rep.contact_info}</span>}
                      <span>🕒 {new Date(rep.created_at).toLocaleString('vi-VN')}</span>
                    </div>
                  </div>

                  <p className="admin-report-desc">{rep.description}</p>

                  {imgs.length > 0 && (
                    <div className="report-thumbnails">
                      {imgs.map((url, idx) => (
                        <a
                          key={`${url}-${idx}`}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="report-thumb-item"
                          title="Mở ảnh kích thước đầy đủ"
                        >
                          <img src={url} alt={`Đính kèm ${idx + 1}`} className="report-thumb-img" />
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="admin-report-controls">
                    <select
                      className="report-select admin-report-status-select"
                      value={rep.status}
                      onChange={(e) => handleUpdateStatus(rep.id, e.target.value)}
                      aria-label="Trạng thái"
                    >
                      {Object.entries(STATUS_LABELS).map(([val, text]) => (
                        <option key={val} value={val}>
                          {text}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      className="report-input admin-report-note-input"
                      value={noteDrafts[rep.id] ?? ''}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [rep.id]: e.target.value }))
                      }
                      placeholder="Ghi chú xử lý của Admin..."
                    />

                    <button
                      type="button"
                      className="report-btn-submit"
                      style={{ padding: '6px 14px', fontSize: '17px' }}
                      onClick={() => handleSaveNote(rep)}
                    >
                      Lưu ghi chú
                    </button>

                    <button
                      type="button"
                      className="admin-report-del-btn"
                      onClick={() => handleDelete(rep.id)}
                    >
                      Xóa
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

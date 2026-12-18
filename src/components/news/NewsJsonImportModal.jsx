import { useState } from 'react';
import { api } from '../../api/client';
import { GAME_NEWS_JSON } from '../../data/newsData';
import '../character/CharacterDetailView.css';

// Modal nhập patch notes từ file JSON (database/data/game_news.json).
// Bước 1 chọn nguồn (dữ liệu có sẵn trong web hoặc file) -> Bước 2 chạy thử (server trả kế hoạch) -> Ghi vào CSDL.
export default function NewsJsonImportModal({ isOpen, onClose, onSuccess }) {
  const [sourceName, setSourceName] = useState('');
  const [data, setData] = useState(null);
  const [replace, setReplace] = useState(false);
  const [plan, setPlan] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [doneMessage, setDoneMessage] = useState('');

  if (!isOpen) return null;

  const resetAll = () => {
    setSourceName('');
    setData(null);
    setPlan(null);
    setErrorMessage('');
    setDoneMessage('');
  };

  const handleClose = () => {
    if (isProcessing) return;
    resetAll();
    onClose();
  };

  const useBundled = () => {
    setErrorMessage('');
    setPlan(null);
    setSourceName('game_news.json (có sẵn trong web)');
    setData(GAME_NEWS_JSON);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage('');
    setPlan(null);
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed?.patches)) throw new Error('thiếu danh sách "patches"');
      setSourceName(file.name);
      setData(parsed);
    } catch (err) {
      setSourceName('');
      setData(null);
      setErrorMessage(`File không hợp lệ: ${err.message}`);
    }
  };

  const patches = data?.patches || [];
  const majorCount = patches.filter((p) => Number(p.is_major)).length;

  const handleDryRun = async () => {
    setIsProcessing(true);
    setErrorMessage('');
    try {
      setPlan(await api.importNews({ data, apply: false, replace }));
    } catch (err) {
      setErrorMessage('Lỗi khi chạy thử: ' + (err.message || 'Vui lòng thử lại.'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApply = async () => {
    const t = plan.totals;
    const confirmText = `Ghi vào CSDL: ${t.created} bản mới, ${t.updated} cập nhật`
      + `${replace ? `, xóa ${t.stale} bản không có trong file` : ''}. Tiếp tục?`;
    if (!window.confirm(confirmText)) return;
    setIsProcessing(true);
    setErrorMessage('');
    try {
      const res = await api.importNews({ data, apply: true, replace });
      setDoneMessage(res.message || 'Đã nhập xong.');
      setPlan(null);
      if (onSuccess) onSuccess(res);
    } catch (err) {
      setErrorMessage('Lỗi khi ghi vào CSDL (không có thay đổi nào được lưu): ' + (err.message || 'Vui lòng thử lại.'));
    } finally {
      setIsProcessing(false);
    }
  };

  const renderList = (title, items, render) => items.length > 0 && (
    <details className="figma-json-import-char">
      <summary><strong>{title}</strong> <span className="figma-json-import-counts">{items.length}</span></summary>
      <ul className="figma-json-import-changes">
        {items.map((item, i) => <li key={i}>{render(item)}</li>)}
      </ul>
    </details>
  );

  return (
    <div className="figma-detail-modal-overlay" onClick={handleClose}>
      <div
        className="figma-mizuumi-modal-container"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Nhập patch notes từ file JSON"
      >
        <div className="figma-mizuumi-modal-header">
          <div className="figma-mizuumi-modal-title-wrap">
            <h2 className="figma-mizuumi-modal-title">📦 Nhập Patch Notes từ file JSON</h2>
            {sourceName && (
              <span className="figma-mizuumi-modal-char-badge">
                Nguồn: <strong>{sourceName}</strong>
              </span>
            )}
          </div>
          <button type="button" className="figma-mizuumi-modal-close" onClick={handleClose} aria-label="Đóng modal">
            &times;
          </button>
        </div>

        {errorMessage && (
          <div className="figma-mizuumi-error-alert" role="alert">
            <span>⚠️ {errorMessage}</span>
          </div>
        )}

        {doneMessage ? (
          <div className="figma-mizuumi-step-content">
            <div className="figma-mizuumi-guide-box">
              <p className="figma-mizuumi-guide-text">✅ {doneMessage}</p>
            </div>
            <div className="figma-mizuumi-modal-actions">
              <button type="button" className="figma-mizuumi-btn-primary" onClick={handleClose}>
                Đóng
              </button>
            </div>
          </div>
        ) : !plan ? (
          <div className="figma-mizuumi-step-content">
            <div className="figma-mizuumi-guide-box">
              <p className="figma-mizuumi-guide-text">
                💡 <strong>Hướng dẫn:</strong> dùng danh sách patch notes có sẵn trong web, hoặc chọn file
                {' '}<code>database/data/game_news.json</code> (sinh bởi <code>database/tools/extract_steam_news.js</code>
                {' '}từ thông báo chính thức trên Steam, nội dung là tóm tắt tiếng Việt kèm link bài gốc). Hệ thống
                {' '}<strong>chạy thử</strong> trước, chưa ghi gì cho tới khi bạn bấm lưu. Bản đã có được nhận ra qua link
                {' '}bài gốc nên nhập lại nhiều lần không bị trùng.
              </p>
            </div>

            <div className="figma-mizuumi-modal-actions" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className="figma-mizuumi-btn-primary" onClick={useBundled} disabled={isProcessing}>
                📚 Dùng dữ liệu có sẵn ({GAME_NEWS_JSON.patches.length} bản)
              </button>
              <label className="figma-json-import-file">
                <input type="file" accept=".json,application/json" onChange={handleFileChange} disabled={isProcessing} />
                <span>📂 Chọn file JSON</span>
              </label>
            </div>

            {data && (
              <div className="figma-mizuumi-stats-badges">
                <span className="figma-mizuumi-stat-pill total">Tổng: <strong>{patches.length}</strong></span>
                <span className="figma-mizuumi-stat-pill total">Bản lớn: <strong>{majorCount}</strong></span>
                {patches[0]?.version && (
                  <span className="figma-mizuumi-stat-pill unchanged">Mới nhất: <strong>{patches[0].version}</strong></span>
                )}
                {data.generatedAt && (
                  <span className="figma-mizuumi-stat-pill unchanged">
                    Tạo lúc: <strong>{new Date(data.generatedAt).toLocaleString('vi-VN')}</strong>
                  </span>
                )}
              </div>
            )}

            <label className="figma-json-import-option">
              <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} disabled={isProcessing} />
              Xóa các bản trong CSDL không có trong file (vd tin cũ nhập tay)
            </label>

            <div className="figma-mizuumi-modal-actions">
              <button type="button" className="btn-cancel-action" onClick={handleClose} disabled={isProcessing}>
                Hủy
              </button>
              <button type="button" className="figma-mizuumi-btn-primary" onClick={handleDryRun} disabled={isProcessing || !data}>
                {isProcessing ? 'Đang chạy thử...' : '⚡ Chạy thử'}
              </button>
            </div>
          </div>
        ) : (
          <div className="figma-mizuumi-step-content">
            <div className="figma-mizuumi-summary-bar">
              <div className="figma-mizuumi-stats-badges">
                <span className="figma-mizuumi-stat-pill new">Mới: <strong>{plan.totals.created}</strong></span>
                <span className="figma-mizuumi-stat-pill modified">Cập nhật: <strong>{plan.totals.updated}</strong></span>
                <span className="figma-mizuumi-stat-pill unchanged">Không đổi: <strong>{plan.totals.unchanged}</strong></span>
                <span className="figma-mizuumi-stat-pill total">
                  Không có trong file: <strong>{plan.totals.stale}</strong>{plan.replace ? ' (sẽ xóa)' : ''}
                </span>
              </div>
            </div>

            <div className="figma-mizuumi-preview-table-wrap">
              {renderList('Bản mới', plan.created, (s) => s)}
              {renderList('Cập nhật', plan.updated, (s) => s)}
              {renderList(plan.replace ? 'Sẽ xóa' : 'Không có trong file (giữ nguyên)', plan.stale,
                (s) => `#${s.id} ${s.version} — ${s.title}`)}
            </div>

            <div className="figma-mizuumi-modal-actions">
              <button type="button" className="btn-cancel-action" onClick={() => setPlan(null)} disabled={isProcessing}>
                ⬅ Quay lại
              </button>
              <button
                type="button"
                className="figma-mizuumi-btn-primary"
                onClick={handleApply}
                disabled={isProcessing || (!plan.totals.created && !plan.totals.updated && !(plan.replace && plan.totals.stale))}
              >
                {isProcessing ? 'Đang ghi vào CSDL...' : '💾 Ghi vào Database'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

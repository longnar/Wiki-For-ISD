import { useState } from 'react';
import { api } from '../../api/client';
import { GLOSSARY_ADDITIONS_JSON } from '../../data/glossaryData';
import { buildGlossaryPlan, applyGlossaryOps, parseGlossaryTerms } from './glossaryImportPlan';
import '../character/CharacterDetailView.css';

// Modal nhập thuật ngữ Glossary từ file JSON (database/data/glossary_additions.json).
// Chọn nguồn -> Chạy thử (so với Glossary hiện có, chưa ghi gì) -> Ghi lần lượt qua API thêm thuật ngữ.
// Chỉ thêm thuật ngữ chưa có; thuật ngữ trùng tên giữ nguyên định nghĩa đang có.

function describeError(err) {
  const msg = err?.message || '';
  if (err instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(msg)) {
    return 'Không kết nối được máy chủ (backend có thể đang khởi động lại, chờ khoảng 1 phút rồi thử lại).';
  }
  return msg || 'Vui lòng thử lại.';
}

export default function GlossaryJsonImportModal({ isOpen, onClose, onSuccess }) {
  const [sourceName, setSourceName] = useState('');
  const [data, setData] = useState(null);
  const [plan, setPlan] = useState(null);
  const [existing, setExisting] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [doneMessage, setDoneMessage] = useState('');
  const [progress, setProgress] = useState(null);

  if (!isOpen) return null;

  const resetAll = () => {
    setSourceName('');
    setData(null);
    setPlan(null);
    setErrorMessage('');
    setDoneMessage('');
    setProgress(null);
  };

  const handleClose = () => {
    if (isProcessing) return;
    resetAll();
    onClose();
  };

  const useBundled = () => {
    setErrorMessage('');
    setPlan(null);
    setSourceName('glossary_additions.json (có sẵn trong web)');
    setData(GLOSSARY_ADDITIONS_JSON);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage('');
    setPlan(null);
    try {
      const parsed = JSON.parse(await file.text());
      parseGlossaryTerms(parsed);
      setSourceName(file.name);
      setData(parsed);
    } catch (err) {
      setSourceName('');
      setData(null);
      setErrorMessage(`File không hợp lệ: ${err.message}`);
    }
  };

  let termCount = 0;
  try {
    termCount = data ? parseGlossaryTerms(data).length : 0;
  } catch {
    termCount = 0;
  }

  const handleDryRun = async () => {
    setIsProcessing(true);
    setErrorMessage('');
    try {
      const list = await api.getGlossaries();
      const current = Array.isArray(list) ? list : [];
      setExisting(current);
      setPlan(buildGlossaryPlan(data, current));
    } catch (err) {
      setErrorMessage('Lỗi khi chạy thử: ' + describeError(err));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApply = async () => {
    if (!window.confirm(`Thêm ${plan.totals.created} thuật ngữ mới vào Glossary. Tiếp tục?`)) return;
    setIsProcessing(true);
    setErrorMessage('');
    setProgress({ done: 0, total: plan.ops.length });
    const res = await applyGlossaryOps(plan.ops, existing, api, (done, total) => setProgress({ done, total }));
    setIsProcessing(false);
    setProgress(null);
    setPlan(null);
    if (res.failure) {
      setErrorMessage(`Đã thêm ${res.done}/${res.total} thuật ngữ rồi dừng ở "${res.failedTerm}": ${describeError(res.failure)}`
        + ' Bấm "Chạy thử" lại để làm tiếp phần còn thiếu.');
    } else {
      setDoneMessage(`Đã thêm ${res.done} thuật ngữ mới vào Glossary.`);
    }
    if (res.done > 0 && onSuccess) onSuccess(res);
  };

  const renderList = (title, items) => items.length > 0 && (
    <details className="figma-json-import-char">
      <summary><strong>{title}</strong> <span className="figma-json-import-counts">{items.length}</span></summary>
      <ul className="figma-json-import-changes">
        {items.map((item, i) => <li key={i}>{item}</li>)}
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
        aria-label="Nhập thuật ngữ Glossary từ file JSON"
      >
        <div className="figma-mizuumi-modal-header">
          <div className="figma-mizuumi-modal-title-wrap">
            <h2 className="figma-mizuumi-modal-title">📦 Nhập thuật ngữ Glossary từ file JSON</h2>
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
                💡 <strong>Hướng dẫn:</strong> dùng danh sách thuật ngữ bổ sung có sẵn trong web (các thuật ngữ xuất hiện
                {' '}trong News, Collab và frame data nhưng Glossary chưa có), hoặc chọn file JSON dạng
                {' '}<code>{'{ "terms": [{ "term", "level", "parent_term", "definition" }] }'}</code>. Hệ thống
                {' '}<strong>chạy thử</strong> trước, chưa ghi gì cho tới khi bạn bấm lưu. Thuật ngữ đã có (trùng tên)
                {' '}được giữ nguyên, nên nhập lại nhiều lần không bị trùng.
              </p>
            </div>

            <div className="figma-mizuumi-modal-actions" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className="figma-mizuumi-btn-primary" onClick={useBundled} disabled={isProcessing}>
                📚 Dùng dữ liệu có sẵn ({GLOSSARY_ADDITIONS_JSON.terms.length} thuật ngữ)
              </button>
              <label className="figma-json-import-file">
                <input type="file" accept=".json,application/json" onChange={handleFileChange} disabled={isProcessing} />
                <span>📂 Chọn file JSON</span>
              </label>
            </div>

            {data && (
              <div className="figma-mizuumi-stats-badges">
                <span className="figma-mizuumi-stat-pill total">Thuật ngữ trong file: <strong>{termCount}</strong></span>
              </div>
            )}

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
                <span className="figma-mizuumi-stat-pill unchanged">Đã có (giữ nguyên): <strong>{plan.totals.unchanged}</strong></span>
              </div>
            </div>

            {plan.warnings.length > 0 && (
              <div className="figma-mizuumi-guide-box">
                {plan.warnings.map((w, i) => (
                  <p key={i} className="figma-mizuumi-guide-text">ℹ️ {w}</p>
                ))}
              </div>
            )}

            <div className="figma-mizuumi-preview-table-wrap">
              {renderList('Thuật ngữ mới', plan.created)}
              {renderList('Đã có trong Glossary (giữ nguyên)', plan.unchanged)}
            </div>

            <div className="figma-mizuumi-modal-actions">
              <button type="button" className="btn-cancel-action" onClick={() => setPlan(null)} disabled={isProcessing}>
                ⬅ Quay lại
              </button>
              <button
                type="button"
                className="figma-mizuumi-btn-primary"
                onClick={handleApply}
                disabled={isProcessing || !plan.totals.created}
              >
                {isProcessing
                  ? (progress ? `Đang ghi ${progress.done}/${progress.total}...` : 'Đang ghi vào CSDL...')
                  : '💾 Ghi vào Database'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

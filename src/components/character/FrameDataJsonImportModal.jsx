import { useState } from 'react';
import { characterApi } from '../../api/character.api';

const CHANGE_LABEL = {
  insert: { text: 'Mới', cls: 'new' },
  update: { text: 'Cập nhật', cls: 'modified' },
  stale: { text: 'Không có trong game', cls: 'unchanged' },
  delete: { text: 'Xóa', cls: 'deleted' },
};

// Modal nhập frame data từ file JSON trích từ game (database/data/game_framedata.json).
// Bước 1 chọn file -> Bước 2 chạy thử (server trả kế hoạch thay đổi) -> Ghi vào CSDL.
export default function FrameDataJsonImportModal({ isOpen, onClose, onSuccess }) {
  const [fileName, setFileName] = useState('');
  const [data, setData] = useState(null);
  const [replace, setReplace] = useState(false);
  const [plan, setPlan] = useState(null);
  const [selectedKeys, setSelectedKeys] = useState(new Set());
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [doneMessage, setDoneMessage] = useState('');

  if (!isOpen) return null;

  const resetAll = () => {
    setFileName('');
    setData(null);
    setPlan(null);
    setSelectedKeys(new Set());
    setErrorMessage('');
    setDoneMessage('');
  };

  const handleClose = () => {
    if (isProcessing) return;
    resetAll();
    onClose();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage('');
    setPlan(null);
    setDoneMessage('');
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed?.characters || typeof parsed.characters !== 'object') {
        throw new Error('thiếu trường "characters"');
      }
      setFileName(file.name);
      setData(parsed);
    } catch (err) {
      setFileName('');
      setData(null);
      setErrorMessage(`File không hợp lệ: ${err.message}`);
    }
  };

  const characterKeys = data ? Object.keys(data.characters) : [];
  const totalMoves = data
    ? Object.values(data.characters).reduce((n, c) => n + (Array.isArray(c?.moves) ? c.moves.length : 0), 0)
    : 0;

  // Bước 2: chạy thử trên server, chưa ghi gì
  const handleDryRun = async () => {
    setIsProcessing(true);
    setErrorMessage('');
    try {
      const res = await characterApi.importFrameData({ data, apply: false, replace });
      setPlan(res);
      // mặc định chọn các nhân vật tìm thấy trong DB và có thay đổi
      setSelectedKeys(new Set(
        res.characters
          .filter((c) => c.characterId != null && (c.inserted || c.updated || c.deleted))
          .map((c) => c.key),
      ));
    } catch (err) {
      setErrorMessage('Lỗi khi chạy thử: ' + (err.message || 'Vui lòng thử lại.'));
    } finally {
      setIsProcessing(false);
    }
  };

  const toggleKey = (key) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectedTotals = plan
    ? plan.characters
      .filter((c) => selectedKeys.has(c.key))
      .reduce((t, c) => ({ inserted: t.inserted + c.inserted, updated: t.updated + c.updated, deleted: t.deleted + c.deleted }),
        { inserted: 0, updated: 0, deleted: 0 })
    : null;

  // Bước 3: ghi thật các nhân vật đã chọn
  const handleApply = async () => {
    if (!selectedKeys.size) return;
    const confirmText = `Ghi vào CSDL cho ${selectedKeys.size} nhân vật: `
      + `${selectedTotals.inserted} đòn mới, ${selectedTotals.updated} cập nhật`
      + `${replace ? `, ${selectedTotals.deleted} xóa` : ''}. Tiếp tục?`;
    if (!window.confirm(confirmText)) return;

    setIsProcessing(true);
    setErrorMessage('');
    try {
      const res = await characterApi.importFrameData({ data, apply: true, replace, only: [...selectedKeys] });
      setDoneMessage(res.message || 'Đã nhập xong.');
      setPlan(null);
      if (onSuccess) onSuccess(res);
    } catch (err) {
      setErrorMessage('Lỗi khi ghi vào CSDL (không có thay đổi nào được lưu): ' + (err.message || 'Vui lòng thử lại.'));
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="figma-detail-modal-overlay" onClick={handleClose}>
      <div
        className="figma-mizuumi-modal-container"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Nhập frame data từ file JSON"
      >
        <div className="figma-mizuumi-modal-header">
          <div className="figma-mizuumi-modal-title-wrap">
            <h2 className="figma-mizuumi-modal-title">📦 Nhập Frame Data từ file JSON</h2>
            {fileName && (
              <span className="figma-mizuumi-modal-char-badge">
                File: <strong>{fileName}</strong>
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
              <button type="button" className="btn-cancel-action" onClick={resetAll}>
                Nhập file khác
              </button>
              <button type="button" className="figma-mizuumi-btn-primary" onClick={handleClose}>
                Đóng
              </button>
            </div>
          </div>
        ) : !plan ? (
          /* BƯỚC 1: CHỌN FILE JSON */
          <div className="figma-mizuumi-step-content">
            <div className="figma-mizuumi-guide-box">
              <p className="figma-mizuumi-guide-text">
                💡 <strong>Hướng dẫn:</strong> chọn file <code>database/data/game_framedata.json</code> (sinh bởi
                {' '}<code>database/tools/extract_game_framedata.js</code>). Hệ thống sẽ <strong>chạy thử</strong> trước để
                bạn xem đòn nào được thêm/cập nhật, chưa ghi gì cho tới khi bạn bấm lưu. Ảnh hitbox và mô tả đã có được giữ nguyên.
              </p>
            </div>

            <label className="figma-json-import-file">
              <input type="file" accept=".json,application/json" onChange={handleFileChange} disabled={isProcessing} />
              <span>{fileName ? '📄 Chọn file khác' : '📂 Chọn file JSON'}</span>
            </label>

            {data && (
              <div className="figma-mizuumi-stats-badges">
                <span className="figma-mizuumi-stat-pill total">Nhân vật: <strong>{characterKeys.length}</strong></span>
                <span className="figma-mizuumi-stat-pill total">Tổng đòn: <strong>{totalMoves}</strong></span>
                {data.version && <span className="figma-mizuumi-stat-pill unchanged">Phiên bản game: <strong>{data.version}</strong></span>}
                {data.generatedAt && (
                  <span className="figma-mizuumi-stat-pill unchanged">
                    Tạo lúc: <strong>{new Date(data.generatedAt).toLocaleString('vi-VN')}</strong>
                  </span>
                )}
              </div>
            )}

            <label className="figma-json-import-option">
              <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} disabled={isProcessing} />
              Xóa các đòn trong CSDL không có trong file (đòn đã gắn ảnh hitbox vẫn được giữ)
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
          /* BƯỚC 2: XEM KẾ HOẠCH & CHỌN NHÂN VẬT */
          <div className="figma-mizuumi-step-content">
            <div className="figma-mizuumi-summary-bar">
              <div className="figma-mizuumi-stats-badges">
                <span className="figma-mizuumi-stat-pill new">Mới: <strong>{plan.totals.inserted}</strong></span>
                <span className="figma-mizuumi-stat-pill modified">Cập nhật: <strong>{plan.totals.updated}</strong></span>
                <span className="figma-mizuumi-stat-pill unchanged">Không đổi: <strong>{plan.totals.unchanged}</strong></span>
                <span className="figma-mizuumi-stat-pill total">
                  Không có trong game: <strong>{plan.totals.stale}</strong>{plan.replace ? ` (xóa ${plan.totals.deleted})` : ''}
                </span>
              </div>
              <div className="figma-mizuumi-quick-selects">
                <button
                  type="button"
                  className="figma-mizuumi-btn-sm"
                  onClick={() => setSelectedKeys(new Set(plan.characters.filter((c) => c.characterId != null).map((c) => c.key)))}
                >
                  Chọn tất cả
                </button>
                <button type="button" className="figma-mizuumi-btn-sm" onClick={() => setSelectedKeys(new Set())}>
                  Bỏ chọn tất cả
                </button>
              </div>
            </div>

            <div className="figma-mizuumi-preview-table-wrap">
              {plan.characters.map((c) => {
                const notFound = c.characterId == null;
                return (
                  <details key={c.key} className="figma-json-import-char">
                    <summary>
                      <input
                        type="checkbox"
                        checked={selectedKeys.has(c.key)}
                        disabled={notFound}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleKey(c.key)}
                        aria-label={`Chọn ${c.key}`}
                      />
                      <strong>{c.characterName || c.key}</strong>
                      {notFound ? (
                        <span className="figma-mizuumi-badge-status deleted">Không tìm thấy nhân vật trong CSDL</span>
                      ) : (
                        <span className="figma-json-import-counts">
                          +{c.inserted} mới · ~{c.updated} cập nhật · {c.unchanged} không đổi
                          {c.stale ? ` · ${c.stale} không có trong game` : ''}
                        </span>
                      )}
                    </summary>
                    {c.changes.length > 0 && (
                      <ul className="figma-json-import-changes">
                        {c.changes.map((ch, i) => (
                          <li key={i}>
                            <span className={`figma-mizuumi-badge-status ${CHANGE_LABEL[ch.type]?.cls || ''}`}>
                              {CHANGE_LABEL[ch.type]?.text || ch.type}
                            </span>
                            <strong>{ch.move}</strong>
                            <span>{ch.detail}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </details>
                );
              })}
            </div>

            <div className="figma-mizuumi-modal-actions">
              <button type="button" className="btn-cancel-action" onClick={() => setPlan(null)} disabled={isProcessing}>
                ⬅ Quay lại
              </button>
              <button
                type="button"
                className="figma-mizuumi-btn-primary"
                onClick={handleApply}
                disabled={isProcessing || selectedKeys.size === 0}
              >
                {isProcessing
                  ? 'Đang ghi vào CSDL...'
                  : `💾 Ghi ${selectedKeys.size} nhân vật vào Database`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

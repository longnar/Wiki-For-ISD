import { useState } from 'react';
import { characterApi } from '../../api/character.api';
import characterProfiles from '../../../database/data/character_profiles_vi.json';
import './CharacterDetailView.css';

// Modal nhập thông tin nhân vật (loại, độ khó, ngày debut, mô tả) từ database/data/character_profiles_vi.json.
// Chạy thử: so với DB (khớp theo id, không thì theo tên) -> liệt kê trường sẽ đổi -> ghi lần lượt qua
// PUT /api/admin/characters/:id. Chỉ gửi trường thay đổi nên ảnh và frame data giữ nguyên.

const FIELDS = [
  { key: 'type', label: 'loại' },
  { key: 'difficulty', label: 'độ khó' },
  { key: 'debut_date', label: 'ngày debut' },
  { key: 'description', label: 'mô tả' },
];

const normalize = (key, value) => {
  if (value === undefined || value === null) return '';
  if (key === 'difficulty') return String(Number(value) || '');
  if (key === 'debut_date') return String(value).slice(0, 10);
  return String(value).trim();
};

function readProfiles(data) {
  const raw = data?.characters;
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.values(raw) : null;
  if (!list || list.length === 0) throw new Error('File JSON không có danh sách "characters".');
  return list;
}

function buildPlan(profiles, dbCharacters) {
  const changes = [];
  const missing = [];
  let unchanged = 0;
  for (const p of profiles) {
    const db = dbCharacters.find((c) => Number(c.id) === Number(p.id))
      ?? dbCharacters.find((c) => String(c.name || '').toLowerCase() === String(p.name || '').toLowerCase());
    if (!db) {
      missing.push(p.name || `#${p.id}`);
      continue;
    }
    const fields = FIELDS.filter(({ key }) => p[key] !== undefined && normalize(key, p[key]) !== normalize(key, db[key]));
    if (fields.length === 0) {
      unchanged += 1;
      continue;
    }
    const values = {};
    fields.forEach(({ key }) => { values[key] = normalize(key, p[key]); });
    changes.push({ id: db.id, name: db.name, labels: fields.map((f) => f.label), values });
  }
  return { changes, missing, unchanged };
}

export default function CharacterProfileImportModal({ isOpen, onClose, onSuccess }) {
  const [sourceName, setSourceName] = useState('');
  const [data, setData] = useState(null);
  const [plan, setPlan] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [doneMessage, setDoneMessage] = useState('');

  if (!isOpen) return null;

  const handleClose = () => {
    if (isProcessing) return;
    setSourceName('');
    setData(null);
    setPlan(null);
    setProgress(null);
    setErrorMessage('');
    setDoneMessage('');
    onClose();
  };

  const useBundled = () => {
    setErrorMessage('');
    setPlan(null);
    setSourceName('character_profiles_vi.json (có sẵn trong web)');
    setData(characterProfiles);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage('');
    setPlan(null);
    try {
      const parsed = JSON.parse(await file.text());
      readProfiles(parsed);
      setSourceName(file.name);
      setData(parsed);
    } catch (err) {
      setSourceName('');
      setData(null);
      setErrorMessage(`File không hợp lệ: ${err.message}`);
    }
  };

  const handleDryRun = async () => {
    setIsProcessing(true);
    setErrorMessage('');
    try {
      const db = await characterApi.list();
      setPlan(buildPlan(readProfiles(data), Array.isArray(db) ? db : []));
    } catch (err) {
      setErrorMessage('Lỗi khi chạy thử: ' + (err.message || 'Vui lòng thử lại.'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApply = async () => {
    if (!window.confirm(`Cập nhật thông tin ${plan.changes.length} nhân vật vào CSDL. Tiếp tục?`)) return;
    setIsProcessing(true);
    setErrorMessage('');
    let done = 0;
    try {
      for (const ch of plan.changes) {
        const form = new FormData();
        Object.entries(ch.values).forEach(([k, v]) => form.append(k, v));
        await characterApi.update(ch.id, form);
        done += 1;
        setProgress({ done, total: plan.changes.length });
      }
      setDoneMessage(`Đã cập nhật ${done} nhân vật.`);
      setPlan(null);
    } catch (err) {
      setErrorMessage(`Đã cập nhật ${done}/${plan.changes.length} nhân vật rồi dừng vì lỗi: ${err.message || 'không rõ'}.`
        + ' Bấm "Chạy thử" lại để làm tiếp phần còn thiếu.');
      setPlan(null);
    } finally {
      setIsProcessing(false);
      setProgress(null);
      if (done > 0 && onSuccess) onSuccess();
    }
  };

  const profileCount = data ? (() => { try { return readProfiles(data).length; } catch { return 0; } })() : 0;

  return (
    <div className="figma-detail-modal-overlay" onClick={handleClose}>
      <div
        className="figma-mizuumi-modal-container"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Nhập thông tin nhân vật từ file JSON"
      >
        <div className="figma-mizuumi-modal-header">
          <div className="figma-mizuumi-modal-title-wrap">
            <h2 className="figma-mizuumi-modal-title">Nhập thông tin nhân vật</h2>
            {sourceName && (
              <span className="figma-mizuumi-modal-char-badge">
                Nguồn: <strong>{sourceName}</strong>
              </span>
            )}
          </div>
          <button type="button" className="figma-mizuumi-modal-close" onClick={handleClose} aria-label="Đóng">
            &times;
          </button>
        </div>

        {errorMessage && (
          <div className="figma-mizuumi-error-alert" role="alert">
            <span>{errorMessage}</span>
          </div>
        )}

        {doneMessage ? (
          <div className="figma-mizuumi-step-content">
            <div className="figma-mizuumi-guide-box">
              <p className="figma-mizuumi-guide-text">{doneMessage}</p>
            </div>
            <div className="figma-mizuumi-modal-actions">
              <button type="button" className="figma-mizuumi-btn-primary" onClick={handleClose}>Đóng</button>
            </div>
          </div>
        ) : !plan ? (
          <div className="figma-mizuumi-step-content">
            <div className="figma-mizuumi-guide-box">
              <p className="figma-mizuumi-guide-text">
                Cập nhật loại, độ khó, ngày debut và mô tả của các nhân vật theo file
                {' '}<code>database/data/character_profiles_vi.json</code>. Chạy thử trước để xem nhân vật nào đổi gì;
                {' '}ảnh và frame data không bị đụng tới.
              </p>
            </div>

            <div className="figma-mizuumi-modal-actions" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className="figma-mizuumi-btn-primary" onClick={useBundled} disabled={isProcessing}>
                Dùng dữ liệu có sẵn ({readProfiles(characterProfiles).length} nhân vật)
              </button>
              <label className="figma-json-import-file">
                <input type="file" accept=".json,application/json" onChange={handleFileChange} disabled={isProcessing} />
                <span>Chọn file JSON</span>
              </label>
            </div>

            {data && (
              <div className="figma-mizuumi-stats-badges">
                <span className="figma-mizuumi-stat-pill total">Trong file: <strong>{profileCount}</strong></span>
              </div>
            )}

            <div className="figma-mizuumi-modal-actions">
              <button type="button" className="btn-cancel-action" onClick={handleClose} disabled={isProcessing}>Hủy</button>
              <button type="button" className="figma-mizuumi-btn-primary" onClick={handleDryRun} disabled={isProcessing || !data}>
                {isProcessing ? 'Đang chạy thử...' : 'Chạy thử'}
              </button>
            </div>
          </div>
        ) : (
          <div className="figma-mizuumi-step-content">
            <div className="figma-mizuumi-summary-bar">
              <div className="figma-mizuumi-stats-badges">
                <span className="figma-mizuumi-stat-pill modified">Sẽ cập nhật: <strong>{plan.changes.length}</strong></span>
                <span className="figma-mizuumi-stat-pill unchanged">Không đổi: <strong>{plan.unchanged}</strong></span>
                {plan.missing.length > 0 && (
                  <span className="figma-mizuumi-stat-pill total">Không có trong CSDL: <strong>{plan.missing.length}</strong></span>
                )}
              </div>
            </div>

            <div className="figma-mizuumi-preview-table-wrap">
              {plan.changes.length > 0 && (
                <ul className="figma-json-import-changes">
                  {plan.changes.map((ch) => (
                    <li key={ch.id}><strong>{ch.name}</strong>: {ch.labels.join(', ')}</li>
                  ))}
                </ul>
              )}
              {plan.missing.length > 0 && (
                <p className="figma-mizuumi-guide-text">Bỏ qua (chưa có trong CSDL): {plan.missing.join(', ')}</p>
              )}
            </div>

            <div className="figma-mizuumi-modal-actions">
              <button type="button" className="btn-cancel-action" onClick={() => setPlan(null)} disabled={isProcessing}>
                Quay lại
              </button>
              <button
                type="button"
                className="figma-mizuumi-btn-primary"
                onClick={handleApply}
                disabled={isProcessing || plan.changes.length === 0}
              >
                {isProcessing
                  ? (progress ? `Đang ghi ${progress.done}/${progress.total}...` : 'Đang ghi...')
                  : 'Ghi vào Database'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

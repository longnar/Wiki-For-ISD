import { useState } from 'react';
import { characterApi } from '../../api/character.api';
import characterProfiles from '../../../database/data/character_profiles_vi.json';
import gameCharacterStats from '../../../database/data/game_character_stats.json';
import { BASE_STAT_FIELDS, toBaseStats } from '../../data/gameCharacterStats';
import './CharacterDetailView.css';

// Modal nhập JSON cho nhân vật, tự nhận 2 loại file:
// - Thông tin (database/data/character_profiles_vi.json): loại, độ khó, ngày debut, mô tả -> PUT /api/admin/characters/:id
//   (chỉ gửi trường thay đổi nên ảnh và frame data giữ nguyên).
// - Chỉ số cơ bản (database/data/game_character_stats.json, trích từ game): HP, tốc độ đi, nhảy, dash, backdash, reversal
//   -> PUT /api/admin/characters/:id/base-stats. Sửa tay được: chỉ cần ghi trường muốn đổi, theo kiểu file game
//   ({ "characters": { "6": { "name": "Coco", "hp": 1100 } } }) hoặc tên cột DB ({ "name": "Coco", "HP": 1100 }).
// Chạy thử: so với DB (khớp theo id, không thì theo tên) -> liệt kê trường sẽ đổi -> bấm ghi.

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

const STAT_LABELS = { HP: 'HP', WALKSPEED: 'tốc độ đi', JUMP_START_UP: 'nhảy', DASH_START_UP: 'dash', BACKDASH: 'backdash', REVERSAL: 'reversal' };
// tên trường kiểu file game -> cột DB
const GAME_STAT_KEYS = { hp: 'HP', walk_speed: 'WALKSPEED', jump_startup: 'JUMP_START_UP', dash: 'DASH_START_UP', backdash: 'BACKDASH', reversal: 'REVERSAL' };
const NUMERIC_STATS = ['HP', 'WALKSPEED', 'JUMP_START_UP', 'DASH_START_UP', 'BACKDASH'];
const sameStat = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
const showStat = (v) => (v === null || v === undefined || v === '' ? '(trống)' : String(v));

// Chỉ số trong 1 mục của file: chỉ lấy trường có ghi (sửa tay có thể chỉ ghi vài trường)
function readStatEntry(entry) {
  const values = {};
  const fromGame = toBaseStats(entry);
  Object.entries(GAME_STAT_KEYS).forEach(([key, col]) => {
    if (!(key in entry)) return;
    // dash/backdash: file game ghi { frames, ... }, sửa tay có thể ghi thẳng số
    values[col] = (key === 'dash' || key === 'backdash') && typeof entry[key] !== 'object' ? entry[key] : fromGame[col];
  });
  BASE_STAT_FIELDS.forEach((col) => { if (col in entry) values[col] = entry[col]; });
  for (const col of NUMERIC_STATS) {
    if (!(col in values)) continue;
    const n = Number(values[col]);
    if (values[col] === null || values[col] === '' || !Number.isInteger(n)) {
      throw new Error(`${entry.name || 'Một nhân vật'}: ${STAT_LABELS[col]} phải là số nguyên (đang là "${values[col]}").`);
    }
    values[col] = n;
  }
  if ('REVERSAL' in values) values.REVERSAL = values.REVERSAL == null ? '' : String(values.REVERSAL).trim();
  return values;
}

const isStatsData = (list) => list.some((e) => e && typeof e === 'object'
  && (Object.keys(GAME_STAT_KEYS).some((k) => k in e) || BASE_STAT_FIELDS.some((k) => k in e)));

// Khớp tên: "Coco" (file game) với "Kiryu Coco" (DB), "Ina" với "Ninomae Ina'nis"
function findDbCharacter(entry, dbCharacters) {
  const name = String(entry.name || '').toLowerCase().trim();
  if (name) {
    const exact = dbCharacters.find((c) => String(c.name || '').toLowerCase() === name);
    if (exact) return exact;
    const byWord = dbCharacters.filter((c) => String(c.name || '').toLowerCase().split(/\s+/).some((w) => w.startsWith(name)));
    if (byWord.length === 1) return byWord[0];
  }
  return dbCharacters.find((c) => entry.id != null && Number(c.id) === Number(entry.id)) || null;
}

function buildStatsPlan(entries, dbCharacters, dbStatsById) {
  const changes = [];
  const missing = [];
  let unchanged = 0;
  for (const entry of entries) {
    const db = findDbCharacter(entry, dbCharacters);
    if (!db) {
      missing.push(entry.name || `#${entry.id}`);
      continue;
    }
    const values = readStatEntry(entry);
    const dbStats = dbStatsById[db.id] || {};
    const changed = Object.keys(values).filter((k) => !sameStat(values[k], dbStats[k]));
    if (!changed.length) {
      unchanged += 1;
      continue;
    }
    // gửi đủ các cột: cột file không ghi thì giữ số đang có trong DB
    const keep = Object.fromEntries(BASE_STAT_FIELDS.filter((k) => dbStats[k] != null).map((k) => [k, dbStats[k]]));
    changes.push({
      id: db.id,
      name: db.name,
      labels: changed.map((k) => `${STAT_LABELS[k]} ${showStat(dbStats[k])} → ${showStat(values[k])}`),
      values: {},
      stats: { ...keep, ...values },
    });
  }
  return { changes, missing, unchanged };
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
    changes.push({ id: db.id, name: db.name, labels: fields.map((f) => f.label), values, stats: null });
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

  const isStats = data ? (() => { try { return isStatsData(readProfiles(data)); } catch { return false; } })() : false;

  const useBundled = (stats) => {
    setErrorMessage('');
    setPlan(null);
    setSourceName(stats ? 'game_character_stats.json (chỉ số trích từ game, có sẵn trong web)' : 'character_profiles_vi.json (có sẵn trong web)');
    setData(stats ? gameCharacterStats : characterProfiles);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage('');
    setPlan(null);
    try {
      const parsed = JSON.parse(await file.text());
      const list = readProfiles(parsed);
      if (isStatsData(list)) list.forEach(readStatEntry);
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
      const list = Array.isArray(db) ? db : [];
      if (!isStats) {
        setPlan(buildPlan(readProfiles(data), list));
        return;
      }
      // chỉ số cơ bản nằm ở API chi tiết từng nhân vật
      const entries = readProfiles(data);
      const dbStatsById = {};
      for (const entry of entries) {
        const c = findDbCharacter(entry, list);
        if (!c || c.id in dbStatsById) continue;
        const detail = await characterApi.get(c.id);
        dbStatsById[c.id] = detail?.base_stats || detail?.baseStats || null;
      }
      setPlan(buildStatsPlan(entries, list, dbStatsById));
    } catch (err) {
      setErrorMessage('Lỗi khi chạy thử: ' + (err.message || 'Vui lòng thử lại.'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApply = async () => {
    if (!window.confirm(`Cập nhật ${isStats ? 'chỉ số' : 'thông tin'} ${plan.changes.length} nhân vật vào CSDL. Tiếp tục?`)) return;
    setIsProcessing(true);
    setErrorMessage('');
    let done = 0;
    try {
      for (const ch of plan.changes) {
        if (Object.keys(ch.values).length) {
          const form = new FormData();
          Object.entries(ch.values).forEach(([k, v]) => form.append(k, v));
          await characterApi.update(ch.id, form);
        }
        if (ch.stats) await characterApi.saveBaseStats(ch.id, ch.stats);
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
        aria-label="Nhập thông tin / chỉ số nhân vật từ file JSON"
      >
        <div className="figma-mizuumi-modal-header">
          <div className="figma-mizuumi-modal-title-wrap">
            <h2 className="figma-mizuumi-modal-title">Nhập thông tin / chỉ số nhân vật</h2>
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
                <strong>Thông tin</strong> (loại, độ khó, ngày debut, mô tả) theo
                {' '}<code>database/data/character_profiles_vi.json</code>, hoặc <strong>chỉ số cơ bản</strong> (HP, tốc độ đi,
                {' '}nhảy, dash, backdash, reversal) theo <code>database/data/game_character_stats.json</code>. File tự chọn
                {' '}được nhận ra là loại nào; file chỉ số sửa tay chỉ cần ghi trường muốn đổi, ví dụ
                {' '}<code>{'{"characters":[{"name":"Coco","hp":1100,"reversal":"236S (8F)"}]}'}</code>.
                {' '}Chạy thử trước để xem nhân vật nào đổi gì; ảnh và frame data không bị đụng tới.
              </p>
            </div>

            <div className="figma-mizuumi-modal-actions" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className="figma-mizuumi-btn-primary" onClick={() => useBundled(false)} disabled={isProcessing}>
                Thông tin có sẵn ({readProfiles(characterProfiles).length} nhân vật)
              </button>
              <button type="button" className="figma-mizuumi-btn-primary" onClick={() => useBundled(true)} disabled={isProcessing}>
                Chỉ số game có sẵn ({readProfiles(gameCharacterStats).length} nhân vật)
              </button>
              <label className="figma-json-import-file">
                <input type="file" accept=".json,application/json" onChange={handleFileChange} disabled={isProcessing} />
                <span>Chọn file JSON</span>
              </label>
            </div>

            {data && (
              <div className="figma-mizuumi-stats-badges">
                <span className="figma-mizuumi-stat-pill total">Trong file: <strong>{profileCount}</strong></span>
                <span className="figma-mizuumi-stat-pill unchanged">Loại: <strong>{isStats ? 'chỉ số cơ bản' : 'thông tin'}</strong></span>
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

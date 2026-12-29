import { Fragment, useState, useEffect, useMemo, useRef } from 'react';
import GameBackButton from '../GameBackButton';
import { characterApi } from '../../api/character.api';
import { getCharacterArt, getCharacterCutout } from '../../utils/characterAssets';
import { loadGameMoves } from '../../data/gameMoves';
import { findGameStats, toBaseStats } from '../../data/gameCharacterStats';
import selectionPolygon from '../../assets/decorative/selection-polygon.svg';
import MizuumiImportModal from './MizuumiImportModal';
import { getMoveSectionKey, groupMovesBySection } from '../../utils/moveSections';
import { buildGlossaryIndex, findGlossaryTerm, findInvulTerm } from '../../utils/glossaryLinks';
import { GlossaryTermLink, GlossaryText } from '../glossary/GlossaryTermLink';
import './CharacterDetailView.css';

// Chờ backend: thử lại vài lần (đang khởi động hay trả 502), quá REQUEST_TIMEOUT thì báo lỗi kèm nút Thử lại
const RETRY_DELAYS = [0, 3000, 8000];
const REQUEST_TIMEOUT = 90000;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Chỉ số trích từ game, hiện trong lúc chờ database. Nhân vật game chưa có -> rỗng (không bịa số)
const gameStatsOf = (name) => toBaseStats(findGameStats({ name })) || {};

export default function CharacterDetailView({
  character,
  isAuthenticated = false,
  onBack,
  onCharacterUpdated,
  glossaries = [],
  onOpenGlossary
}) {
  // Thuật ngữ có trong Glossary (thuộc tính, kháng đòn, mô tả) được gạch chân và bấm để mở
  const glossaryIndex = useMemo(() => buildGlossaryIndex(glossaries), [glossaries]);
  const linkTerm = (term, label, key) => (
    <GlossaryTermLink key={key} term={term} onOpen={onOpenGlossary}>
      {label}
    </GlossaryTermLink>
  );
  const renderProperty = (p, key) => linkTerm(findGlossaryTerm(glossaryIndex, p), p, key);
  const renderDescription = (text) => <GlossaryText text={text} index={glossaryIndex} onOpen={onOpenGlossary} />;
  const [stats, setStats] = useState(() => gameStatsOf(character?.name));
  const [moves, setMoves] = useState([]);
  // dbStatus: 'loading' (đang hiện dữ liệu trích từ game) | 'ready' (đã có dữ liệu database) | 'error'
  const [dbStatus, setDbStatus] = useState('loading');
  const [isGameMovesLoading, setIsGameMovesLoading] = useState(true);
  // Mỗi lần đổi nhân vật / thử lại là 1 lượt tải mới: kết quả của lượt cũ về muộn thì bỏ
  const loadRef = useRef(0);
  // Chỉ cho admin sửa khi đã có dữ liệu database (dữ liệu trích từ game không có id để sửa/xóa)
  const canEdit = isAuthenticated && dbStatus === 'ready';
  const [isEditingStats, setIsEditingStats] = useState(false);
  const [isEditingStyle, setIsEditingStyle] = useState(false);
  const [characterType, setCharacterType] = useState(character?.type || 'Fighter');
  const [styleInput, setStyleInput] = useState(character?.type || 'Fighter');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState('TABLE'); // 'TABLE' | 'CARDS'

  // Lightbox xem ảnh Hitbox toàn màn hình
  const [activeHitboxModal, setActiveHitboxModal] = useState(null);

  // Hitbox file upload preview state (Admin)
  const [hitboxFile, setHitboxFile] = useState(null);
  const [hitboxPreview, setHitboxPreview] = useState('');

  // Stats edit form
  const [statsForm, setStatsForm] = useState(() => gameStatsOf(character?.name));

  // Move modal state (Admin)
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [editingMove, setEditingMove] = useState(null);
  const [moveForm, setMoveForm] = useState({
    CHAR_MOVE: '',
    move_type: 'normal',
    guard: 'Mid',
    version: '',
    DAMAGE: 500,
    START_UP: 6,
    ACTIVE: 3,
    RECOVERY: 10,
    ADV_ON_BLOCK: -2,
    ADV_ON_HIT: 2,
    INVULNERABILITY: 'None',
    hitbox_url: '',
    hitbox_caption: '',
    properties: '',
    description: ''
  });

  // Ghi chú dash/backdash (khoảng bất tử...) lấy từ file game, DB không lưu -> chỉ hiện khi số frame khớp với game
  const withGameNotes = (next) => {
    const game = toBaseStats(findGameStats({ name: character?.name }));
    if (!game) return next;
    // số khớp game -> ghi chú của game (trừ khi admin tự gõ); số khác game -> bỏ ghi chú game, giữ ghi chú admin gõ
    const note = (frames, gameFrames, current, gameNote) => {
      if (Number(frames) === Number(gameFrames)) return current || gameNote;
      return current === gameNote ? '' : current || '';
    };
    return {
      ...next,
      BACKDASH_NOTE: note(next.BACKDASH, game.BACKDASH, next.BACKDASH_NOTE, game.BACKDASH_NOTE),
      DASH_NOTE: note(next.DASH_START_UP, game.DASH_START_UP, next.DASH_NOTE, game.DASH_NOTE),
    };
  };

  const applyDbData = (data) => {
    const statsRes = data?.base_stats || data?.baseStats;
    if (statsRes) {
      // Số trong DB (admin sửa / nhập JSON) được ưu tiên; cột DB để trống thì giữ số trích từ game
      const filled = Object.fromEntries(Object.entries(statsRes).filter(([, v]) => v !== null && v !== undefined && v !== ''));
      setStats((prev) => withGameNotes({ ...prev, ...filled }));
      setStatsForm((prev) => ({ ...prev, ...filled }));
    }
    setMoves(Array.isArray(data?.moves) ? data.moves : []);
  };

  // Tải lại sau khi admin thêm/sửa/xóa đòn
  const loadDataFromApi = async (charId) => {
    const load = loadRef.current;
    try {
      const data = await characterApi.get(charId);
      if (loadRef.current === load) applyDbData(data);
    } catch (err) {
      console.warn('Could not reload character data:', err);
    }
  };

  // Tải dữ liệu database cho nhân vật đang mở; trả về true khi đã hiện dữ liệu database
  const syncFromDb = async () => {
    loadRef.current += 1;
    const load = loadRef.current;
    if (typeof character?.id !== 'number') {
      setDbStatus('error');
      return false;
    }
    setDbStatus('loading');
    const deadline = performance.now() + REQUEST_TIMEOUT;
    for (const delay of RETRY_DELAYS) {
      if (delay) await wait(delay);
      const left = deadline - performance.now();
      if (loadRef.current !== load || left <= 0) break;
      try {
        const data = await Promise.race([
          characterApi.get(character.id),
          wait(left).then(() => { throw new Error('Máy chủ phản hồi quá lâu.'); }),
        ]);
        if (loadRef.current !== load) return false;
        applyDbData(data);
        setDbStatus('ready');
        return true;
      } catch (err) {
        console.warn('Could not load character data from API:', err);
      }
    }
    if (loadRef.current === load) setDbStatus('error');
    return false;
  };

  // Đổi nhân vật: hiện ngay dữ liệu trích từ game, đồng thời tải database rồi thay vào.
  // Theo id + tên chứ không theo object: danh sách nhân vật tải xong đổi object mới thì không phải tải lại từ đầu.
  useEffect(() => {
    let active = true;
    let dbLoaded = false;
    const gameStats = gameStatsOf(character?.name);
    setStats(gameStats);
    setStatsForm(gameStats);
    setMoves([]);
    setIsEditingStats(false);
    setIsGameMovesLoading(true);

    loadGameMoves(character?.name)
      .then((gameMoves) => { if (active && !dbLoaded) setMoves(gameMoves); })
      .catch((err) => console.warn('Could not load bundled frame data:', err))
      .finally(() => { if (active) setIsGameMovesLoading(false); });
    syncFromDb().then((ok) => { if (ok) dbLoaded = true; });

    return () => {
      active = false;
      loadRef.current += 1;
    };
  }, [character?.id, character?.name]);

  useEffect(() => {
    setCharacterType(character?.type || 'Fighter');
    setStyleInput(character?.type || 'Fighter');
  }, [character?.id, character?.type]);

  // Lưu Phong cách (Style) của nhân vật (Admin)
  const handleSaveStyle = async (e) => {
    e.preventDefault();
    try {
      if (character?.id && typeof character.id === 'number') {
        await characterApi.update(character.id, { type: styleInput });
      }
      setCharacterType(styleInput);
      const updatedChar = { ...character, type: styleInput };
      if (character) character.type = styleInput;
      if (onCharacterUpdated) onCharacterUpdated(updatedChar);
      setIsEditingStyle(false);
    } catch (err) {
      alert('Không thể lưu phong cách: ' + err.message);
    }
  };

  // Lưu thông số cơ bản (Admin)
  const handleSaveStats = async (e) => {
    e.preventDefault();
    try {
      if (character?.id && typeof character.id === 'number') {
        await characterApi.saveBaseStats(character.id, statsForm);
      }
      setStats(withGameNotes({ ...statsForm }));
      if (onCharacterUpdated) onCharacterUpdated({ ...character });
      setIsEditingStats(false);
    } catch (err) {
      alert('Không thể lưu chỉ số: ' + err.message);
    }
  };

  // Đóng modal lightbox khi nhấn phím Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveHitboxModal(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Xử lý chọn tệp ảnh Hitbox từ máy (Admin)
  const handleHitboxFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setHitboxFile(file);
      const previewUrl = URL.createObjectURL(file);
      setHitboxPreview(previewUrl);
    }
  };

  // Xóa ảnh Hitbox đã chọn hoặc đã tải lên
  const handleClearHitboxImage = () => {
    setHitboxFile(null);
    setHitboxPreview('');
    setMoveForm((prev) => ({ ...prev, hitbox_url: '', hitbox_caption: '' }));
  };

  // Mở form thêm đòn đánh
  const handleOpenAddMove = () => {
    setEditingMove(null);
    setHitboxFile(null);
    setHitboxPreview('');
    setMoveForm({
      CHAR_MOVE: '',
      move_type: 'normal',
      guard: 'Mid',
      version: '',
      DAMAGE: 500,
      START_UP: 6,
      ACTIVE: 3,
      RECOVERY: 10,
      ADV_ON_BLOCK: -2,
      ADV_ON_HIT: '+2',
      INVULNERABILITY: 'None',
      hitbox_url: '',
      hitbox_urls: '',
      hitbox_urls_text: '',
      hitbox_caption: '',
      properties: '',
      description: ''
    });
    setIsMoveModalOpen(true);
  };

  // Mở form sửa đòn đánh
  const handleOpenEditMove = (move) => {
    setEditingMove(move);
    setHitboxFile(null);
    setHitboxPreview(move.hitbox_url || '');
    const existingHitboxList = getHitboxList(move);
    setMoveForm({
      CHAR_MOVE: move.CHAR_MOVE || '',
      move_type: move.move_type || 'normal',
      guard: move.guard || 'Mid',
      version: move.version || '',
      DAMAGE: move.DAMAGE ?? 500,
      START_UP: move.START_UP ?? 6,
      ACTIVE: move.ACTIVE ?? 3,
      RECOVERY: move.RECOVERY ?? 10,
      ADV_ON_BLOCK: move.ADV_ON_BLOCK ?? -2,
      ADV_ON_HIT: move.ADV_ON_HIT != null ? String(move.ADV_ON_HIT) : '+2',
      INVULNERABILITY: move.INVULNERABILITY || 'None',
      hitbox_url: move.hitbox_url || '',
      hitbox_urls: move.hitbox_urls || '',
      hitbox_urls_text: existingHitboxList.join(', '),
      hitbox_caption: move.hitbox_caption || '',
      properties: move.properties || '',
      description: move.description || ''
    });
    setIsMoveModalOpen(true);
  };

  // Lưu đòn đánh (Thêm mới hoặc Cập nhật)
  const handleSaveMove = async (e) => {
    e.preventDefault();
    if (!moveForm.CHAR_MOVE.trim()) {
      alert('Vui lòng nhập tên đòn đánh.');
      return;
    }

    const rawHitboxUrls = moveForm.hitbox_urls_text !== undefined 
      ? moveForm.hitbox_urls_text 
      : (moveForm.hitbox_urls ? (Array.isArray(moveForm.hitbox_urls) ? moveForm.hitbox_urls.join(', ') : moveForm.hitbox_urls) : (moveForm.hitbox_url || ''));
    const parsedUrlsArray = String(rawHitboxUrls)
      .split(/[\n,]/)
      .map((u) => u.trim())
      .filter(Boolean);
    const finalPrimaryHitbox = parsedUrlsArray[0] || moveForm.hitbox_url || '';
    const finalHitboxUrlsJson = parsedUrlsArray.length > 0 ? JSON.stringify(parsedUrlsArray) : null;

    const payload = {
      ...moveForm,
      CHAR_NAME: character?.name || 'Fighter',
      // damage dạng chữ kiểu Mizuumi: "140(40, 100)", "20x3"
      DAMAGE: String(moveForm.DAMAGE ?? '').trim() || null,
      START_UP: parseInt(moveForm.START_UP) || 0,
      ACTIVE: parseInt(moveForm.ACTIVE) || 0,
      RECOVERY: parseInt(moveForm.RECOVERY) || 0,
      ADV_ON_BLOCK: parseInt(moveForm.ADV_ON_BLOCK) || 0,
      ADV_ON_HIT: moveForm.ADV_ON_HIT !== undefined && moveForm.ADV_ON_HIT !== null && String(moveForm.ADV_ON_HIT).trim() !== ''
        ? String(moveForm.ADV_ON_HIT).trim()
        : null,
      hitbox_url: finalPrimaryHitbox,
      hitbox_urls: finalHitboxUrlsJson,
    };
    delete payload.hitbox_urls_text;

    try {
      if (character?.id && typeof character.id === 'number') {
        if (hitboxFile) {
          const formData = new FormData();
          Object.entries(payload).forEach(([k, v]) => {
            if (v !== undefined && v !== null) {
              formData.append(k, String(v));
            }
          });
          formData.append('hitbox', hitboxFile);
          if (editingMove) {
            await characterApi.updateMove(character.id, editingMove.id, formData);
          } else {
            await characterApi.createMove(character.id, formData);
          }
        } else {
          if (editingMove) {
            await characterApi.updateMove(character.id, editingMove.id, payload);
          } else {
            await characterApi.createMove(character.id, payload);
          }
        }
        await loadDataFromApi(character.id);
      } else {
        // Local fallback
        const savedHitboxUrl = hitboxPreview || moveForm.hitbox_url || '';
        const localData = { ...payload, hitbox_url: savedHitboxUrl };
        if (editingMove) {
          setMoves(moves.map((m) => (m.id === editingMove.id ? { ...m, ...localData } : m)));
        } else {
          setMoves([...moves, { ...localData, id: Date.now() }]);
        }
      }
      setIsMoveModalOpen(false);
      setEditingMove(null);
      setHitboxFile(null);
      setHitboxPreview('');
    } catch (err) {
      alert('Không thể lưu đòn đánh: ' + err.message);
    }
  };

  const handleImportSuccess = async (savedMoves) => {
    try {
      if (character?.id && typeof character.id === 'number') {
        await loadDataFromApi(character.id);
      } else {
        setMoves((prev) => {
          const moveMap = new Map();
          prev.forEach((m) => moveMap.set(m.CHAR_MOVE.toLowerCase(), m));
          savedMoves.forEach((m) => {
            const existing = moveMap.get(m.CHAR_MOVE.toLowerCase());
            if (existing) {
              Object.assign(existing, m);
            } else {
              moveMap.set(m.CHAR_MOVE.toLowerCase(), { ...m, id: Date.now() + Math.random() });
            }
          });
          return Array.from(moveMap.values());
        });
      }
      alert(`Đã lưu thành công ${savedMoves.length} đòn đánh cho nhân vật ${character?.name}!`);
    } catch (err) {
      console.error('Lỗi sau khi import:', err);
    }
  };

  // Xóa đòn đánh (Admin)
  const handleDeleteMove = async (moveId) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa đòn đánh này?')) return;
    try {
      if (character?.id && typeof character.id === 'number') {
        await characterApi.removeMove(character.id, moveId);
        setMoves((prev) => prev.filter((m) => m.id !== moveId));
        await loadDataFromApi(character.id);
      } else {
        setMoves((prev) => prev.filter((m) => m.id !== moveId));
      }
    } catch (err) {
      if (err.message && err.message.includes('not found')) {
        setMoves((prev) => prev.filter((m) => m.id !== moveId));
      } else {
        alert('Không thể xóa đòn đánh: ' + err.message);
      }
    }
  };

  // Tách chuỗi thuộc tính "a, b (x, y), c" thành từng mục (không tách dấu phẩy trong ngoặc)
  const splitProperties = (text) =>
    String(text || '').split(/\s*\|\s*|,\s*(?![^()]*\))/).map((t) => t.trim()).filter(Boolean);

  // Kháng đòn kiểu Mizuumi "1~5 Full, 1~19 Grab": mỗi khoảng 1 dòng
  const renderInvul = (value) => {
    // DB ghi 'None' cho đòn không có kháng đòn -> hiện gạch ngang như các cột khác
    const parts = splitProperties(value).filter((p) => p.toLowerCase() !== 'none');
    if (!parts.length) return '–';
    return parts.map((p, i) => (
      <span key={i} className="col-invul-part">{linkTerm(findInvulTerm(glossaryIndex, p), p)}</span>
    ));
  };

  // Các mục đòn giống command list trong game (Normals, Command Normals, Special Attacks...)
  const allSections = groupMovesBySection(moves);

  // Lọc danh sách đòn đánh theo ô tìm kiếm + mục đang chọn, rồi chia lại theo mục
  const q = searchQuery.toLowerCase().trim();
  const filteredMoves = moves.filter((m) => {
    const nameMatch =
      m.CHAR_MOVE.toLowerCase().includes(q) ||
      (m.version && m.version.toLowerCase().includes(q)) ||
      (m.description && m.description.toLowerCase().includes(q));

    if (!nameMatch) return false;
    // mục đang chọn không có ở nhân vật này (vừa đổi nhân vật) -> coi như "Tất cả"
    if (categoryFilter === 'ALL' || !allSections.some((s) => s.key === categoryFilter)) return true;
    return getMoveSectionKey(m) === categoryFilter;
  });
  const moveSections = groupMovesBySection(filteredMoves);

  // Phiên bản game của phần lớn frame data: ghi 1 lần ở đầu trang, dòng nào khác bản này mới ghi riêng
  const dataVersion = (() => {
    const counts = new Map();
    moves.forEach((m) => { if (m.version) counts.set(m.version, (counts.get(m.version) || 0) + 1); });
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  })();
  const ownVersion = (m) => (m.version && m.version !== dataVersion ? m.version : '');

  const charAvatar = getCharacterArt(character?.name);
  const charCutout = getCharacterCutout(character?.name);

  const formatAdv = (val) => {
    if (val === undefined || val === null || val === '') return '-';
    const str = String(val).trim();
    const num = Number(str);
    if (!isNaN(num)) {
      if (num > 0) return `+${num}`;
      return String(num);
    }
    return str;
  };

  const getAdvClass = (val) => {
    if (val === undefined || val === null || val === '') return 'adv-zero';
    const str = String(val).trim();
    const num = Number(str);
    if (!isNaN(num)) {
      if (num > 0) return 'adv-pos';
      if (num < 0) return 'adv-neg';
      return 'adv-zero';
    }
    const upper = str.toUpperCase();
    if (upper.includes('HKD') || upper.includes('HARD')) return 'adv-hkd';
    if (upper.includes('SKD') || upper.includes('SOFT') || upper.includes('KD') || upper.includes('KNOCKDOWN')) return 'adv-skd';
    if (upper.includes('LAUNCH') || upper.includes('BOUNCE') || upper.includes('CRUMPLE')) return 'adv-launch';
    return 'adv-special';
  };

  const getHitboxList = (m) => {
    if (!m) return [];
    if (Array.isArray(m.hitbox_urls) && m.hitbox_urls.length > 0) {
      return m.hitbox_urls;
    }
    if (typeof m.hitbox_urls === 'string' && m.hitbox_urls.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(m.hitbox_urls);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {
        // ignore
      }
    }
    if (m.hitbox_url) return [m.hitbox_url];
    return [];
  };

  const getGuardClass = (guardVal) => {
    switch (guardVal?.toLowerCase()) {
      case 'low':
        return 'guard-badge guard-low';
      case 'overhead':
        return 'guard-badge guard-overhead';
      case 'throw':
        return 'guard-badge guard-throw';
      case 'all':
        return 'guard-badge guard-all';
      default:
        return 'guard-badge guard-mid';
    }
  };

  // Kiểu đỡ (Mid / Low / Overhead / Throw) và kết quả On Hit dạng chữ (Launch, SKD, HKD, Groundbounce...) link sang Glossary
  const renderGuard = (guardVal) => {
    const label = guardVal || 'Mid';
    return <span className={getGuardClass(guardVal)}><span>{linkTerm(findGlossaryTerm(glossaryIndex, label), label)}</span></span>;
  };
  const renderAdv = (val) => {
    const text = formatAdv(val);
    const isText = text !== '-' && isNaN(Number(String(val).trim()));
    return (
      <span className={getAdvClass(val)}>
        {isText ? <span>{linkTerm(findGlossaryTerm(glossaryIndex, String(val)), text)}</span> : text}
      </span>
    );
  };
  // Tiêu đề cột / mục đòn → thuật ngữ tương ứng
  const COLUMN_TERMS = {
    Startup: 'startup frame',
    Active: 'active frame',
    Recovery: 'recovery frame',
    'On Block': 'frame advantage',
    'On Hit': 'frame advantage',
    Invuln: 'invulnerability',
    Guard: 'block',
    Stance: 'stance',
  };
  const SECTION_TERMS = {
    normals: 'normal',
    'command normals': 'command normal',
    'special attacks': 'special move',
    'star specials': 'star special',
    'super star attacks': 'super star attack',
  };
  const columnHead = (label) => linkTerm(glossaryIndex.get(COLUMN_TERMS[label]), label);
  const sectionLabel = (label) => linkTerm(glossaryIndex.get(SECTION_TERMS[String(label).toLowerCase()]), label);

  // Chưa có số: "…" khi đang tải, "–" khi không có
  const statText = (value, unit = '') => (value ? `${value}${unit}` : dbStatus === 'loading' ? '…' : '–');
  const hasStats = Boolean(stats.HP);

  // Ô chừa chỗ cho ảnh hitbox trong lúc chờ database
  const pendingImageText = dbStatus === 'loading' ? 'Đang tải ảnh…' : 'Chưa tải được ảnh';
  const retryButton = (
    <button type="button" className="figma-detail-retry-btn" onClick={syncFromDb}>Thử lại</button>
  );
  // Bảng trống: đang tải / lỗi / không có đòn khớp bộ lọc
  const renderEmptyMoves = (noMatchText) => {
    if (moves.length > 0) return noMatchText;
    if (isGameMovesLoading || dbStatus === 'loading') {
      return <span className="figma-detail-sync-note" role="status"><i className="figma-detail-spinner" aria-hidden="true" />Đang tải frame data…</span>;
    }
    if (dbStatus === 'error') return <>Chưa tải được frame data từ máy chủ. {retryButton}</>;
    return 'Nhân vật này chưa có frame data.';
  };

  return (
    <main className="figma-detail-screen" aria-label="Màn hình tra cứu Frame Data và Thông số nhân vật">
      {/* Khung tổng thể kính mờ */}
      <section className="figma-detail-container">
        {/* Header thông tin nhân vật */}
        <header className="figma-detail-header">
          <div className="figma-detail-header-left">
            {/* Nút quay lại màn chọn nhân vật (kiểu nút menu game, giống nút Trang chủ) */}
            <GameBackButton onClick={onBack} ariaLabel="Quay lại màn chọn nhân vật" />

            {charAvatar && (
              <img src={charAvatar} alt={character?.name} className="figma-detail-char-avatar" />
            )}
            <div>
              <h1 className="figma-detail-char-name">{character?.name}</h1>
              <div className="figma-detail-header-meta">
                <span>Phong cách: <strong>{characterType}</strong></span>
                {isAuthenticated && !isEditingStyle && (
                  <button
                    type="button"
                    className="figma-detail-edit-style-inline-btn"
                    onClick={() => setIsEditingStyle(true)}
                    title="Sửa Phong cách (Admin)"
                  >
                    ✎ Sửa Style
                  </button>
                )}
                <span>•</span>
                <span>Độ khó: <strong className="figma-detail-difficulty-stars" title={`${character?.difficulty || 3}/6`}>{'★'.repeat(character?.difficulty || 3)}{'☆'.repeat(Math.max(0, 6 - (character?.difficulty || 3)))}</strong></span>
              </div>
            </div>
          </div>

          <div className="figma-detail-header-right">
            {dataVersion && (
              <div className="figma-detail-badge" title="Frame data trích từ file game ở phiên bản này">
                Dữ liệu bản {dataVersion}
              </div>
            )}
            {dbStatus === 'loading' && (
              <span className="figma-detail-sync-note" role="status">
                <i className="figma-detail-spinner" aria-hidden="true" />Đang đồng bộ dữ liệu mới nhất…
              </span>
            )}
            {dbStatus === 'error' && (
              <span className="figma-detail-sync-note is-error" role="status">
                Chưa kết nối được máy chủ{moves.length > 0 ? ', đang hiện số liệu trích từ game.' : '.'} {retryButton}
              </span>
            )}
          </div>
        </header>

        {/* Bố cục 2 cột chính */}
        <div className="figma-detail-main-layout">
          {/* CỘT TRÁI: COMBAT PROFILE & BASE STATS (PHONG CÁCH FIGMA NODE 466:1052) */}
          <aside className="figma-detail-stats-panel figma-teal-card" aria-label="Thông số cơ bản chiến đấu">
            {/* Họa tiết đa giác chìm ở góc */}
            <img
              src={selectionPolygon}
              alt=""
              className="figma-teal-polygon-decor"
              aria-hidden="true"
            />

            {/* Banner chân dung nhân vật (sử dụng Cutout PNG theo yêu cầu) */}
            <div className="figma-teal-portrait-box">
              {charCutout || charAvatar ? (
                <img
                  src={charCutout || charAvatar}
                  alt={character?.name}
                  className="figma-teal-portrait-img figma-teal-portrait-cutout"
                />
              ) : (
                <div className="figma-teal-portrait-placeholder">NO ART</div>
              )}
              <div className="figma-teal-portrait-overlay">
                <div className="figma-teal-tag-row">
                  <span className="figma-teal-tag-arch">{characterType}</span>
                  {isAuthenticated && !isEditingStyle && (
                    <button
                      type="button"
                      className="figma-teal-edit-style-btn"
                      onClick={() => setIsEditingStyle(true)}
                      title="Sửa Style (Admin)"
                    >
                      ✎ Sửa Style
                    </button>
                  )}
                </div>
                <span className="figma-teal-char-title">{character?.name}</span>
              </div>
            </div>

            {/* Form sửa Phong cách / Style (Admin) */}
            {isEditingStyle && (
              <form className="figma-detail-style-edit-form" onSubmit={handleSaveStyle}>
                <div className="figma-style-edit-title-row">
                  <strong>Chỉnh sửa Phong cách (Style)</strong>
                  <button
                    type="button"
                    className="figma-style-close-btn"
                    onClick={() => setIsEditingStyle(false)}
                    title="Đóng"
                  >
                    ✕
                  </button>
                </div>
                <div className="figma-detail-edit-field">
                  <input
                    type="text"
                    value={styleInput}
                    onChange={(e) => setStyleInput(e.target.value)}
                    placeholder="ví dụ: Zoner / Chemist, Rushdown / Shoto..."
                    required
                  />
                </div>
                <div className="figma-style-presets">
                  <span>Gợi ý:</span>
                  {['Zoner', 'Rushdown', 'Grappler', 'Shoto', 'Balanced', 'Mixup', 'Trapper', 'Duelist'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      className="preset-pill-btn"
                      onClick={() => setStyleInput(p)}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <div className="figma-detail-stats-edit-actions">
                  <button type="submit" className="btn-save-action">Lưu Style</button>
                  <button type="button" className="btn-cancel-action" onClick={() => setIsEditingStyle(false)}>Hủy</button>
                </div>
              </form>
            )}

            {/* Tiêu đề & nút Sửa */}
            <div className="figma-detail-stats-title-row">
              <h2 className="figma-detail-section-title">Stats</h2>
              {canEdit && !isEditingStats && (
                <button
                  type="button"
                  className="figma-detail-btn-small"
                  onClick={() => setIsEditingStats(true)}
                  title="Chỉnh sửa thông số cơ bản"
                >
                  Sửa
                </button>
              )}
            </div>

            {isEditingStats ? (
              <form className="figma-detail-stats-edit-form" onSubmit={handleSaveStats}>
                <div className="figma-detail-edit-field">
                  <label htmlFor="stat-hp">HP</label>
                  <input
                    id="stat-hp"
                    type="number"
                    value={statsForm.HP ?? ''}
                    onChange={(e) => setStatsForm({ ...statsForm, HP: parseInt(e.target.value) || 0 })}
                  />
                </div>

                <div className="figma-detail-edit-field">
                  <label htmlFor="stat-jump">Jump Startup (F)</label>
                  <input
                    id="stat-jump"
                    type="number"
                    value={statsForm.JUMP_START_UP ?? ''}
                    onChange={(e) => setStatsForm({ ...statsForm, JUMP_START_UP: parseInt(e.target.value) || 0 })}
                  />
                </div>

                <div className="figma-detail-edit-field">
                  <label htmlFor="stat-dash">Dash (tổng frame)</label>
                  <input
                    id="stat-dash"
                    type="number"
                    value={statsForm.DASH_START_UP ?? ''}
                    onChange={(e) => setStatsForm({ ...statsForm, DASH_START_UP: parseInt(e.target.value) || 0 })}
                  />
                </div>

                <div className="figma-detail-edit-field">
                  <label htmlFor="stat-backdash">Backdash (F)</label>
                  <input
                    id="stat-backdash"
                    type="number"
                    value={statsForm.BACKDASH ?? ''}
                    onChange={(e) => setStatsForm({ ...statsForm, BACKDASH: parseInt(e.target.value) || 0 })}
                  />
                </div>

                <div className="figma-detail-edit-field">
                  <label htmlFor="stat-backdash-note">Backdash Invuln Note</label>
                  <input
                    id="stat-backdash-note"
                    type="text"
                    placeholder="(1-5F Full Invuln, 1-19F Grab Invuln)"
                    value={statsForm.BACKDASH_NOTE || ''}
                    onChange={(e) => setStatsForm({ ...statsForm, BACKDASH_NOTE: e.target.value })}
                  />
                </div>

                <div className="figma-detail-edit-field">
                  <label htmlFor="stat-walk">Walk Speed</label>
                  <input
                    id="stat-walk"
                    type="text"
                    value={statsForm.WALKSPEED ?? ''}
                    onChange={(e) => setStatsForm({ ...statsForm, WALKSPEED: e.target.value })}
                  />
                </div>

                <div className="figma-detail-edit-field">
                  <label htmlFor="stat-reversal">Reversals</label>
                  <input
                    id="stat-reversal"
                    type="text"
                    placeholder="236H (13F)"
                    value={statsForm.REVERSAL || ''}
                    onChange={(e) => setStatsForm({ ...statsForm, REVERSAL: e.target.value })}
                  />
                </div>

                <div className="figma-detail-stats-edit-actions">
                  <button type="submit" className="btn-save-action">Lưu</button>
                  <button type="button" className="btn-cancel-action" onClick={() => setIsEditingStats(false)}>Hủy</button>
                </div>
              </form>
            ) : (
              /* CẤU TRÚC Ô STATS CHUẨN 100% THEO MIZUUMI WIKI */
              <div className="figma-wiki-stats-box">
                <div className="figma-wiki-stats-body">
                  <div className="figma-wiki-stat-row">
                    <span className="figma-wiki-stat-label">HP:</span>
                    <span className="figma-wiki-stat-value">{statText(stats.HP)}</span>
                  </div>

                  <div className="figma-wiki-stat-row">
                    <span className="figma-wiki-stat-label">Jump Startup:</span>
                    <span className="figma-wiki-stat-value">{statText(stats.JUMP_START_UP, 'F')}</span>
                  </div>

                  <div className="figma-wiki-stat-group">
                    <div className="figma-wiki-stat-row">
                      <span className="figma-wiki-stat-label">Dash:</span>
                      <span className="figma-wiki-stat-value">{statText(stats.DASH_START_UP, 'F')}</span>
                    </div>
                    {stats.DASH_NOTE && <div className="figma-wiki-stat-subnote">{stats.DASH_NOTE}</div>}
                  </div>

                  <div className="figma-wiki-stat-group">
                    <div className="figma-wiki-stat-row">
                      <span className="figma-wiki-stat-label">Backdash:</span>
                      <span className="figma-wiki-stat-value">{statText(stats.BACKDASH, 'F')}</span>
                    </div>
                    {stats.BACKDASH_NOTE && <div className="figma-wiki-stat-subnote">{stats.BACKDASH_NOTE}</div>}
                  </div>

                  <div className="figma-wiki-stat-row">
                    <span className="figma-wiki-stat-label">Walk Speed:</span>
                    <span className="figma-wiki-stat-value">{statText(stats.WALKSPEED)}</span>
                  </div>

                  <div className="figma-wiki-stat-group figma-wiki-reversal-group">
                    <span className="figma-wiki-stat-label">Reversals:</span>
                    <div className="figma-wiki-reversal-value">
                      {stats.REVERSAL || (hasStats ? 'Không có' : statText(''))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </aside>

          {/* CỘT PHẢI: BẢNG FRAME DATA & HỆ THỐNG MOVES (CHUẨN MIZUUMI WIKI) */}
          <article className="figma-detail-framedata-panel" aria-label="Bảng tra cứu Frame Data">
            {/* Thanh điều khiển trên cùng: Tìm kiếm, Bộ lọc phân loại, Chuyển chế độ xem */}
            <div className="figma-detail-controls-bar">
              <input
                type="text"
                className="figma-detail-search-input"
                placeholder="Tìm kiếm đòn đánh (VD: 5L, 236H, Potion)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              {/* Bộ lọc theo mục của command list trong game (chỉ hiện mục nhân vật có đòn) */}
              <div className="figma-detail-filter-group" role="tablist">
                <button
                  type="button"
                  className={`figma-detail-filter-btn ${categoryFilter === 'ALL' ? 'active' : ''}`}
                  onClick={() => setCategoryFilter('ALL')}
                >
                  Tất cả ({moves.length})
                </button>
                {allSections.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    className={`figma-detail-filter-btn ${categoryFilter === s.key ? 'active' : ''}`}
                    onClick={() => setCategoryFilter(s.key)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {/* Bộ chuyển đổi chế độ xem: Bảng tra cứu vs Thẻ Mizuumi */}
              <div className="figma-view-mode-group">
                <button
                  type="button"
                  className={`figma-view-mode-btn ${viewMode === 'TABLE' ? 'active' : ''}`}
                  onClick={() => setViewMode('TABLE')}
                  title="Chế độ xem Bảng tra cứu nhanh"
                >
                  Bảng
                </button>
                <button
                  type="button"
                  className={`figma-view-mode-btn ${viewMode === 'CARDS' ? 'active' : ''}`}
                  onClick={() => setViewMode('CARDS')}
                  title="Chế độ xem Thẻ Mizuumi Wiki"
                >
                  Thẻ Wiki
                </button>
              </div>

              {canEdit && (
                <div className="figma-detail-admin-moves-btn-group">
                  <button
                    type="button"
                    className="figma-detail-btn-import"
                    onClick={() => setIsImportModalOpen(true)}
                    title="Nhập đòn đánh từ mã nguồn Mizuumi Wiki"
                  >
                    📥 Nhập từ Wiki
                  </button>
                  <button
                    type="button"
                    className="figma-detail-btn-add"
                    onClick={handleOpenAddMove}
                    title="Thêm đòn đánh mới"
                  >
                    + Thêm Đòn
                  </button>
                </div>
              )}
            </div>

            {/* CHẾ ĐỘ 1: BẢNG TRA CỨU NHANH (TABLE VIEW) */}
            {viewMode === 'TABLE' && (
              <div className="figma-detail-table-scroll">
                <table className="figma-framedata-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', paddingLeft: '16px' }}>Đòn</th>
                      <th>{columnHead('Guard')}</th>
                      <th>Damage</th>
                      <th>{columnHead('Startup')}</th>
                      <th>{columnHead('Active')}</th>
                      <th>{columnHead('Recovery')}</th>
                      <th>{columnHead('On Block')}</th>
                      <th>{columnHead('On Hit')}</th>
                      <th>{columnHead('Invuln')}</th>
                      {canEdit && <th>Thao tác</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {moveSections.map((sec) => (
                      <Fragment key={sec.key}>
                      <tr className="move-section-row">
                        <td colSpan={canEdit ? 10 : 9}>
                          <span className="move-section-label">{sectionLabel(sec.label)} <span className="move-section-count">({sec.moves.length})</span></span>
                        </td>
                      </tr>
                    {sec.moves.map((m) => {
                      // ghi chú luôn hiện ngay dưới đòn (giống Mizuumi), không cần bấm "Xem thêm"
                      const hasDetails = Boolean(
                        m.properties || m.description || (Array.isArray(m.stances) && m.stances.length) || getHitboxList(m).length || m.hasHitbox
                      );

                      return (
                        <Fragment key={m.id || m.CHAR_MOVE}>
                        <tr className={hasDetails ? 'row-has-details' : ''}>
                          <td className="col-move-name">
                            <div className="col-move-title-wrap">
                              <span className="col-move-title">{m.CHAR_MOVE}</span>
                            </div>
                            {ownVersion(m) && <span className="col-move-version">({ownVersion(m)})</span>}
                          </td>
                          <td>
                            {renderGuard(m.guard)}
                          </td>
                          <td>{m.DAMAGE ?? '-'}</td>
                          <td>{m.START_UP ? `${m.START_UP}f` : '-'}</td>
                          <td>{m.ACTIVE ? `${m.ACTIVE}f` : '-'}</td>
                          <td>{m.RECOVERY ? `${m.RECOVERY}f` : '-'}</td>
                          <td>{renderAdv(m.ADV_ON_BLOCK)}</td>
                          <td>{renderAdv(m.ADV_ON_HIT)}</td>
                          <td className="col-invul">{renderInvul(m.INVULNERABILITY)}</td>
                          {canEdit && (
                            <td>
                              <div className="figma-detail-row-actions">
                                <button
                                  type="button"
                                  className="btn-table-edit"
                                  onClick={() => handleOpenEditMove(m)}
                                  title="Sửa đòn đánh"
                                >
                                  Sửa
                                </button>
                                <button
                                  type="button"
                                  className="btn-table-delete"
                                  onClick={() => handleDeleteMove(m.id)}
                                  title="Xóa đòn đánh"
                                >
                                  Xóa
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                        {/* Ghi chú của đòn: luôn hiện ngay bên dưới */}
                        {hasDetails && (
                          <tr className="figma-expanded-row">
                            <td className="figma-expanded-cell" colSpan={canEdit ? 10 : 9}>
                              <div className="figma-table-expanded-drawer">

                                {/* Bảng stances nếu có */}
                                {Array.isArray(m.stances) && m.stances.length > 0 && (
                                  <div className="figma-drawer-stances-wrap">
                                    <span className="figma-drawer-subheading">Các biến thể Stance:</span>
                                    <table className="figma-substance-table">
                                      <thead>
                                        <tr>
                                          <th>{columnHead('Stance')}</th>
                                          <th>Damage</th>
                                          <th>{columnHead('Guard')}</th>
                                          <th>{columnHead('Startup')}</th>
                                          <th>{columnHead('Active')}</th>
                                          <th>{columnHead('Recovery')}</th>
                                          <th>{columnHead('On Block')}</th>
                                          <th>{columnHead('On Hit')}</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {m.stances.map((st, idx) => (
                                          <tr key={idx}>
                                            <td style={{ fontWeight: 'bold', color: '#7dd3fc' }}>{st.name}</td>
                                            <td>{st.damage}</td>
                                            <td>{renderGuard(st.guard)}</td>
                                            <td>{st.startup}f</td>
                                            <td>{st.active}f</td>
                                            <td>{st.recovery}f</td>
                                            <td>{renderAdv(st.onBlock)}</td>
                                            <td>{renderAdv(st.onHit)}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}

                                {/* Ảnh hitbox bên trái, thuộc tính + mô tả bên phải (giống Mizuumi) */}
                                <div className="figma-drawer-main">
                                {m.hasHitbox && (
                                  <div className="figma-drawer-hitbox-section">
                                    <div className="figma-drawer-hitbox-preview is-pending">{pendingImageText}</div>
                                  </div>
                                )}
                                {getHitboxList(m).length > 0 && (
                                  <div className="figma-drawer-hitbox-section" title="Khung va chạm (Hitbox)">
                                    <div className="figma-hitbox-thumbnails-grid">
                                      {getHitboxList(m).map((hUrl, hIdx) => (
                                        <div
                                          key={hIdx}
                                          className="figma-drawer-hitbox-preview"
                                          onClick={() =>
                                            setActiveHitboxModal({
                                              url: hUrl,
                                              name: `${m.CHAR_MOVE} (ảnh ${hIdx + 1})`,
                                              caption: m.hitbox_caption,
                                              version: m.version
                                            })
                                          }
                                          title="Bấm vào để phóng to toàn màn hình"
                                          style={{ position: 'relative' }}
                                        >
                                          <img src={hUrl} alt={`Hitbox ${m.CHAR_MOVE} frame ${hIdx + 1}`} className="figma-drawer-hitbox-img" />
                                          {getHitboxList(m).length > 1 && (
                                            <span style={{
                                              position: 'absolute',
                                              top: '4px',
                                              left: '4px',
                                              background: 'rgba(0,0,0,0.75)',
                                              color: '#38bdf8',
                                              fontSize: '11px',
                                              fontWeight: 'bold',
                                              padding: '2px 6px',
                                              borderRadius: '4px'
                                            }}>{hIdx + 1}</span>
                                          )}
                                          <div className="figma-drawer-hitbox-overlay">
                                            <span>Phóng to</span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                    {m.hitbox_caption && (
                                      <span className="figma-drawer-hitbox-caption">{m.hitbox_caption}</span>
                                    )}
                                  </div>
                                )}

                                <div className="figma-drawer-notes">
                                {m.properties && (
                                  <div className="figma-drawer-properties">
                                    <span className="figma-drawer-prop-title">Thuộc tính:</span>
                                    <ul className="figma-drawer-prop-list">
                                      {splitProperties(m.properties).map((p, pIdx) => (
                                        <li key={pIdx}><span>{renderProperty(p)}</span></li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                                {m.description && (
                                  <div className="figma-drawer-description">
                                    <span className="figma-drawer-prop-title">Mô tả:</span>
                                    <p className="figma-drawer-desc-text">{renderDescription(m.description)}</p>
                                  </div>
                                )}
                                </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                        </Fragment>
                      );
                    })}
                      </Fragment>
                    ))}

                    {filteredMoves.length === 0 && (
                      <tr>
                        <td colSpan={canEdit ? 10 : 9} style={{ padding: '36px', color: '#94a3b8' }}>
                          {renderEmptyMoves('Không tìm thấy đòn đánh nào phù hợp với bộ lọc.')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* CHẾ ĐỘ 2: DANH SÁCH THẺ MIZUUMI WIKI (CARDS VIEW) */}
            {viewMode === 'CARDS' && (
              <div className="figma-detail-cards-scroll">
                {moveSections.map((sec) => (
                  <Fragment key={sec.key}>
                  <h4 className="move-section-heading">
                    {sectionLabel(sec.label)} <span className="move-section-count">({sec.moves.length})</span>
                  </h4>
                {sec.moves.map((m) => (
                  <div key={m.id || m.CHAR_MOVE} className="figma-mizuumi-card">
                    {/* Header của thẻ */}
                    <div className="figma-mizuumi-card-header">
                      <div className="figma-mizuumi-card-title-group">
                        <span className="figma-mizuumi-notation">{m.CHAR_MOVE}</span>
                        {ownVersion(m) && <span className="figma-mizuumi-version-badge">{ownVersion(m)}</span>}
                        {renderGuard(m.guard)}
                      </div>

                      {canEdit && (
                        <div className="figma-detail-row-actions">
                          <button
                            type="button"
                            className="btn-table-edit"
                            onClick={() => handleOpenEditMove(m)}
                            title="Sửa đòn đánh"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            className="btn-table-delete"
                            onClick={() => handleDeleteMove(m.id)}
                            title="Xóa đòn đánh"
                          >
                            Xóa
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Bố cục nội dung thẻ chuẩn FGC Wiki: Hitbox bên trái & Số liệu bên phải */}
                    <div className="figma-mizuumi-card-content-grid">
                      {/* Cột Trái: Khung hiển thị ảnh Hitbox */}
                      <div className="figma-mizuumi-hitbox-pane">
                        {(() => {
                          const hitboxes = getHitboxList(m);
                          const hasImages = hitboxes.length > 0;
                          return (
                            <div
                              className={`figma-mizuumi-hitbox-frame ${hasImages ? 'has-image' : 'no-image'}`}
                              onClick={() => {
                                if (hasImages) {
                                  setActiveHitboxModal({
                                    url: hitboxes[0],
                                    name: m.CHAR_MOVE,
                                    caption: m.hitbox_caption,
                                    version: m.version
                                  });
                                }
                              }}
                              title={hasImages ? 'Bấm để phóng to khung va chạm' : m.hasHitbox ? pendingImageText : 'Chưa có ảnh Hitbox'}
                            >
                              {hasImages ? (
                                <>
                                  <img
                                    src={hitboxes[0]}
                                    alt={`Hitbox ${m.CHAR_MOVE}`}
                                    className="figma-mizuumi-hitbox-thumb"
                                  />
                                  <div className="figma-hitbox-zoom-hint">
                                    <span>Phóng to</span>
                                  </div>
                                  {hitboxes.length > 1 && (
                                    <div
                                      style={{
                                        position: 'absolute',
                                        bottom: '8px',
                                        left: '8px',
                                        right: '8px',
                                        display: 'flex',
                                        gap: '6px',
                                        zIndex: 3,
                                        justifyContent: 'center',
                                        flexWrap: 'wrap'
                                      }}
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {hitboxes.map((hUrl, hIdx) => (
                                        <button
                                          key={hIdx}
                                          type="button"
                                          onClick={() =>
                                            setActiveHitboxModal({
                                              url: hUrl,
                                              name: `${m.CHAR_MOVE} (Frame ${hIdx + 1})`,
                                              caption: m.hitbox_caption,
                                              version: m.version
                                            })
                                          }
                                          style={{
                                            padding: '2px 8px',
                                            fontSize: '11px',
                                            fontWeight: 'bold',
                                            background: 'rgba(15, 23, 42, 0.85)',
                                            color: '#38bdf8',
                                            border: '1px solid rgba(56, 189, 248, 0.5)',
                                            borderRadius: '4px',
                                            cursor: 'pointer'
                                          }}
                                        >
                                          F{hIdx + 1}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </>
                              ) : (
                                <div className="figma-hitbox-empty-placeholder">
                                  <span className="figma-hitbox-empty-icon">🎯</span>
                                  <span className="figma-hitbox-empty-text">{m.hasHitbox ? pendingImageText : 'Chưa có ảnh Hitbox'}</span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                        {m.hitbox_caption && (
                          <div className="figma-mizuumi-hitbox-subnote">
                            <span>{m.hitbox_caption}</span>
                          </div>
                        )}
                      </div>

                      {/* Cột Phải: Bảng thông số và Ghi chú chiêu thức */}
                      <div className="figma-mizuumi-details-pane">
                        {/* Bảng thông số (Sub-tables cho Stance hoặc đơn) */}
                        <div className="figma-mizuumi-card-table-wrap">
                          <table className="figma-framedata-table figma-mizuumi-subtable">
                            <thead>
                              <tr>
                                {(m.stances?.length > 0 || ownVersion(m)) && <th>{columnHead('Stance')}</th>}
                                <th>Damage</th>
                                <th>{columnHead('Guard')}</th>
                                <th>{columnHead('Startup')}</th>
                                <th>{columnHead('Active')}</th>
                                <th>{columnHead('Recovery')}</th>
                                <th>{columnHead('On Block')}</th>
                                <th>{columnHead('On Hit')}</th>
                                <th>{columnHead('Invuln')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {Array.isArray(m.stances) && m.stances.length > 0 ? (
                                m.stances.map((st, sIdx) => (
                                  <tr key={sIdx}>
                                    <td style={{ fontWeight: 700, color: '#38bdf8' }}>{st.name}</td>
                                    <td>{st.damage}</td>
                                    <td>{renderGuard(st.guard)}</td>
                                    <td>{st.startup}f</td>
                                    <td>{st.active}f</td>
                                    <td>{st.recovery}f</td>
                                    <td>{renderAdv(st.onBlock)}</td>
                                    <td>{renderAdv(st.onHit)}</td>
                                    <td className="col-invul">{renderInvul(m.INVULNERABILITY)}</td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  {ownVersion(m) && <td style={{ fontWeight: 700, color: '#38bdf8' }}>{ownVersion(m)}</td>}
                                  <td>{m.DAMAGE ?? '-'}</td>
                                  <td>{renderGuard(m.guard)}</td>
                                  <td>{m.START_UP ? `${m.START_UP}f` : '-'}</td>
                                  <td>{m.ACTIVE ? `${m.ACTIVE}f` : '-'}</td>
                                  <td>{m.RECOVERY ? `${m.RECOVERY}f` : '-'}</td>
                                  <td>{renderAdv(m.ADV_ON_BLOCK)}</td>
                                  <td>{renderAdv(m.ADV_ON_HIT)}</td>
                                  <td className="col-invul">{renderInvul(m.INVULNERABILITY)}</td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>

                        {/* Properties & Ghi chú đòn đánh */}
                        {m.properties && (
                          <div className="figma-mizuumi-card-properties">
                            <span className="figma-mizuumi-prop-label">Thuộc tính:</span>
                            <span className="figma-mizuumi-prop-content">
                              •{' '}
                              {splitProperties(m.properties).map((p, pIdx) => (
                                <Fragment key={pIdx}>
                                  {pIdx > 0 && ', '}
                                  {renderProperty(p)}
                                </Fragment>
                              ))}
                            </span>
                          </div>
                        )}

                        {/* Mô tả chiêu */}
                        {m.description && (
                          <div className="figma-mizuumi-card-desc">
                            {renderDescription(m.description)}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                  </Fragment>
                ))}

                {filteredMoves.length === 0 && (
                  <div className="figma-empty-notice">
                    {renderEmptyMoves('Không tìm thấy đòn đánh nào phù hợp với điều kiện tìm kiếm.')}
                  </div>
                )}
              </div>
            )}
          </article>
        </div>
      </section>

      {/* Modal Form Thêm / Sửa Đòn Đánh (Admin) */}
      {isMoveModalOpen && (
        <div className="figma-detail-modal-overlay" onClick={() => setIsMoveModalOpen(false)}>
          <div className="figma-detail-modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 className="figma-detail-modal-title">
              {editingMove ? 'Chỉnh Sửa Đòn Đánh' : 'Thêm Đòn Đánh Mới'}
            </h3>

            <form onSubmit={handleSaveMove} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="figma-detail-edit-field">
                <label htmlFor="move-input-name">Tên đòn đánh / Ký hiệu (VD: 5L, 236H)</label>
                <input
                  id="move-input-name"
                  type="text"
                  value={moveForm.CHAR_MOVE}
                  onChange={(e) => setMoveForm({ ...moveForm, CHAR_MOVE: e.target.value })}
                  required
                />
              </div>

              <div className="figma-detail-move-grid-3">
                <div className="figma-detail-edit-field">
                  <label htmlFor="move-input-type">Phân loại đòn</label>
                  <select
                    id="move-input-type"
                    value={moveForm.move_type}
                    onChange={(e) => setMoveForm({ ...moveForm, move_type: e.target.value })}
                  >
                    <option value="normal">Normals (đòn thường)</option>
                    <option value="command_normal">Command Normals</option>
                    <option value="special">Special Attacks (đòn đặc biệt)</option>
                    <option value="star_special">STAR Specials (EX)</option>
                    <option value="super">Super STAR Attacks (tuyệt kỹ)</option>
                    <option value="throw">Universal – Throw (vật)</option>
                    <option value="universal">Universal – cơ chế chung</option>
                  </select>
                </div>

                <div className="figma-detail-edit-field">
                  <label htmlFor="move-input-guard">Kiểu đỡ (Guard)</label>
                  <select
                    id="move-input-guard"
                    value={moveForm.guard}
                    onChange={(e) => setMoveForm({ ...moveForm, guard: e.target.value })}
                  >
                    <option value="Mid">Mid (Đỡ đứng hoặc ngồi)</option>
                    <option value="Low">Low (Bắt buộc đỡ ngồi)</option>
                    <option value="Overhead">Overhead (Bắt buộc đỡ đứng)</option>
                    <option value="Throw">Throw (Không thể đỡ)</option>
                    <option value="All">All (Đỡ hướng nào cũng được)</option>
                  </select>
                </div>

                <div className="figma-detail-edit-field">
                  <label htmlFor="move-input-version">Stance / Phiên bản</label>
                  <input
                    id="move-input-version"
                    type="text"
                    placeholder="VD: Chemistry / Gadget"
                    value={moveForm.version}
                    onChange={(e) => setMoveForm({ ...moveForm, version: e.target.value })}
                  />
                </div>
              </div>

              <div className="figma-detail-move-grid">
                <div className="figma-detail-edit-field">
                  <label htmlFor="move-input-dmg">Sát thương (Damage)</label>
                  <input
                    id="move-input-dmg"
                    type="text"
                    placeholder="vd 60 hoặc 140(40, 100)"
                    value={moveForm.DAMAGE}
                    onChange={(e) => setMoveForm({ ...moveForm, DAMAGE: e.target.value })}
                  />
                </div>
                <div className="figma-detail-edit-field">
                  <label htmlFor="move-input-startup">Startup (Frame)</label>
                  <input
                    id="move-input-startup"
                    type="number"
                    value={moveForm.START_UP}
                    onChange={(e) => setMoveForm({ ...moveForm, START_UP: e.target.value })}
                  />
                </div>
                <div className="figma-detail-edit-field">
                  <label htmlFor="move-input-active">Active (Frame)</label>
                  <input
                    id="move-input-active"
                    type="number"
                    value={moveForm.ACTIVE}
                    onChange={(e) => setMoveForm({ ...moveForm, ACTIVE: e.target.value })}
                  />
                </div>
                <div className="figma-detail-edit-field">
                  <label htmlFor="move-input-rec">Recovery (Frame)</label>
                  <input
                    id="move-input-rec"
                    type="number"
                    value={moveForm.RECOVERY}
                    onChange={(e) => setMoveForm({ ...moveForm, RECOVERY: e.target.value })}
                  />
                </div>
                <div className="figma-detail-edit-field">
                  <label htmlFor="move-input-block">Adv on Block</label>
                  <input
                    id="move-input-block"
                    type="number"
                    value={moveForm.ADV_ON_BLOCK}
                    onChange={(e) => setMoveForm({ ...moveForm, ADV_ON_BLOCK: e.target.value })}
                  />
                </div>
                <div className="figma-detail-edit-field">
                  <label htmlFor="move-input-hit">Adv on Hit (Số hoặc Chữ: HKD, SKD, Launch...)</label>
                  <input
                    id="move-input-hit"
                    type="text"
                    placeholder="VD: +2, -4, HKD, SKD, Launch..."
                    value={moveForm.ADV_ON_HIT}
                    onChange={(e) => setMoveForm({ ...moveForm, ADV_ON_HIT: e.target.value })}
                  />
                </div>
              </div>

              <div className="figma-detail-edit-field">
                <label htmlFor="move-input-invul">Trạng thái miễn nhiễm (Invulnerability)</label>
                <input
                  id="move-input-invul"
                  type="text"
                  placeholder="None, Full invul, Anti-Air..."
                  value={moveForm.INVULNERABILITY}
                  onChange={(e) => setMoveForm({ ...moveForm, INVULNERABILITY: e.target.value })}
                />
              </div>

              <div className="figma-detail-edit-field">
                <label htmlFor="move-input-properties">Thuộc tính đòn / Properties (Cancel, Gatling...)</label>
                <input
                  id="move-input-properties"
                  type="text"
                  placeholder="VD: Self-Gatling Count: 3. -4 on block khi cancel sang 5S"
                  value={moveForm.properties}
                  onChange={(e) => setMoveForm({ ...moveForm, properties: e.target.value })}
                />
              </div>

              <div className="figma-detail-edit-field">
                <label htmlFor="move-input-desc">Mô tả chiêu (Description)</label>
                <textarea
                  id="move-input-desc"
                  rows={3}
                  placeholder="Chiêu này làm gì: tầm đánh, hiệu ứng khi trúng..."
                  value={moveForm.description}
                  onChange={(e) => setMoveForm({ ...moveForm, description: e.target.value })}
                  style={{
                    background: 'rgba(15, 23, 42, 0.8)',
                    border: '1px solid rgba(255, 255, 255, 0.2)',
                    borderRadius: '8px',
                    color: '#fff',
                    padding: '8px 12px',
                    fontSize: '13px',
                    fontFamily: 'inherit',
                    resize: 'vertical'
                  }}
                />
              </div>

              {/* PHẦN QUẢN LÝ HÌNH ẢNH HITBOX (ADMIN) */}
              <div className="figma-detail-hitbox-admin-section">
                <span className="figma-detail-section-title">🖼️ Hình Ảnh Khung Va Chạm (Hitbox Frame)</span>
                
                <div className="figma-detail-move-grid-2">
                  <div className="figma-detail-edit-field">
                    <label htmlFor="move-input-hitbox-file">Tải tệp ảnh từ máy (.png, .jpg, .webp, .svg, .gif)</label>
                    <input
                      id="move-input-hitbox-file"
                      type="file"
                      accept="image/*"
                      onChange={handleHitboxFileChange}
                      className="figma-file-input"
                    />
                  </div>

                  <div className="figma-detail-edit-field">
                    <label htmlFor="move-input-hitbox-url">Hoặc nhập URL ảnh ngoài (nhiều ảnh, cách nhau bằng dấu phẩy)</label>
                    <input
                      id="move-input-hitbox-url"
                      type="text"
                      placeholder="https://...frame1.png, https://...frame2.png"
                      value={moveForm.hitbox_urls_text !== undefined ? moveForm.hitbox_urls_text : (moveForm.hitbox_url || '')}
                      onChange={(e) => {
                        const val = e.target.value;
                        const first = val.split(/[\n,]/)[0]?.trim() || '';
                        setMoveForm({ ...moveForm, hitbox_urls_text: val, hitbox_url: first });
                        if (!hitboxFile) {
                          setHitboxPreview(first);
                        }
                      }}
                    />
                  </div>
                </div>

                <div className="figma-detail-edit-field">
                  <label htmlFor="move-input-hitbox-caption">Ghi chú khung va chạm (Caption)</label>
                  <input
                    id="move-input-hitbox-caption"
                    type="text"
                    placeholder="VD: Active Frame 5-7, Hitbox phủ vùng chân, Disjoint..."
                    value={moveForm.hitbox_caption}
                    onChange={(e) => setMoveForm({ ...moveForm, hitbox_caption: e.target.value })}
                  />
                </div>

                {/* Vùng xem trước ảnh (Preview) */}
                {hitboxPreview && (
                  <div className="figma-admin-hitbox-preview-wrap">
                    <span className="figma-preview-label">Xem trước ảnh Hitbox:</span>
                    <div className="figma-admin-hitbox-preview-box">
                      <img src={hitboxPreview} alt="Hitbox Preview" className="figma-admin-hitbox-preview-img" />
                      <button
                        type="button"
                        className="figma-btn-remove-preview"
                        onClick={handleClearHitboxImage}
                        title="Xóa ảnh này"
                      >
                        ✕ Xóa ảnh
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="figma-detail-modal-actions">
                <button type="button" className="btn-cancel-action" onClick={() => setIsMoveModalOpen(false)}>
                  Hủy
                </button>
                <button type="submit" className="btn-save-action">
                  Lưu Đòn Đánh
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* HITBOX LIGHTBOX MODAL (SO LAI HITBOX PHÓNG TO SẮC NÉT) */}
      {activeHitboxModal && (
        <div className="figma-lightbox-overlay" onClick={() => setActiveHitboxModal(null)}>
          <div className="figma-lightbox-box" onClick={(e) => e.stopPropagation()}>
            <div className="figma-lightbox-header">
              <div className="figma-lightbox-title-group">
                <span className="figma-lightbox-badge">Hitbox</span>
                <h3 className="figma-lightbox-title">{activeHitboxModal.name}</h3>
                {activeHitboxModal.version && (
                  <span className="figma-lightbox-version">({activeHitboxModal.version})</span>
                )}
              </div>
              <button
                type="button"
                className="figma-lightbox-close-btn"
                onClick={() => setActiveHitboxModal(null)}
                aria-label="Đóng"
                title="Đóng (Esc)"
              >
                ✕
              </button>
            </div>

            <div className="figma-lightbox-img-wrap">
              <img
                src={activeHitboxModal.url}
                alt={`Hitbox ${activeHitboxModal.name}`}
                className="figma-lightbox-img"
              />
            </div>

            {activeHitboxModal.caption && (
              <div className="figma-lightbox-footer">
                <span className="figma-lightbox-caption">{activeHitboxModal.caption}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Nhập dữ liệu Frame Data từ Mizuumi Wiki */}
      <MizuumiImportModal
        isOpen={isImportModalOpen}
        character={character}
        existingMoves={moves}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={handleImportSuccess}
      />
    </main>
  );
}

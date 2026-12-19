import { useState, useMemo, useEffect } from 'react';
import { characterApi } from '../../api/character.api';
import idolSelectText from '../../assets/ui/game/idol-select-text.webp';
import selectionFrame from '../../assets/decorative/selection-frame.svg';
import selectionPolygon from '../../assets/decorative/selection-polygon.svg';
import { preloadCharacterAssets, preloadCharacterByName } from '../../utils/characterAssets';
import { CHARACTER_SELECT_BUTTONS, CHARACTER_SELECT_SLOTS, FIGMA_BUTTON_CLUSTER } from '../../utils/characterButtons';
import selectPreview from '../../data/characterSelectPreview.json';
import CharacterDetailView from './CharacterDetailView';
import FrameDataJsonImportModal from './FrameDataJsonImportModal';
import CharacterProfileImportModal from './CharacterProfileImportModal';
import characterProfiles from '../../../database/data/character_profiles_vi.json';

// Thông tin 13 nhân vật dùng khi database chưa có đủ (bản chuẩn: database/data/character_profiles_vi.json)
const DEFAULT_CHARACTERS_INFO = characterProfiles.characters;

// khung của game (px canvas) -> biến CSS cho .css-preview-game
const previewBoxStyle = (box) => ({ '--gx': box.left, '--gy': box.top, '--gw': box.w, '--gh': box.h });

export default function CharacterSelectGrid({
  characters = [],
  selectedCharacter,
  onSelectCharacter,
  onOpenDetails,
  onAddNewCharacter,
  onCharacterUpdated,
  isAuthenticated,
  onBackHome,
  initialViewMode = 'diamond',
  onViewModeChange,
  glossaries = [],
  onOpenGlossary
}) {
  // viewMode: 'diamond' (màn chọn nhân vật, kèm bảng thông tin bên phải) | 'detail' (frame data của nhân vật)
  // initialViewMode: App truyền 'detail' khi quay lại từ Glossary lúc đang xem frame data dở
  const [viewMode, setViewModeState] = useState(initialViewMode);
  const setViewMode = (mode) => {
    setViewModeState(mode);
    if (onViewModeChange) onViewModeChange(mode);
  };
  const [isFrameImportOpen, setIsFrameImportOpen] = useState(false);
  const [isProfileImportOpen, setIsProfileImportOpen] = useState(false);
  const [hoveredButtonKey, setHoveredButtonKey] = useState(null);
  const [activeChar, setActiveChar] = useState(null);

  // Quản lý danh sách nhân vật có state nội bộ để cập nhật tức thì ngay sau khi lưu
  const [charList, setCharList] = useState(characters);

  useEffect(() => {
    if (Array.isArray(characters) && characters.length > 0) {
      setCharList(characters);
    }
  }, [characters]);

  useEffect(() => {
    preloadCharacterAssets(selectedCharacter?.name || 'Fubuki');
  }, [selectedCharacter?.name]);

  // Ánh xạ key nút bấm với ID chuẩn trong Database
  const KEY_TO_ID_MAP = {
    fubuki: 1,
    korone: 2,
    sora: 3,
    ayame: 4,
    suisei: 5,
    coco: 6,
    botan: 7,
    aki: 8,
    pekora: 9,
    ina: 10,
    ollie: 11,
    koyori: 12,
    biboo: 13
  };

  // State chỉnh sửa thông tin nhân vật (Admin) từ bảng thông tin
  const [isEditingChar, setIsEditingChar] = useState(false);
  const [charForm, setCharForm] = useState({
    name: '',
    type: '',
    difficulty: 3,
    debut_date: '',
    description: '',
  });
  const [isSavingChar, setIsSavingChar] = useState(false);

  // Tìm kiếm thông tin character tương ứng từ danh sách prop characters (DB) hoặc fallback
  const resolveCharacter = (btnConfig) => {
    if (!btnConfig) return null;
    const targetId = KEY_TO_ID_MAP[btnConfig.key];
    const sourceList = charList.length > 0 ? charList : characters;

    // 1. Khớp ưu tiên theo ID chuẩn
    if (targetId) {
      const byId = sourceList.find((c) => Number(c.id) === targetId);
      if (byId) return byId;
    }

    // 2. Khớp phụ theo tên hoặc shortName
    const fromProps = sourceList.find(
      (c) =>
        (btnConfig.shortName && c.name?.toLowerCase().includes(btnConfig.shortName.toLowerCase())) ||
        (btnConfig.name && btnConfig.name.toLowerCase().includes(c.name?.toLowerCase()))
    );
    if (fromProps) return fromProps;

    return DEFAULT_CHARACTERS_INFO[btnConfig.key] || {
      id: targetId || btnConfig.key,
      name: btnConfig.name,
      type: 'Fighter',
      difficulty: 3,
      description: 'Nhân vật võ đài Idol Showdown'
    };
  };

  const currentChar = activeChar || selectedCharacter || resolveCharacter(CHARACTER_SELECT_BUTTONS.find((b) => b.key === 'fubuki'));

  // Khung xem trước bên trái (giống màn chọn trong game): nhân vật đang rê chuột, hoặc nhân vật rê chuột gần nhất
  // Như con trỏ trong game: luôn có 1 nhân vật đang xem trước (mặc định nhân vật vừa chọn, không có thì Fubuki)
  const [previewKey, setPreviewKey] = useState(() => (
    CHARACTER_SELECT_BUTTONS.find((b) => b.name === selectedCharacter?.name)?.key || 'fubuki'
  ));
  const previewBtn = CHARACTER_SELECT_BUTTONS.find((b) => b.key === previewKey) || null;
  // vị trí từng ảnh của khung xem trước theo canvas 1920x1080 của game (database/tools/extract_css_preview.js)
  const previewData = previewBtn ? selectPreview.characters[previewBtn.key] : null;
  // Bảng thông tin bên phải đi theo nhân vật đang xem trước
  const infoChar = previewBtn ? resolveCharacter(previewBtn) : null;

  // Mở frame data của 1 nhân vật
  const openDetail = (char) => {
    if (!char) return;
    setActiveChar(char);
    if (onSelectCharacter) onSelectCharacter(char);
    setViewMode('detail');
  };

  const handleSlotClick = (btnConfig) => {
    // Ô Random: chọn ngẫu nhiên 1 trong 13 nhân vật như trong game
    const target = btnConfig.isRandom
      ? CHARACTER_SELECT_BUTTONS[Math.floor(Math.random() * CHARACTER_SELECT_BUTTONS.length)]
      : btnConfig;
    // Màn cảm ứng không có rê chuột: chạm lần đầu chỉ xem thông tin, chạm lại ô đó mới mở
    if (!btnConfig.isRandom && window.matchMedia?.('(hover: none)').matches && previewKey !== btnConfig.key) {
      setPreviewKey(btnConfig.key);
      preloadCharacterByName(btnConfig.name);
      return;
    }
    openDetail(resolveCharacter(target));
  };

  const handleSlotMouseEnter = (btnConfig) => {
    setHoveredButtonKey(btnConfig.key);
    if (!btnConfig.isRandom) {
      setPreviewKey(btnConfig.key);
      preloadCharacterByName(btnConfig.name);
    }
  };

  const handleSlotMouseLeave = () => {
    setHoveredButtonKey(null);
  };

  // Mở modal sửa thông tin nhân vật (Admin)
  const handleOpenEditChar = (char) => {
    if (!char) return;
    setActiveChar(char);
    setCharForm({
      name: char.name || '',
      type: char.type || 'Fighter',
      difficulty: char.difficulty ?? 3,
      debut_date: char.debut_date ? char.debut_date.slice(0, 10) : '',
      description: char.description || '',
    });
    setIsEditingChar(true);
  };

  // Đóng modal sửa; không cho đóng khi đang lưu để tránh mở lại sửa tiếp trong lúc request cũ chưa xong
  const closeEditChar = () => {
    if (isSavingChar) return;
    setIsEditingChar(false);
  };

  // Lưu thông tin nhân vật đã sửa (Admin)
  const handleSaveChar = async (e) => {
    e.preventDefault();
    if (isSavingChar) return;
    const charId = Number(currentChar?.id);
    if (!Number.isInteger(charId) || charId <= 0) {
      // Trước đây trường hợp này chỉ sửa trên giao diện rồi đóng modal mà không lưu gì -> báo rõ cho admin
      alert('Không xác định được nhân vật trong cơ sở dữ liệu nên chưa thể lưu. Hãy tải lại trang rồi thử lại.');
      return;
    }

    setIsSavingChar(true);
    try {
      const form = new FormData();
      Object.entries(charForm).forEach(([key, val]) => {
        if (val !== undefined && val !== null) form.append(key, val);
      });

      const res = await characterApi.update(charId, form);
      const updated = res.character || { ...currentChar, ...charForm };

      // Cập nhật ngay vào activeChar và danh sách cục bộ charList
      setActiveChar(updated);
      setCharList((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      if (onSelectCharacter) onSelectCharacter(updated);
      if (onCharacterUpdated) onCharacterUpdated();
      setIsEditingChar(false);
    } catch (err) {
      alert('Không thể lưu thông tin nhân vật: ' + err.message);
    } finally {
      setIsSavingChar(false);
    }
  };

  // Nếu đang ở chế độ xem chi tiết Frame Data toàn cảnh (Phương án A)
  if (viewMode === 'detail') {
    return (
      <CharacterDetailView
        character={currentChar}
        isAuthenticated={isAuthenticated}
        glossaries={glossaries}
        onOpenGlossary={onOpenGlossary}
        onBack={() => setViewMode('diamond')}
        onCharacterUpdated={(updatedChar) => {
          if (updatedChar) {
            setActiveChar(updatedChar);
            setCharList((prev) => prev.map((c) => (c.id === updatedChar.id ? updatedChar : c)));
            if (onSelectCharacter) onSelectCharacter(updatedChar);
          }
          if (onCharacterUpdated) onCharacterUpdated();
        }}
      />
    );
  }

  return (
    <main className="figma-selection-screen" aria-label="Màn hình chọn nhân vật Idol Showdown">
      {viewMode === 'diamond' && (
        /* =========================================================
           FIGMA NODE 782:887: SELECTION SCREEN
           ========================================================= */
        <div className="figma-selection-stage">
          {/* Khung xem trước như màn chọn trong game: promo art + sprite pixel + logo tên (ẩn trên màn hẹp) */}
          {previewData && (
            <aside
              key={previewBtn.key}
              className="css-preview"
              style={{ '--center-gx': selectPreview.canvas.w / 2, '--panel-right': selectPreview.panelRight }}
              aria-hidden="true"
            >
              {/* art phóng to bị cắt trong lớp bọc riêng, sprite và logo được tràn ra ngoài cột */}
              <div className="css-preview-art-clip">
                <img
                  className="css-preview-art css-preview-game"
                  style={previewBoxStyle(previewData.portrait)}
                  src={`/select-preview/${previewBtn.key}/portrait.webp`}
                  alt=""
                />
              </div>
              <img
                className="css-preview-pixel css-preview-game"
                style={previewBoxStyle(previewData.idle)}
                src={`/select-preview/${previewBtn.key}/idle.png`}
                alt=""
              />
              <img
                className="css-preview-logo css-preview-game"
                style={previewBoxStyle(previewData.nameLogo)}
                src={`/select-preview/${previewBtn.key}/name.png`}
                alt=""
              />
            </aside>
          )}
          {/* Vùng chứa thiết kế chuẩn Figma (814.18px x 960.18px) */}
          <div className="figma-selection-box">
            {/* Hình thoi nền mờ khổng lồ trung tâm (Node 782:890: 814.18 x 814.18px xoay 45 độ, r: 25px) */}
            <div className="figma-central-diamond" aria-hidden="true" />

            {/* Tiêu đề "IDOL SELECT" như màn chọn nhân vật trong game (Idol-Select-Text); logo trên thanh menu vẫn về trang chủ */}
            <h1 className="figma-selection-title">
              <img src={idolSelectText} alt="Idol Select - Chọn nhân vật" draggable={false} />
            </h1>

            {/* Cụm 13 nút bấm nhân vật (Node 782:892: Group 'Hovering Button' 528 x 597px) */}
            <div className="figma-button-cluster" aria-label="Lưới chọn nhân vật">
              {CHARACTER_SELECT_SLOTS.map((btn) => {
                const isHovered = hoveredButtonKey === btn.key;
                // Tính toạ độ phần trăm chính xác theo kích thước cụm 528.06 x 597.05px
                const leftPercent = (btn.x / FIGMA_BUTTON_CLUSTER.width) * 100;
                const topPercent = (btn.y / FIGMA_BUTTON_CLUSTER.height) * 100;
                const widthPercent = (FIGMA_BUTTON_CLUSTER.buttonWidth / FIGMA_BUTTON_CLUSTER.width) * 100;

                return (
                  <button
                    type="button"
                    key={btn.key}
                    id={`btn-char-${btn.key}`}
                    className={`figma-char-slot ${isHovered ? 'is-hovered' : ''}`}
                    style={{
                      left: `${leftPercent}%`,
                      top: `${topPercent}%`,
                      width: `${widthPercent}%`,
                    }}
                    onClick={() => handleSlotClick(btn)}
                    onMouseEnter={() => handleSlotMouseEnter(btn)}
                    onMouseLeave={handleSlotMouseLeave}
                    onFocus={() => handleSlotMouseEnter(btn)}
                    onBlur={handleSlotMouseLeave}
                    aria-label={btn.isRandom ? 'Chọn ngẫu nhiên 1 nhân vật' : `Chọn nhân vật ${btn.name}`}
                    title={btn.isRandom ? 'Ngẫu nhiên' : btn.name}
                  >
                    {/* Ảnh nút: Trạng thái Default & Hover với viền stroke 5px sắc nét từ asset */}
                    <img
                      src={isHovered ? btn.hoverImg : btn.defaultImg}
                      alt={btn.name}
                      className="figma-char-slot-img"
                      loading="eager"
                      draggable={false}
                    />
                  </button>
                );
              })}
            </div>

            {/* Nút Admin Thêm nhân vật (+) ở góc phải (Figma Node 672:891) */}
            {isAuthenticated && (
              <button
                type="button"
                className="figma-admin-add-btn"
                onClick={onAddNewCharacter}
                aria-label="Thêm nhân vật mới"
                title="Thêm Slot Nhân Vật Mới (Admin)"
              >
                +
              </button>
            )}

            {/* Nút Admin nhập frame data từ file JSON trích từ game */}
            {isAuthenticated && (
              <button
                type="button"
                className="figma-admin-import-btn"
                onClick={() => setIsFrameImportOpen(true)}
                title="Nhập frame data từ file JSON (Admin)"
              >
                Nhập frame data
              </button>
            )}
            {isAuthenticated && (
              <button
                type="button"
                className="figma-admin-import-btn figma-admin-import-btn--second"
                onClick={() => setIsProfileImportOpen(true)}
                title="Nhập loại, độ khó, ngày debut, mô tả của các nhân vật (Admin)"
              >
                Nhập thông tin
              </button>
            )}
          </div>

          {/* Bảng thông tin bên phải: nhân vật đang xem trước (trên màn hẹp nằm dưới lưới) */}
          {infoChar && (
            <aside className="css-info" key={`info-${previewKey}`} aria-live="polite">
              <section className="figma-showcase-info-card">
                <div className="figma-showcase-decor" aria-hidden="true">
                  <img className="figma-showcase-frame" src={selectionFrame} alt="" />
                  <img className="figma-showcase-polygon" src={selectionPolygon} alt="" />
                </div>

                <div className="figma-showcase-text-content">
                  <div className="figma-showcase-header-row">
                    <h2 className="figma-showcase-title">Thông tin cơ bản:</h2>
                    {isAuthenticated && (
                      <button
                        type="button"
                        className="figma-showcase-edit-btn"
                        onClick={() => handleOpenEditChar(infoChar)}
                        title="Sửa thông tin nhân vật (Admin)"
                      >
                        ✎ Sửa thông tin
                      </button>
                    )}
                  </div>
                  <h3 className="figma-showcase-char-name">{infoChar.name}</h3>

                  <div className="figma-showcase-props">
                    <p>
                      <strong>Ngày debut :</strong>{' '}
                      {infoChar.debut_date ? new Date(infoChar.debut_date).toLocaleDateString('vi-VN') : '05/05/2023'}
                    </p>
                    <p>
                      <strong>Mô tả :</strong>{' '}
                      {/* pre-line: giữ các dòng/đoạn admin đã xuống dòng trong mô tả */}
                      <span style={{ whiteSpace: 'pre-line' }}>
                        {infoChar.description || 'Bậc thầy chiến đấu của Hololive!'}
                      </span>
                    </p>
                    <p>
                      <strong>Phân loại :</strong> {infoChar.type || 'well-rounded (shoto)'}
                    </p>
                    <p className="figma-showcase-difficulty">
                      <strong>Độ khó :</strong>{' '}
                      {'★'.repeat(Math.min(6, Math.max(1, infoChar.difficulty || 1)))}
                      {'☆'.repeat(Math.max(0, 6 - Math.min(6, Math.max(1, infoChar.difficulty || 1))))}
                    </p>
                  </div>
                </div>
              </section>
            </aside>
          )}
        </div>
      )}

      {/* Modal chỉnh sửa thông tin nhân vật (Admin) */}
      {isEditingChar && (
        <div className="figma-char-edit-backdrop" onClick={closeEditChar}>
          <div className="figma-char-edit-card" onClick={(e) => e.stopPropagation()}>
            <div className="figma-char-edit-header">
              <h3>Sửa thông tin: {currentChar?.name}</h3>
              <button
                type="button"
                className="figma-char-edit-close-btn"
                onClick={closeEditChar}
                disabled={isSavingChar}
                title="Đóng"
              >
                ✕
              </button>
            </div>

            <form className="figma-char-edit-form" onSubmit={handleSaveChar}>
              <div className="figma-char-edit-field">
                <label htmlFor="edit-char-name">Tên nhân vật:</label>
                <input
                  id="edit-char-name"
                  type="text"
                  value={charForm.name}
                  onChange={(e) => setCharForm({ ...charForm, name: e.target.value })}
                  required
                />
              </div>

              <div className="figma-char-edit-field">
                <label htmlFor="edit-char-type">Phong cách / Phân loại (Style):</label>
                <input
                  id="edit-char-type"
                  type="text"
                  value={charForm.type}
                  onChange={(e) => setCharForm({ ...charForm, type: e.target.value })}
                  placeholder="ví dụ: Zoner / Chemist, Rushdown / Shoto..."
                  required
                />
                <div className="figma-char-edit-presets">
                  <span>Gợi ý:</span>
                  {['Zoner', 'Rushdown', 'Grappler', 'Shoto', 'Balanced', 'Mixup', 'Trapper', 'Duelist'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      className="preset-tag-btn"
                      onClick={() => setCharForm({ ...charForm, type: p })}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="figma-char-edit-row">
                <div className="figma-char-edit-field">
                  <label htmlFor="edit-char-difficulty">Độ khó (1 - 6):</label>
                  <select
                    id="edit-char-difficulty"
                    value={charForm.difficulty}
                    onChange={(e) => setCharForm({ ...charForm, difficulty: Number(e.target.value) })}
                  >
                    <option value={1}>★☆☆☆☆☆ (1/6 - Rất dễ / Nhập môn)</option>
                    <option value={2}>★★☆☆☆☆ (2/6 - Dễ)</option>
                    <option value={3}>★★★☆☆☆ (3/6 - Trung bình)</option>
                    <option value={4}>★★★★☆☆ (4/6 - Khá khó)</option>
                    <option value={5}>★★★★★☆ (5/6 - Khó / Kỹ thuật cao)</option>
                    <option value={6}>★★★★★★ (6/6 - Cực khó / Chuyên sâu)</option>
                  </select>
                </div>

                <div className="figma-char-edit-field">
                  <label htmlFor="edit-char-debut">Ngày Debut:</label>
                  <input
                    id="edit-char-debut"
                    type="date"
                    value={charForm.debut_date}
                    onChange={(e) => setCharForm({ ...charForm, debut_date: e.target.value })}
                  />
                </div>
              </div>

              <div className="figma-char-edit-field">
                <label htmlFor="edit-char-description">Mô tả nhân vật:</label>
                <textarea
                  id="edit-char-description"
                  rows={3}
                  value={charForm.description}
                  onChange={(e) => setCharForm({ ...charForm, description: e.target.value })}
                  placeholder="Mô tả phong cách, nét đặc trưng chiến đấu..."
                />
              </div>

              <div className="figma-char-edit-actions">
                <button type="submit" className="figma-btn-save-char" disabled={isSavingChar}>
                  {isSavingChar ? 'Đang lưu...' : 'Lưu thông tin'}
                </button>
                <button
                  type="button"
                  className="figma-btn-cancel-char"
                  onClick={closeEditChar}
                  disabled={isSavingChar}
                >
                  Hủy
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal nhập frame data từ file JSON (Admin) */}
      <FrameDataJsonImportModal
        isOpen={isFrameImportOpen}
        onClose={() => setIsFrameImportOpen(false)}
      />

      {/* Modal nhập thông tin nhân vật (Admin) */}
      <CharacterProfileImportModal
        isOpen={isProfileImportOpen}
        onClose={() => setIsProfileImportOpen(false)}
        onSuccess={() => { if (onCharacterUpdated) onCharacterUpdated(); }}
      />
    </main>
  );
}

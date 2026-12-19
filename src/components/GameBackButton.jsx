import { useState } from 'react';
import DotPattern from './collab/DotPattern';
import './GameBackButton.css';

// Nút quay lại / về trang chủ dùng chung: nút của menu tạm dừng trong game (Lobby-Bar).
// Rê chuột / focus = trạng thái đang chọn như nút EXIT: viền xanh + nền chấm bi chuyển động.
export default function GameBackButton({ label = 'Quay lại', onClick, className = '', title, ariaLabel }) {
  const [active, setActive] = useState(false);

  return (
    <button
      type="button"
      className={`game-back-btn ${className}`.trim()}
      onClick={onClick}
      onPointerEnter={() => setActive(true)}
      onPointerLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      title={title}
      aria-label={ariaLabel}
    >
      <DotPattern running={active} />
      {label}
    </button>
  );
}

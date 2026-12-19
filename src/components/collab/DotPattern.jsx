import { useEffect, useRef } from 'react';

// Nền chấm bi chuyển động của nút đang chọn trong menu game (nút EXIT / RESTART của menu tạm dừng).
// Game vẽ bằng Shader Graph UIDotPattern; bản export chỉ còn tham số của material nên vẽ lại theo đó:
// lưới chấm xoay 33°, trôi sang trái (ScrollSpeed -0.1), cỡ chấm (ScaleMod 0.9) phập phồng theo sóng (WaveSpeed 2).
const ANGLE = (33 * Math.PI) / 180;
const COS = Math.cos(ANGLE);
const SIN = Math.sin(ANGLE);

export const prefersStill = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

// Vẽ 1 khung hình lên canvas (dùng chung cho <DotPattern> và hiệu ứng tự gắn vào nút/tab ở GameDotEffects).
// Nút cao/rộng hơn nút Quay lại (thẻ patch, ô collab) thì giới hạn cỡ lưới để chấm không quá to.
// opts.alpha / opts.scale: làm chấm mờ và nhỏ hơn (nút nhỏ, để chữ dễ đọc); mặc định giống nút Quay lại.
export function drawDotFrame(canvas, now, { alpha = 0.6, scale = 0.42 } = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!ctx || !w || !h) return;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = ctx.createLinearGradient(0, 0, w, 0);
  bg.addColorStop(0, '#020b10');
  bg.addColorStop(0.55, '#06303a');
  bg.addColorStop(1, '#0b4a55');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const t = now / 1000;
  const span = Math.min(w, 260);
  const step = Math.min(h, 44) * scale;
  const cx = w / 2 - 0.1 * span * t;
  const cy = h / 2;
  // Khoảng chỉ số lưới phủ hết khung sau khi xoay
  const us = [];
  const vs = [];
  for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) {
    us.push((x - cx) * COS + (y - cy) * SIN);
    vs.push(-(x - cx) * SIN + (y - cy) * COS);
  }
  ctx.fillStyle = `rgba(45, 212, 191, ${alpha})`;
  for (let i = Math.floor(Math.min(...us) / step) - 1; i <= Math.ceil(Math.max(...us) / step) + 1; i++) {
    for (let j = Math.floor(Math.min(...vs) / step) - 1; j <= Math.ceil(Math.max(...vs) / step) + 1; j++) {
      const u = i * step;
      const v = j * step;
      const x = cx + u * COS - v * SIN;
      const y = cy + u * SIN + v * COS;
      const r = step * 0.5 * 0.9 * (0.5 + 0.5 * Math.sin((x / span) * Math.PI * 3 - t * 2));
      if (r < 0.5) continue;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export default function DotPattern({ running = false, className = 'dot-fx' }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const still = prefersStill();
    let raf = 0;

    const draw = (now) => {
      drawDotFrame(canvas, still ? 0 : now);
      if (running && !still) raf = requestAnimationFrame(draw);
    };

    if (running) raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

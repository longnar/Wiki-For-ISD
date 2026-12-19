import { useEffect } from 'react';
import { drawDotFrame, prefersStill } from './collab/DotPattern';

// Gắn hiệu ứng chọn của nút Quay lại (viền xanh + nền chấm bi chuyển động, shader UIDotPattern của game)
// cho mọi nút / tab trong các trang mà không phải sửa từng component:
// - mục đang chọn (ACTIVE): luôn có hiệu ứng;
// - nút / tab khác (HOVER): có hiệu ứng khi rê chuột hoặc focus bàn phím.
// Không áp cho thanh menu trên cùng. Một vòng requestAnimationFrame vẽ chung cho mọi canvas đang bật.
const ACTIVE = [
  '.figma-glossary-card.active',
  '.figma-glossary-child-card.active',
  '.figma-detail-filter-btn.active',
  '.figma-view-mode-btn.active',
  '.figma-news-patch-item.active',
  '.collab-tile.active',
  '.report-category-pill.active',
  '.admin-status-tab.active',
].join(',');

const HOVER = [
  '.figma-glossary-card',
  '.figma-glossary-child-card',
  '.figma-glossary-related-chip:not(.is-static)',
  '.figma-glossary-subterm-mini-card',
  '.figma-glossary-switch-page-btn',
  '.figma-glossary-add-btn',
  '.glossary-hub .glossary-panel',
  '.figma-detail-filter-btn',
  '.figma-view-mode-btn',
  '.figma-news-patch-item',
  '.figma-news-add-btn',
  '.collab-tile',
  '.figma-admin-add-btn',
  '.figma-admin-import-btn',
  '.figma-showcase-edit-btn',
  '.report-category-pill',
  '.admin-status-tab',
  '.report-btn-cancel',
  '.report-btn-submit:not(:disabled)',
].join(',');

const CANVAS_CLASS = 'dot-fx-auto';
// Nút nhỏ (thấp hơn 40px, chữ 15-18px): chấm mờ và nhỏ hơn để chữ không bị rối
const SMALL_HEIGHT = 40;
const SMALL_DOTS = { alpha: 0.35, scale: 0.34 };
const dotOptions = (host) => (host.clientHeight < SMALL_HEIGHT ? SMALL_DOTS : undefined);
const HOST_CLASS = 'has-dot-fx';
// Style định vị gắn thẳng vào canvas: React ghi đè cả thuộc tính class của nút khi đổi trạng thái (vd .active),
// nếu canvas chỉ dựa vào class của nút thì sẽ thành phần tử thường, mỗi khung hình vẽ to thêm và treo trang.
const CANVAS_STYLE = 'position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;border-radius:inherit;';

export default function GameDotEffects() {
  useEffect(() => {
    const still = prefersStill();
    const running = new Set();
    let hovered = null;
    let raf = 0;

    const loop = (now) => {
      running.forEach((host) => {
        const canvas = host.querySelector(`:scope > canvas.${CANVAS_CLASS}`);
        if (canvas && host.isConnected) {
          // React có thể vừa ghi đè class của nút -> gắn lại
          if (!host.classList.contains(HOST_CLASS)) host.classList.add(HOST_CLASS);
          drawDotFrame(canvas, still ? 0 : now, dotOptions(host));
        }
        else running.delete(host);
      });
      raf = running.size && !still ? requestAnimationFrame(loop) : 0;
    };

    const start = (host) => {
      if (!host || running.has(host)) return;
      let canvas = host.querySelector(`:scope > canvas.${CANVAS_CLASS}`);
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.className = CANVAS_CLASS;
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.cssText = CANVAS_STYLE;
        host.prepend(canvas);
      }
      host.classList.add(HOST_CLASS);
      running.add(host);
      drawDotFrame(canvas, still ? 0 : performance.now(), dotOptions(host));
      if (!raf && !still) raf = requestAnimationFrame(loop);
    };

    const stop = (host) => {
      if (!host || host === hovered || host.matches(ACTIVE)) return;
      running.delete(host);
      host.classList.remove(HOST_CLASS);
      host.querySelector(`:scope > canvas.${CANVAS_CLASS}`)?.remove();
    };

    // Mục đang chọn: quét lại mỗi khi DOM / class thay đổi
    const syncActive = () => {
      document.querySelectorAll(ACTIVE).forEach(start);
      running.forEach((host) => host.classList.add(HOST_CLASS));
      running.forEach((host) => stop(host));
    };

    const onOver = (e) => {
      const host = e.target.closest?.(HOVER);
      if (host === hovered) return;
      const prev = hovered;
      hovered = host;
      stop(prev);
      start(host);
    };
    const onOut = (e) => {
      if (!hovered) return;
      if (e.relatedTarget && hovered.contains(e.relatedTarget)) return;
      const prev = hovered;
      hovered = null;
      stop(prev);
    };

    let pending = 0;
    const observer = new MutationObserver(() => {
      if (pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        syncActive();
      });
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    syncActive();

    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerout', onOut);
    document.addEventListener('focusin', onOver);
    document.addEventListener('focusout', onOut);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
      cancelAnimationFrame(pending);
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onOut);
      document.removeEventListener('focusin', onOver);
      document.removeEventListener('focusout', onOut);
      running.forEach((host) => {
        host.classList.remove(HOST_CLASS);
        host.querySelector(`:scope > canvas.${CANVAS_CLASS}`)?.remove();
      });
    };
  }, []);

  return null;
}

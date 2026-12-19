import React from 'react';
import './Footer.css';
import gameLogo from '../assets/branding/IdolShowdownNF_logo.png';

export default function Footer({ onNavigate, onOpenReport }) {
  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  return (
    <footer className="main-footer" aria-label="Chân trang">
      <div className="footer-container">
        {/* Cột 1: Giới thiệu & Nhận diện */}
        <div className="footer-col footer-brand">
          <div className="footer-logo-wrap">
            <img src={gameLogo} alt="Idol Showdown Wiki" className="footer-logo" />
          </div>
          <p className="footer-desc">
            Wiki tiếng Việt do fan làm: frame data, thuật ngữ và patch notes của Idol Showdown.
          </p>
        </div>

        {/* Cột 2: Điều hướng nhanh */}
        <div className="footer-col">
          <h4 className="footer-heading">Trong wiki</h4>
          <ul className="footer-links">
            <li>
              <button type="button" onClick={() => onNavigate?.('selection')}>
                Nhân vật và frame data
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate?.('collab')}>
                Collab
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate?.('glossary-basic')}>
                Thuật ngữ cơ bản
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate?.('glossary-advanced')}>
                Thuật ngữ nâng cao
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate?.('news')}>
                Patch notes
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate?.('contacts')}>
                Liên hệ
              </button>
            </li>
            {onOpenReport && (
              <li>
                <button type="button" onClick={onOpenReport}>
                  Báo lỗi, góp ý
                </button>
              </li>
            )}
          </ul>
        </div>

        {/* Cột 3: Liên kết cộng đồng */}
        <div className="footer-col">
          <h4 className="footer-heading">Kênh chính thức</h4>
          <ul className="footer-links">
            <li>
              <a
                href="https://store.steampowered.com/app/1742020/Idol_Showdown/"
                target="_blank"
                rel="noreferrer"
              >
                Tải game trên Steam ↗
              </a>
            </li>
            <li>
              <a
                href="https://x.com/IdolShowdown"
                target="_blank"
                rel="noreferrer"
              >
                X / Twitter (@IdolShowdown) ↗
              </a>
            </li>
            <li>
              <a
                href="https://www.youtube.com/@IdolShowdown"
                target="_blank"
                rel="noreferrer"
              >
                YouTube Besto Game Team ↗
              </a>
            </li>
            <li>
              <a
                href="https://discord.gg/Kubkah7Ut"
                target="_blank"
                rel="noreferrer"
              >
                Discord (quốc tế) ↗
              </a>
            </li>
          </ul>
        </div>

        {/* Cột 4: Dự án mã nguồn mở & Pháp lý */}
        <div className="footer-col">
          <h4 className="footer-heading">Mã nguồn</h4>
          <ul className="footer-links">
            <li>
              <a
                href="https://github.com/longnar/Wiki-For-ISD"
                target="_blank"
                rel="noreferrer"
              >
                GitHub ↗
              </a>
            </li>
          </ul>
          <p className="footer-disclaimer">
            Dự án fan, không thu lợi nhuận. Hình ảnh, âm thanh và nhân vật thuộc về <strong>Besto Games</strong> và <strong>COVER Corp</strong>.
          </p>
        </div>
      </div>

      {/* Dải chân trang cuối (Bottom Bar) */}
      <div className="footer-bottom-bar">
        <p className="footer-copyright">
          © {new Date().getFullYear()} Idol Showdown Wiki (fan project)
        </p>
        <button
          type="button"
          className="footer-back-to-top"
          onClick={scrollToTop}
          aria-label="Cuộn lên đầu trang"
        >
          <span>↑ Lên đầu trang</span>
        </button>
      </div>
    </footer>
  );
}

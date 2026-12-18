import HeaderSearchBar from './HeaderSearchBar'
import gameLogo from '../assets/branding/IdolShowdownNF_logo.png'

export default function SiteHeader({
  onNavigateHome,
  onNavigateSelection,
  onNavigateCollab,
  onNavigateGlossary,
  onNavigateNews,
  onNavigateContacts,
  onOpenReport,
  onOpenAdminReports,
  pendingReportsCount = 0,
  dbCharacters = [],
  searchGlossaries = [],
  searchNews = [],
  onSelectCharacter,
  onSelectGlossary,
  onSelectNews,
  isAuthenticated = false,
  onLogin,
  onLogout,
}) {
  return (
    <header className="site-header">
      {/* Brand logo ở góc trái */}
      <button
        type="button"
        className="header-brand-btn"
        onClick={onNavigateHome}
        aria-label="Về trang chủ"
      >
        <img src={gameLogo} alt="Idol Showdown Next Fest" className="header-brand-logo" />
      </button>

      {/* Cụm menu điều hướng bên phải */}
      <nav className="main-nav" aria-label="Điều hướng chính">
        {onNavigateSelection && (
          <button type="button" className="nav-link" onClick={onNavigateSelection}>
            Frame Data
          </button>
        )}
        {onNavigateCollab && (
          <button type="button" className="nav-link" onClick={onNavigateCollab}>
            Collab
          </button>
        )}
        {onNavigateGlossary && (
          <button type="button" className="nav-link" onClick={onNavigateGlossary}>
            Glossary
          </button>
        )}
        <a
          className="nav-link"
          href="https://www.idolshowdownreplay.games"
          target="_blank"
          rel="noopener noreferrer"
        >
          Replay
        </a>
        <button type="button" className="nav-link" onClick={onNavigateNews}>
          News
        </button>
        <button type="button" className="nav-link" onClick={onNavigateContacts}>
          Contacts
        </button>
        {onOpenReport && (
          <button type="button" className="nav-link" onClick={onOpenReport}>
            Report
          </button>
        )}
        {isAuthenticated && onOpenAdminReports && (
          <button
            type="button"
            className="nav-link header-report-btn"
            onClick={onOpenAdminReports}
            title="Quản lý báo cáo từ người dùng"
          >
            <span>QL Report</span>
            {pendingReportsCount > 0 && (
              <span className="header-report-badge">{pendingReportsCount}</span>
            )}
          </button>
        )}
        <HeaderSearchBar
          characters={dbCharacters}
          glossaries={searchGlossaries}
          news={searchNews}
          onSelectCharacter={onSelectCharacter}
          onSelectGlossary={onSelectGlossary}
          onSelectNews={onSelectNews}
        />
        <button
          type="button"
          className="login-trigger"
          onClick={isAuthenticated ? onLogout : onLogin}
        >
          {isAuthenticated ? 'Logout' : 'Login'}
        </button>
      </nav>
    </header>
  )
}


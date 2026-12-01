import { useState } from 'react';
import type { MouseEvent } from 'react';
import { useApp } from '../context/AppContext';

export function Navbar() {
  const { locale, setLocale, theme, toggleTheme, t, route, navigate, setSearchOpen } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (path: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    setMobileOpen(false);
    navigate(path);
  };

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <a href="/" className="brand-link" onClick={handleNav('/')}>
          <img src="/logo.svg" alt="" className="brand-logo" width={28} height={28} />
          <span className="brand-name">tauri-easy-updater</span>
          <span className="brand-version">v1.0.0</span>
        </a>

        <nav className="nav-links" aria-label="Primary">
          <a
            href="/docs/getting-started"
            className={`nav-link${route.page === 'docs' && route.slug !== 'architecture-and-security' && route.slug !== 'cli-reference' ? ' active' : ''}`}
            onClick={handleNav('/docs/getting-started')}
          >
            {t.nav.docs}
          </a>
          <a
            href="/#playground"
            className={`nav-link${route.page === 'landing' && route.hash === '#playground' ? ' active' : ''}`}
            onClick={handleNav('/#playground')}
          >
            {t.nav.playground}
          </a>
          <a
            href="/docs/architecture-and-security"
            className={`nav-link${route.page === 'docs' && route.slug === 'architecture-and-security' ? ' active' : ''}`}
            onClick={handleNav('/docs/architecture-and-security')}
          >
            {t.nav.security}
          </a>
          <a
            href="/docs/cli-reference"
            className={`nav-link${route.page === 'docs' && route.slug === 'cli-reference' ? ' active' : ''}`}
            onClick={handleNav('/docs/cli-reference')}
          >
            {t.nav.cli}
          </a>
        </nav>

        <div className="nav-actions">
          <button
            id="nav-search-btn"
            type="button"
            className="search-trigger"
            onClick={() => setSearchOpen(true)}
            aria-label={t.nav.searchPlaceholder}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
            </svg>
            <span className="search-label">{t.nav.searchPlaceholder}</span>
            <kbd className="kbd-hint">Ctrl K</kbd>
          </button>

          <div className="lang-switch" role="group" aria-label="Language">
            <button
              id="lang-en-btn"
              type="button"
              className="lang-btn"
              aria-pressed={locale === 'en'}
              onClick={() => setLocale('en')}
            >
              EN
            </button>
            <button
              id="lang-es-btn"
              type="button"
              className="lang-btn"
              aria-pressed={locale === 'es'}
              onClick={() => setLocale('es')}
            >
              ES
            </button>
          </div>

          <button
            id="theme-toggle-btn"
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={t.nav.toggleTheme}
            title={t.nav.toggleTheme}
          >
            {theme === 'dark' ? (
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="4" />
                <path
                  d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path
                  d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </button>

          <a
            href="https://github.com/MeaCore-Enterprise/tauri-easy-updater"
            target="_blank"
            rel="noopener noreferrer"
            className="icon-btn github-nav-link"
            aria-label={t.nav.github}
            title={t.nav.github}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.53 2.87 8.37 6.84 9.73.5.09.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.38-2.22-.26-4.55-1.14-4.55-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.3 9.3 0 0 1 12 6.84c.85 0 1.71.12 2.51.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.03 10.03 0 0 0 22 12.26C22 6.58 17.52 2 12 2z" />
            </svg>
          </a>

          <button
            id="mobile-menu-toggle"
            type="button"
            className="icon-btn mobile-menu-btn"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? t.nav.closeMenu : t.nav.openMenu}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              {mobileOpen ? (
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
              )}
            </svg>
          </button>
        </div>
      </div>

      <div className={`mobile-nav-panel${mobileOpen ? ' open' : ''}`}>
        <a
          href="/docs/getting-started"
          className="nav-link"
          onClick={handleNav('/docs/getting-started')}
        >
          {t.nav.docs}
        </a>
        <a href="/#playground" className="nav-link" onClick={handleNav('/#playground')}>
          {t.nav.playground}
        </a>
        <a
          href="/docs/architecture-and-security"
          className="nav-link"
          onClick={handleNav('/docs/architecture-and-security')}
        >
          {t.nav.security}
        </a>
        <a
          href="/docs/cli-reference"
          className="nav-link"
          onClick={handleNav('/docs/cli-reference')}
        >
          {t.nav.cli}
        </a>
        <a
          href="https://github.com/MeaCore-Enterprise/tauri-easy-updater"
          target="_blank"
          rel="noopener noreferrer"
          className="nav-link"
        >
          GitHub ↗
        </a>
      </div>
    </header>
  );
}

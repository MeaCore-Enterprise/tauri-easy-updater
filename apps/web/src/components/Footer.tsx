import type { MouseEvent } from 'react';
import { useApp } from '../context/AppContext';

export function Footer() {
  const { t, navigate } = useApp();

  const handleLink = (path: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(path);
  };

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <a href="/" className="brand-link" onClick={handleLink('/')}>
              <img src="/logo.svg" alt="" className="brand-logo" width={26} height={26} />
              <span className="brand-name">tauri-easy-updater</span>
            </a>
            <p className="footer-tagline">{t.footer.tagline}</p>
          </div>

          <div>
            <h3 className="footer-col-title">{t.footer.documentation}</h3>
            <ul className="footer-list">
              <li>
                <a href="/docs/getting-started" onClick={handleLink('/docs/getting-started')}>
                  {t.cta.getStarted}
                </a>
              </li>
              <li>
                <a
                  href="/docs/architecture-and-security"
                  onClick={handleLink('/docs/architecture-and-security')}
                >
                  {t.cta.threatModel}
                </a>
              </li>
              <li>
                <a href="/docs/rust-plugin-api" onClick={handleLink('/docs/rust-plugin-api')}>
                  Rust Plugin API
                </a>
              </li>
              <li>
                <a href="/docs/frontend-sdk" onClick={handleLink('/docs/frontend-sdk')}>
                  Frontend SDK
                </a>
              </li>
              <li>
                <a href="/docs/cli-reference" onClick={handleLink('/docs/cli-reference')}>
                  CLI (tauri-eu)
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="footer-col-title">{t.footer.packages}</h3>
            <ul className="footer-list">
              <li>
                <a
                  href="https://crates.io/crates/tauri-easy-updater"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  crates.io · tauri-easy-updater
                </a>
              </li>
              <li>
                <a
                  href="https://www.npmjs.com/package/@meacore/tauri-easy-updater"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  npm · @meacore/tauri-easy-updater
                </a>
              </li>
              <li>
                <a
                  href="https://www.npmjs.com/package/@meacore/tauri-easy-updater-cli"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  npm · @meacore/tauri-easy-updater-cli
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="footer-col-title">{t.footer.resources}</h3>
            <ul className="footer-list">
              <li>
                <a
                  href="https://github.com/MeaCore-Enterprise/tauri-easy-updater"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  GitHub Repository
                </a>
              </li>
              <li>
                <a
                  href="https://github.com/MeaCore-Enterprise/tauri-easy-updater/releases/tag/v1.0.0"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Release v1.0.0
                </a>
              </li>
              <li>
                <a href="/docs/security-policy" onClick={handleLink('/docs/security-policy')}>
                  SECURITY.md
                </a>
              </li>
              <li>
                <a href="/docs/changelog" onClick={handleLink('/docs/changelog')}>
                  CHANGELOG.md
                </a>
              </li>
              <li>
                <a href="/privacy" onClick={handleLink('/privacy')}>
                  {t.footer.privacyLink}
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>{t.footer.licenseNote}</span>
          <div className="footer-bottom-right">
            <a
              id="footer-privacy-badge"
              href="/privacy"
              className="privacy-badge"
              onClick={handleLink('/privacy')}
            >
              <span className="dot-verified" aria-hidden="true" />
              <span>{t.footer.privacyBadge}</span>
            </a>
            <span>v1.0.0</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

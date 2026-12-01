import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MouseEvent } from 'react';
import {
  DOC_GROUP_LABELS,
  DOC_PAGES,
  getAdjacentDocs,
  getDocBySlug,
} from '../content/docsRegistry';
import type { DocGroupId } from '../content/docsRegistry';
import { useApp } from '../context/AppContext';
import { renderMarkdownDocument } from '../utils/markdown';

const GROUP_ORDER: DocGroupId[] = ['fundamentals', 'reference', 'operations'];

interface DocsPageProps {
  slug: string;
}

export function DocsPage({ slug }: DocsPageProps) {
  const { locale, t, navigate } = useApp();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const doc = getDocBySlug(slug);
  const adjacent = useMemo(() => getAdjacentDocs(slug), [slug]);

  const rendered = useMemo(() => {
    if (!doc) return null;
    return renderMarkdownDocument(doc.content[locale], t.docs.copy);
  }, [doc, locale, t.docs.copy]);

  useEffect(() => {
    setSidebarOpen(false);
    if (doc) {
      document.title = `${doc.title[locale]} — tauri-easy-updater`;
    } else {
      document.title = `${t.docs.notFoundTitle} — tauri-easy-updater`;
    }
  }, [doc, locale, t.docs.notFoundTitle]);

  const handleLinkNav = (path: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setSidebarOpen(false);
    navigate(path);
  };

  const handleArticleClick = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const copyBtn = target.closest<HTMLButtonElement>('button[data-copy-code="true"]');
      if (copyBtn) {
        const block = copyBtn.closest('.md-code-block');
        const codeEl = block?.querySelector('pre code');
        const text = codeEl?.textContent ?? '';
        if (text && navigator.clipboard) {
          void navigator.clipboard.writeText(text).then(() => {
            copyBtn.textContent = t.docs.copied;
            copyBtn.classList.add('copied');
            window.setTimeout(() => {
              copyBtn.textContent = t.docs.copy;
              copyBtn.classList.remove('copied');
            }, 1800);
          });
        }
        return;
      }

      const internalAnchor = target.closest<HTMLAnchorElement>('a[data-internal-link="true"]');
      if (internalAnchor) {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const href = internalAnchor.getAttribute('href');
        if (!href) return;
        event.preventDefault();
        if (href.startsWith('#')) {
          const el = document.getElementById(decodeURIComponent(href.slice(1)));
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          navigate(href);
        }
      }
    },
    [navigate, t.docs.copied, t.docs.copy],
  );

  return (
    <div className="container docs-layout">
      <div className="docs-mobile-bar">
        <button
          id="docs-mobile-drawer-btn"
          type="button"
          className="btn btn-secondary btn-sm"
          aria-expanded={sidebarOpen}
          onClick={() => setSidebarOpen((prev) => !prev)}
        >
          {t.docs.menuButton}
        </button>
      </div>

      <aside
        className={`docs-sidebar${sidebarOpen ? ' mobile-open' : ''}`}
        aria-label={t.docs.allDocs}
      >
        {GROUP_ORDER.map((groupId) => {
          const items = DOC_PAGES.filter((page) => page.group === groupId);
          return (
            <div key={groupId} className="sidebar-group">
              <p className="sidebar-group-title">{DOC_GROUP_LABELS[groupId][locale]}</p>
              <ul className="sidebar-nav-list">
                {items.map((page) => (
                  <li key={page.slug}>
                    <a
                      href={`/docs/${page.slug}`}
                      className={`sidebar-link${page.slug === slug ? ' active' : ''}`}
                      aria-current={page.slug === slug ? 'page' : undefined}
                      onClick={handleLinkNav(`/docs/${page.slug}`)}
                    >
                      {page.title[locale]}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </aside>

      <article className="docs-article-wrap" onClick={handleArticleClick}>
        {!doc || !rendered ? (
          <div className="prose">
            <h1>{t.docs.notFoundTitle}</h1>
            <p>{t.docs.notFoundBody}</p>
            <p>
              <a
                href="/docs/getting-started"
                className="btn btn-primary btn-sm"
                style={{ color: '#ffffff', textDecoration: 'none' }}
                onClick={handleLinkNav('/docs/getting-started')}
              >
                {t.docs.backToDocs}
              </a>
            </p>
          </div>
        ) : (
          <>
            <nav className="docs-breadcrumb" aria-label="Breadcrumb">
              <a href="/docs/getting-started" onClick={handleLinkNav('/docs/getting-started')}>
                {t.docs.allDocs}
              </a>
              <span aria-hidden="true">/</span>
              <span>{DOC_GROUP_LABELS[doc.group][locale]}</span>
              <span aria-hidden="true">/</span>
              <span>{doc.title[locale]}</span>
            </nav>

            {doc.englishOnly && locale === 'es' && (
              <div className="docs-fallback-notice" role="note">
                {t.docs.englishOnlyNotice}
              </div>
            )}

            <div className="prose" dangerouslySetInnerHTML={{ __html: rendered.html }} />

            <div className="docs-footer">
              <a
                href={`https://github.com/MeaCore-Enterprise/tauri-easy-updater/blob/main/${doc.repoPath[locale]}`}
                target="_blank"
                rel="noopener noreferrer"
                className="docs-edit-link"
              >
                ↗ {t.docs.editOnGithub} ({doc.repoPath[locale]})
              </a>

              <div className="docs-pager">
                {adjacent.prev ? (
                  <a
                    href={`/docs/${adjacent.prev.slug}`}
                    className="pager-card prev"
                    onClick={handleLinkNav(`/docs/${adjacent.prev.slug}`)}
                  >
                    <span className="pager-dir">← {t.docs.previous}</span>
                    <span className="pager-title">{adjacent.prev.title[locale]}</span>
                  </a>
                ) : (
                  <div />
                )}

                {adjacent.next && (
                  <a
                    href={`/docs/${adjacent.next.slug}`}
                    className="pager-card next"
                    onClick={handleLinkNav(`/docs/${adjacent.next.slug}`)}
                  >
                    <span className="pager-dir">{t.docs.next} →</span>
                    <span className="pager-title">{adjacent.next.title[locale]}</span>
                  </a>
                )}
              </div>
            </div>
          </>
        )}
      </article>

      {rendered && rendered.headings.length > 0 && (
        <aside className="docs-toc" aria-label={t.docs.onThisPage}>
          <p className="toc-heading">{t.docs.onThisPage}</p>
          <ul className="toc-list">
            {rendered.headings.map((heading) => (
              <li key={heading.id}>
                <a
                  href={`#${heading.id}`}
                  className={`toc-link depth-${heading.depth}`}
                  onClick={(event) => {
                    event.preventDefault();
                    const el = document.getElementById(heading.id);
                    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  {heading.text}
                </a>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
}

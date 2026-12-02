import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { DOC_PAGES, searchDocs } from '../content/docsRegistry';
import { renderMarkdownDocument } from '../utils/markdown';

describe('tauri-easy-updater Web Portal', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.pushState({}, '', '/');
    window.scrollTo = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renders the editorial landing page in English and switches dynamically to Spanish', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Zero-shell auto-updates for Tauri v2, hardened by default/i,
      }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'ES' }));

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Actualizaciones sin shells para Tauri v2, blindadas por defecto/i,
      }),
    ).toBeTruthy();
    expect(document.documentElement.lang).toBe('es');
  });

  it('toggles dark and light editorial theme cleanly', () => {
    render(<App />);

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    const toggleBtn = document.getElementById('theme-toggle-btn');
    expect(toggleBtn).not.toBeNull();
    fireEvent.click(toggleBtn!);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('compiles all 9 documentation guides in EN & ES with valid TOC, rewritten links, and XSS sanitization', () => {
    expect(DOC_PAGES).toHaveLength(9);

    for (const doc of DOC_PAGES) {
      for (const locale of ['en', 'es'] as const) {
        const md = doc.content[locale];
        expect(md.trim().length, `${doc.slug} (${locale}) should not be empty`).toBeGreaterThan(
          100,
        );

        const rendered = renderMarkdownDocument(md, 'Copy');
        expect(rendered.html.length).toBeGreaterThan(100);
        expect(
          rendered.headings.length,
          `${doc.slug} (${locale}) should produce TOC headings`,
        ).toBeGreaterThan(0);

        // No broken raw relative .md links should remain in rendered HTML
        expect(rendered.html).not.toMatch(/href="[^"]*\.md(?:#[^"]*)?"/i);
        // No unrewritten relative ../ links should remain
        expect(rendered.html).not.toMatch(/href="\.\.\//i);
      }
    }

    // Verify XSS sanitization strips scripts and javascript: links
    const malicious = renderMarkdownDocument(
      'Hello <script>window.__xss=1</script> [click](javascript:alert(1))',
      'Copy',
    );
    expect(malicious.html).not.toContain('<script');
    expect(malicious.html).not.toContain('javascript:');
  });

  it('opens SearchModal with Ctrl+K, finds Ed25519 docs, and navigates to the article', () => {
    render(<App />);

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    const searchInput = document.getElementById('docs-search-input') as HTMLInputElement | null;
    expect(searchInput).not.toBeNull();

    fireEvent.change(searchInput!, { target: { value: 'Ed25519' } });
    const hits = searchDocs('Ed25519', 'en');
    expect(hits.length).toBeGreaterThan(0);

    // Regression: snake_case identifiers from prose and code blocks must stay searchable
    expect(searchDocs('lock_config', 'en').length).toBeGreaterThan(0);
    expect(searchDocs('lock_config', 'es').length).toBeGreaterThan(0);
    expect(searchDocs('CHECKSUM_MISMATCH', 'es').length).toBeGreaterThan(0);

    fireEvent.keyDown(window, { key: 'Enter' });

    expect(window.location.pathname).toMatch(/^\/docs\//);
    expect(screen.getByRole('article')).toBeTruthy();
  });

  it('runs the live playground with real UpdateBanner & UpdateModal, mandatory lock, error state, and download progress', () => {
    vi.useFakeTimers();
    render(<App />);

    const viewport = screen.getByTestId('playground-viewport');
    expect(viewport.textContent).toContain('1.4.0');

    // Close button exists when mandatory is false
    expect(within(viewport).getByRole('button', { name: 'Close' })).toBeTruthy();

    // Enable mandatory release -> close button must disappear and required badge appears
    const mandatoryCheckbox = document.getElementById('pg-mandatory-toggle') as HTMLInputElement;
    fireEvent.click(mandatoryCheckbox);
    expect(within(viewport).queryByRole('button', { name: 'Close' })).toBeNull();
    expect(viewport.textContent).toContain('Required update');

    // Switch to UpdateModal -> real dialog renders inside viewport
    fireEvent.click(document.getElementById('pg-variant-modal')!);
    expect(screen.getByRole('dialog')).toBeTruthy();

    // Trigger SHA-256 mismatch error -> real alert renders
    fireEvent.click(document.getElementById('pg-sim-error')!);
    expect(screen.getByRole('alert').textContent).toContain('CHECKSUM_MISMATCH');

    // Start streaming download -> real progressbar appears and advances
    fireEvent.click(document.getElementById('pg-sim-download')!);
    expect(screen.getByRole('progressbar')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1800);
    });
    expect(viewport.textContent).toMatch(/ready|Install now|Verifying/i);
  });

  it('navigates to /privacy in EN and ES with Chilean Ley 21.719 / GDPR disclosures and sets zero cookies', () => {
    render(<App />);

    const badge = document.getElementById('footer-privacy-badge');
    expect(badge).not.toBeNull();
    fireEvent.click(badge!);

    expect(window.location.pathname).toBe('/privacy');
    expect(
      screen.getByRole('heading', { level: 1, name: /Privacy & Zero-Cookie Policy/i }),
    ).toBeTruthy();
    expect(document.body.textContent).toContain('keylertamayo@gmail.com');
    expect(document.body.textContent).toContain('Law N° 21.719');

    fireEvent.click(screen.getByRole('button', { name: 'ES' }));
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Política de Privacidad y Uso de Almacenamiento Local/i,
      }),
    ).toBeTruthy();
    expect(document.body.textContent).toContain('Ley N° 21.719');
    expect(document.body.textContent).toContain('teu-theme');
    expect(document.cookie).toBe('');
  });
});

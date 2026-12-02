import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { UI_COPY } from '../i18n/ui';
import type { Locale, ThemeMode, UiDictionary } from '../i18n/ui';

export interface AppRoute {
  page: 'landing' | 'docs';
  slug?: string;
  hash?: string;
}

function parsePathname(pathname: string, hash: string): AppRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/docs') {
    return { page: 'docs', slug: 'getting-started', hash };
  }
  if (normalized.startsWith('/docs/')) {
    const slug = decodeURIComponent(normalized.slice('/docs/'.length));
    return { page: 'docs', slug: slug || 'getting-started', hash };
  }
  return { page: 'landing', hash };
}

function detectInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'en';
  try {
    const params = new URLSearchParams(window.location.search);
    const urlLang = params.get('lang');
    if (urlLang === 'es' || urlLang === 'en') {
      return urlLang;
    }
    const stored = window.localStorage.getItem('teu-locale');
    if (stored === 'es' || stored === 'en') {
      return stored;
    }
    if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('es')) {
      return 'es';
    }
  } catch {
    // Fallback to English if storage is unavailable
  }
  return 'en';
}

function detectInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const stored = window.localStorage.getItem('teu-theme');
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    // Fallback to dark theme
  }
  return 'dark';
}

interface AppContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
  t: UiDictionary;
  route: AppRoute;
  navigate: (to: string) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(detectInitialLocale);
  const [theme, setTheme] = useState<ThemeMode>(detectInitialTheme);
  const [searchOpen, setSearchOpen] = useState(false);
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined'
      ? parsePathname(window.location.pathname, window.location.hash)
      : { page: 'landing' },
  );

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem('teu-locale', next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem('teu-theme', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0c0e11' : '#f8f7f4');
    }
  }, [theme]);

  useEffect(() => {
    const base = 'https://tauri-easy-updater.pages.dev';
    const canonicalPath = route.page === 'docs' && route.slug ? `/docs/${route.slug}` : '/';
    const canonicalHref = `${base}${canonicalPath}`;
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl) {
      canonicalEl.setAttribute('href', canonicalHref);
    }
    const ogUrlEl = document.querySelector('meta[property="og:url"]');
    if (ogUrlEl) {
      ogUrlEl.setAttribute('content', canonicalHref);
    }

    const w = window as unknown as { dataLayer?: Array<Record<string, unknown>> };
    if (Array.isArray(w.dataLayer)) {
      w.dataLayer.push({
        event: 'page_view',
        page_path: canonicalPath,
        page_location: canonicalHref,
      });
    }
  }, [route]);

  const navigate = useCallback((to: string) => {
    if (typeof window === 'undefined') return;
    const url = new URL(to, window.location.origin);
    const nextPath = url.pathname;
    const nextHash = url.hash;
    const targetUrl = `${nextPath}${nextHash}`;
    if (`${window.location.pathname}${window.location.hash}` !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }
    setRoute(parsePathname(nextPath, nextHash));

    if (nextHash) {
      const id = decodeURIComponent(nextHash.slice(1));
      window.requestAnimationFrame(() => {
        const el = document.getElementById(id);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parsePathname(window.location.pathname, window.location.hash));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      locale,
      setLocale,
      theme,
      toggleTheme,
      t: UI_COPY[locale],
      route,
      navigate,
      searchOpen,
      setSearchOpen,
    }),
    [locale, setLocale, theme, toggleTheme, route, navigate, searchOpen],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside <AppProvider>');
  }
  return ctx;
}

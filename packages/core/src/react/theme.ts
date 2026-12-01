export type ThemePreference = 'light' | 'dark' | 'auto';

export function resolveTheme(theme: ThemePreference = 'auto'): 'light' | 'dark' {
  if (theme === 'auto' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // ignore
    }
  }
  return theme === 'auto' ? 'light' : theme;
}

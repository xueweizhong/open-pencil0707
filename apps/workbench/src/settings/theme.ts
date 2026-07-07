import type { AppResolvedTheme } from './app-settings-types';

export function getSystemTheme(fallback: AppResolvedTheme = 'light'): AppResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return fallback;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

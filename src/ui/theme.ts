import type { Theme } from '../city/palette';

const KEY = 'theme';
const read = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // private mode
  }
};

export const currentTheme = (): Theme => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

export function applyTheme(theme: Theme, remember: boolean) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f7f6fc' : '#07070d');
  if (!remember) return;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}

/** The saved choice, or dark: the site it belongs to is dark, and so is a city at night. */
export const initialTheme = (): Theme => (read() === 'light' ? 'light' : 'dark');

import * as React from 'react';
import { DARK_QUERY, THEME_STORAGE_KEY } from '#lib/theme-boot';

/**
 * Light / dark / system theme as a tiny external store: no provider to mount,
 * any component can read or change it. The choice is kept in localStorage and
 * applied as the `dark` class on <html>; `THEME_BOOT_SCRIPT` (lib/theme-boot.ts)
 * runs the same logic inline in index.html so the first paint is already right.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function readChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

function resolve(choice: ThemeChoice): ResolvedTheme {
  if (choice !== 'system') return choice;
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

function apply(choice: ThemeChoice) {
  const resolved = resolve(choice);
  const root = document.documentElement;
  // Switch without every element animating its colours at once.
  root.classList.add('theme-switching');
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
}

let choice: ThemeChoice = typeof window === 'undefined' ? 'system' : readChoice();

if (typeof window !== 'undefined') {
  window.matchMedia(DARK_QUERY).addEventListener('change', () => {
    if (choice === 'system') {
      apply(choice);
      emit();
    }
  });
  // Keep tabs in step when the choice changes in another tab.
  window.addEventListener('storage', (e) => {
    if (e.key !== THEME_STORAGE_KEY) return;
    choice = readChoice();
    apply(choice);
    emit();
  });
}

export function setTheme(next: ThemeChoice) {
  choice = next;
  try {
    if (next === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Private mode: the choice still applies for this page view.
  }
  apply(next);
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useTheme() {
  const theme = React.useSyncExternalStore(subscribe, () => choice, () => 'system' as ThemeChoice);
  const resolvedTheme = React.useSyncExternalStore(
    subscribe,
    () => resolve(choice),
    () => 'light' as ResolvedTheme,
  );
  return { theme, resolvedTheme, setTheme };
}

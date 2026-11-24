// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The owner's theme as CSS variables, shared by the respondent page and the
// editor's canvas so both look the same.
import type { CSSProperties } from 'react';
import type { Theme } from '@mitome/form-schema';

export const RADIUS: Record<Theme['radius'], string> = { none: '0px', small: '4px', medium: '8px', large: '14px', full: '999px' };

/** Fonts a form can use: the two Mitome already loads, and the device's own (no download). */
export const FONTS: Record<string, string> = {
  Geist: "'Geist Variable', ui-sans-serif, system-ui, sans-serif",
  'Geist Mono': "'Geist Mono Variable', ui-monospace, monospace",
  System: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
};

/**
 * Mitome's two signal colours on any form: kon navy for Midnight (network,
 * proof, "checked"), shu vermilion for the seal (recorded, won). Picked for the
 * theme's light or dark background so they read on either.
 */
const SIGNALS = {
  light: { midnight: '#23409a', seal: '#d4382a' },
  dark: { midnight: '#94a8ff', seal: '#ff6a52' },
} as const;

export function themeStyle(theme: Theme): CSSProperties {
  const signal = SIGNALS[theme.mode === 'dark' ? 'dark' : 'light'];
  return {
    '--form-midnight': signal.midnight,
    '--form-seal': signal.seal,
    '--form-bg': theme.colors.background,
    '--form-text': theme.colors.text,
    '--form-accent': theme.colors.accent,
    '--form-button-text': theme.colors.buttonText,
    '--form-radius': RADIUS[theme.radius],
    background: theme.colors.background,
    color: theme.colors.text,
    colorScheme: theme.mode,
    fontFamily: FONTS[theme.font] ?? FONTS['Geist'],
  } as CSSProperties;
}

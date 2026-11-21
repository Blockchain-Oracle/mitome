// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The owner's theme as CSS variables, shared by the respondent page and the
// editor's canvas so both look the same.
import type { CSSProperties } from 'react';
import type { Theme } from '@mitome/form-schema';

export const RADIUS: Record<Theme['radius'], string> = { none: '0px', small: '4px', medium: '8px', large: '14px', full: '999px' };

export function themeStyle(theme: Theme): CSSProperties {
  return {
    '--form-bg': theme.colors.background,
    '--form-text': theme.colors.text,
    '--form-accent': theme.colors.accent,
    '--form-button-text': theme.colors.buttonText,
    '--form-radius': RADIUS[theme.radius],
    background: theme.colors.background,
    color: theme.colors.text,
    colorScheme: theme.mode,
  } as CSSProperties;
}

import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import type { ThemeChoice } from '@mitome/ui/hooks/use-theme';

/** The three theme choices, shown in the account menu and the command menu. */
export const THEME_OPTIONS = [
  { value: 'system', label: 'System', icon: MonitorIcon },
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
] as const satisfies readonly { value: ThemeChoice; label: string; icon: typeof SunIcon }[];

import { FileTextIcon, LayoutTemplateIcon, SettingsIcon, type LucideIcon } from 'lucide-react';

/** Main places in the owner app; the sidebar and the command menu both read this. */
export const NAV_ITEMS = [
  { to: '/forms', label: 'Forms', icon: FileTextIcon, hotkey: 'f' },
  { to: '/templates', label: 'Templates', icon: LayoutTemplateIcon, hotkey: 't' },
  { to: '/settings', label: 'Settings', icon: SettingsIcon, hotkey: 's' },
] as const satisfies readonly { to: string; label: string; icon: LucideIcon; hotkey: string }[];

/** "G then F" style navigation, as in Linear and GitHub. */
export const GO_TO_PREFIX = 'g';
export const GO_TO_WINDOW_MS = 1_000;

export const QUERY_STALE_MS = 30_000;

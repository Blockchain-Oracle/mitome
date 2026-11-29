import { FileTextIcon, HouseIcon, InboxIcon, LayoutTemplateIcon, SettingsIcon, type LucideIcon } from 'lucide-react';

/** Main places in the owner app; the sidebar and the command menu both read this. */
export const NAV_ITEMS = [
  { to: '/home', label: 'Home', icon: HouseIcon, hotkey: 'h', inBar: true },
  { to: '/forms', label: 'Forms', icon: FileTextIcon, hotkey: 'f', inBar: true },
  { to: '/claims', label: 'Claims', icon: InboxIcon, hotkey: 'c', inBar: true },
  { to: '/templates', label: 'Templates', icon: LayoutTemplateIcon, hotkey: 't', inBar: true },
  // In the account menu, not the bar (as in Luma).
  { to: '/settings', label: 'Settings', icon: SettingsIcon, hotkey: 's', inBar: false },
] as const satisfies readonly { to: string; label: string; icon: LucideIcon; hotkey: string; inBar: boolean }[];

/** "G then F" style navigation, as in Linear and GitHub. */
export const GO_TO_PREFIX = 'g';
export const GO_TO_WINDOW_MS = 1_000;

export const QUERY_STALE_MS = 30_000;

/** Mitome's documentation (apps/docs, on its own address); set VITE_DOCS_URL where it lives elsewhere. */
export const DOCS_URL = (import.meta.env['VITE_DOCS_URL'] as string | undefined) ?? 'https://docs.mitome.84.46.247.92.sslip.io';

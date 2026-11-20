import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@mitome/ui/components/dropdown-menu';
import { SidebarMenuButton, useSidebar } from '@mitome/ui/components/sidebar';
import { useTheme, type ThemeChoice } from '@mitome/ui/hooks/use-theme';

export const THEME_OPTIONS = [
  { value: 'system', label: 'System', icon: MonitorIcon },
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
] as const satisfies readonly { value: ThemeChoice; label: string; icon: typeof SunIcon }[];

export function ThemeMenu() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { isMobile, state } = useSidebar();
  const Icon = resolvedTheme === 'dark' ? MoonIcon : SunIcon;
  const current = THEME_OPTIONS.find((o) => o.value === theme)!;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton tooltip="Theme" className="text-muted-foreground">
          <Icon />
          <span>Theme</span>
          <span className="ml-auto text-xs text-subtle-foreground group-data-[collapsible=icon]:hidden">{current.label}</span>
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={isMobile || state === 'expanded' ? 'top' : 'right'} align="start" className="w-44">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Theme</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemeChoice)}>
          {THEME_OPTIONS.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value}>
              <o.icon />
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

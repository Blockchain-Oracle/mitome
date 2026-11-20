import { useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronsUpDownIcon, LogOutIcon, MonitorIcon, SettingsIcon } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@mitome/ui/components/dropdown-menu';
import { SidebarMenuButton, useSidebar } from '@mitome/ui/components/sidebar';
import { useTheme, type ThemeChoice } from '@mitome/ui/hooks/use-theme';
import { authClient } from '@/lib/auth-client';
import { clearUnlockedKeys } from '@/features/keys/unlocked';
import { forgetKeys } from '@/features/keys/device-store';
import type { Me } from '@/lib/api';
import { THEME_OPTIONS } from './theme-menu';

const initials = (name: string, email: string) => (name.trim() || email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('');

/** Who's signed in and in which workspace; theme and sign-out. */
export function AccountMenu({ me }: { me: Me }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { theme, setTheme } = useTheme();
  const { isMobile, state } = useSidebar();

  const signOut = async () => {
    // Signing out also forgets this device's copy of the keys.
    await forgetKeys(me.user.id).catch(() => undefined);
    clearUnlockedKeys();
    await authClient.signOut();
    queryClient.clear();
    await navigate({ to: '/sign-in' });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton size="lg" tooltip={me.user.email} className="data-[state=open]:bg-sidebar-accent">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-background text-xs font-medium">{initials(me.user.name, me.user.email)}</span>
          <span className="grid min-w-0 flex-1 text-left leading-tight">
            <span className="truncate text-sm font-medium">{me.workspace?.name ?? 'No workspace'}</span>
            <span className="truncate text-xs text-muted-foreground">{me.user.email}</span>
          </span>
          <ChevronsUpDownIcon className="ml-auto size-4 text-muted-foreground" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={isMobile || state === 'expanded' ? 'top' : 'right'} align="start" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <span className="block text-sm font-medium">{me.user.name || me.user.email.split('@')[0]}</span>
          <span className="block truncate text-xs text-muted-foreground">{me.user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void navigate({ to: '/settings' })}>
          <SettingsIcon />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <MonitorIcon />
            Theme
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemeChoice)}>
              {THEME_OPTIONS.map((o) => (
                <DropdownMenuRadioItem key={o.value} value={o.value}>
                  <o.icon />
                  {o.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOutIcon />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

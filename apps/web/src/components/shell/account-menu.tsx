import { useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BookOpenIcon, KeyRoundIcon, LogOutIcon, MonitorIcon, SettingsIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@mitome/ui/components/dialog';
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
import { useTheme, type ThemeChoice } from '@mitome/ui/hooks/use-theme';
import { authClient } from '@/lib/auth-client';
import { clearUnlockedKeys } from '@/features/keys/unlocked';
import { forgetKeys } from '@/features/keys/device-store';
import type { Me } from '@/lib/api';
import { THEME_OPTIONS } from './theme-menu';
import { openKeepWorkspace } from '@/features/account/keep-workspace';
import { switchWorkspace } from '@/features/account/workspaces';
import { DOCS_URL } from '@/lib/constants';

const initials = (name: string, email: string) =>
  (name.trim() || email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join('');

/** The avatar at the end of the top bar: who's signed in, the workspace, settings, docs, theme and sign-out. */
export function AccountMenu({ me }: { me: Me }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { theme, setTheme } = useTheme();
  const guest = me.user.isGuest;
  const [confirmLeave, setConfirmLeave] = useState(false);
  // A guest has no email: say what they are instead of showing a placeholder address.
  // Kept with a passkey only: still on the guest placeholder address.
  const passkeyOnly = !guest && me.user.email.endsWith('@guest.mitome.invalid');
  const who = guest ? 'Guest · not kept yet' : passkeyOnly ? 'Signed in with a passkey' : me.user.email;

  const signOut = async () => {
    // Signing out also forgets this device's copy of the keys.
    await forgetKeys(me.user.id).catch(() => undefined);
    clearUnlockedKeys();
    await authClient.signOut();
    queryClient.clear();
    await navigate({ to: '/sign-in' });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Account: ${me.workspace?.name ?? 'No workspace'}`}
            title={`${me.workspace?.name ?? 'No workspace'} · ${who}`}
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,var(--seal-soft),var(--midnight-soft))] text-xs font-semibold text-foreground ring-1 ring-border outline-none transition-shadow hover:ring-border-strong focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:ring-border-strong"
          >
            {guest ? 'G' : initials(me.user.name, passkeyOnly ? '' : me.user.email)}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="bottom" align="end" className="w-64">
          <DropdownMenuLabel className="font-normal">
            <span className="block truncate text-sm font-medium">{me.workspace?.name ?? 'No workspace'}</span>
            <span className="block truncate text-xs text-muted-foreground">{guest ? 'Guest · not kept yet' : who}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {me.workspaces.length > 1 && (
            <>
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Workspaces</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={me.workspace?.id} onValueChange={(id) => id !== me.workspace?.id && void switchWorkspace(id)}>
                {me.workspaces.map((w) => (
                  <DropdownMenuRadioItem key={w.id} value={w.id} className="truncate">
                    {w.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
            </>
          )}
          {guest && (
            <DropdownMenuItem onSelect={openKeepWorkspace}>
              <KeyRoundIcon />
              Keep this workspace
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => void navigate({ to: '/settings' })}>
            <SettingsIcon />
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={DOCS_URL} target="_blank" rel="noreferrer">
              <BookOpenIcon />
              Docs
            </a>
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
          <DropdownMenuItem onSelect={() => (guest ? setConfirmLeave(true) : void signOut())}>
            <LogOutIcon />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirmLeave} onOpenChange={setConfirmLeave}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Leave the guest workspace?</DialogTitle>
            <DialogDescription>
              A guest workspace has no email or passkey to sign back in with. If you sign out now, its forms and answers stay where they are, but you can’t open them again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => void signOut()}>
              Sign out anyway
            </Button>
            <Button onClick={() => (setConfirmLeave(false), openKeepWorkspace())}>Keep it first</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

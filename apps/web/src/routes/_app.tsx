import { useEffect } from 'react';
import { Outlet, createFileRoute, redirect } from '@tanstack/react-router';
import { SidebarInset, SidebarProvider } from '@mitome/ui/components/sidebar';
import { Toaster } from '@mitome/ui/components/sonner';
import { TooltipProvider } from '@mitome/ui/components/tooltip';
import { AppSidebar } from '@/components/shell/app-sidebar';
import { AppHeader } from '@/components/shell/app-header';
import { CommandMenu } from '@/components/shell/command-menu';
import { useGoToHotkeys } from '@/components/shell/use-go-to-hotkeys';
import { useSidebarFolded } from '@/components/shell/sidebar-fold';
import { meQuery } from '@/features/account/queries';
import { shareWithNewMembers } from '@/features/keys/setup';
import { GuestBanner, KeepWorkspaceDialog, useKeptNotice } from '@/features/account/keep-workspace';

/**
 * The owner app: sidebar, header and a scrolling page. Respondent pages live
 * outside it. To get in you must be signed in, have set up your keys, and
 * have them unlocked on this device.
 */
export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context, location }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: '/sign-in', search: { redirect: location.href } });
    if (!me.setup.vault) throw redirect({ to: '/setup' });
    // Loaded here, not at the top: this guard is in the main bundle, which respondent pages share.
    const { unlockedKeys } = await import('@/features/keys/unlocked');
    const keys = await unlockedKeys(me.user.id);
    if (!keys) throw redirect({ to: '/unlock' });
    return { me, keys };
  },
  component: AppLayout,
});

// shadcn's sidebar remembers its state in this cookie; read it back on load.
const sidebarOpen = () => !document.cookie.split('; ').includes('sidebar_state=false');

function AppLayout() {
  useGoToHotkeys();
  const { me, keys } = Route.useRouteContext();
  useKeptNotice(me);
  const folded = useSidebarFolded();

  // Teammates who just set up their keys get the workspace owner key from whoever opens the app next.
  useEffect(() => {
    if (me.workspace && me.setup.myShare) void shareWithNewMembers(me.workspace.id, keys).catch(() => undefined);
  }, [me.workspace, me.setup.myShare, keys]);

  return (
    <TooltipProvider delayDuration={300}>
      <SidebarProvider defaultOpen={sidebarOpen()} folded={folded} className="h-svh">
        <AppSidebar me={me} />
        <SidebarInset className="min-w-0 overflow-hidden">
          <AppHeader />
          <GuestBanner me={me} />
          <div data-scroll-restoration-id="app-main" className="flex-1 overflow-y-auto">
            <Outlet />
          </div>
        </SidebarInset>
        <CommandMenu />
        <KeepWorkspaceDialog me={me} keys={keys} />
      </SidebarProvider>
      <Toaster position="bottom-right" />
    </TooltipProvider>
  );
}

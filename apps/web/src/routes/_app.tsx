import { Outlet, createFileRoute } from '@tanstack/react-router';
import { SidebarInset, SidebarProvider } from '@mitome/ui/components/sidebar';
import { Toaster } from '@mitome/ui/components/sonner';
import { TooltipProvider } from '@mitome/ui/components/tooltip';
import { AppSidebar } from '@/components/shell/app-sidebar';
import { AppHeader } from '@/components/shell/app-header';
import { CommandMenu } from '@/components/shell/command-menu';
import { useGoToHotkeys } from '@/components/shell/use-go-to-hotkeys';

/** The owner app: sidebar, header and a scrolling page. Respondent pages live outside it. */
export const Route = createFileRoute('/_app')({
  component: AppLayout,
});

// shadcn's sidebar remembers its state in this cookie; read it back on load.
const sidebarOpen = () => !document.cookie.split('; ').includes('sidebar_state=false');

function AppLayout() {
  useGoToHotkeys();
  return (
    <TooltipProvider delayDuration={300}>
      <SidebarProvider defaultOpen={sidebarOpen()} className="h-svh">
        <AppSidebar />
        <SidebarInset className="min-w-0 overflow-hidden md:peer-data-[variant=inset]:shadow-window">
          <AppHeader />
          <div data-scroll-restoration-id="app-main" className="flex-1 overflow-y-auto">
            <Outlet />
          </div>
        </SidebarInset>
        <CommandMenu />
      </SidebarProvider>
      <Toaster position="bottom-right" />
    </TooltipProvider>
  );
}

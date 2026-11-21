import { Link, useLocation } from '@tanstack/react-router';
import { BookOpenIcon, SearchIcon } from 'lucide-react';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@mitome/ui/components/sidebar';
import { Kbd, KbdGroup } from '@mitome/ui/components/kbd';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { DOCS_URL, NAV_ITEMS } from '@/lib/constants';
import { openCommandMenu } from './command-menu';
import { AccountMenu } from './account-menu';
import type { Me } from '@/lib/api';
import { modKey } from './platform';

export function AppSidebar({ me }: { me: Me }) {
  const pathname = useLocation({ select: (l) => l.pathname });
  // On phones the sidebar is a sheet over the page; picking a place closes it.
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnPhone = () => isMobile && setOpenMobile(false);

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className="h-9 gap-2.5 [--mark-cut:var(--sidebar)]">
              <Link to="/forms" onClick={closeOnPhone}>
                <MitomeMark className="size-5" />
                <span className="text-[15px] font-semibold tracking-tight">Mitome</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              <SidebarMenuItem>
                <SidebarMenuButton
                  variant="outline"
                  tooltip={`Search (${modKey}K)`}
                  onClick={() => {
                    closeOnPhone();
                    openCommandMenu();
                  }}
                  className="mb-2 text-muted-foreground"
                >
                  <SearchIcon />
                  <span>Search</span>
                  <KbdGroup className="ml-auto group-data-[collapsible=icon]:hidden max-md:hidden">
                    <Kbd>{modKey}</Kbd>
                    <Kbd>K</Kbd>
                  </KbdGroup>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {NAV_ITEMS.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton asChild tooltip={item.label} isActive={pathname.startsWith(item.to)}>
                    <Link to={item.to} onClick={closeOnPhone}>
                      <item.icon />
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Docs" className="text-muted-foreground">
              <a href={DOCS_URL} target="_blank" rel="noreferrer">
                <BookOpenIcon />
                <span>Docs</span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <AccountMenu me={me} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

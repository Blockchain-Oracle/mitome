import { Link, useLocation } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { BookOpenIcon, SearchIcon } from 'lucide-react';
import { claimsQuery } from '@/features/inbox/queries';
import { midnightStatus } from '@/features/forms/queries';
import { networkOf } from '@/lib/networks';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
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
import { MidnightMark } from '@mitome/ui/components/midnight-mark';

export function AppSidebar({ me }: { me: Me }) {
  const pathname = useLocation({ select: (l) => l.pathname });
  // On phones the sidebar is a sheet over the page; picking a place closes it.
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnPhone = () => isMobile && setOpenMobile(false);
  const openClaims = useQuery({ ...claimsQuery, select: (rows) => rows.filter((r) => !r.handledAt).length }).data ?? 0;
  const networks = useQuery(midnightStatus).data?.midnight.networks ?? [];

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className="h-9 gap-2.5">
              <Link to="/home" onClick={closeOnPhone}>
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
                  {item.to === '/claims' && openClaims > 0 && (
                    <SidebarMenuBadge className="bg-seal text-seal-foreground peer-hover/menu-button:text-seal-foreground peer-data-active/menu-button:text-seal-foreground" aria-label={`${openClaims} open`}>
                      {openClaims}
                    </SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          {networks.length > 0 && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild size="sm" tooltip={`Midnight: ${networks.map((n) => `${networkOf(n.network).short} ${n.status === 'ready' ? 'ready' : n.status}`).join(', ')}`} className="text-muted-foreground">
                <a href={`${DOCS_URL}/midnight`} target="_blank" rel="noreferrer">
                  <MidnightMark className="text-midnight" title="" aria-hidden />
                  <span className="truncate">
                    Midnight · {networks.map((n) => networkOf(n.network).short).join(', ')}
                  </span>
                  <span
                    aria-hidden
                    className={networks.every((n) => n.status === 'ready') ? 'ml-auto size-1.5 shrink-0 rounded-full bg-success' : 'ml-auto size-1.5 shrink-0 rounded-full bg-warning'}
                  />
                </a>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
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

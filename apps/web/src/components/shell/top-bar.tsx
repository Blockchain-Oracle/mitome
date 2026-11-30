import { useState } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { MenuIcon, PlusIcon, SearchIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@mitome/ui/components/sheet';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { Tooltip, TooltipContent, TooltipTrigger } from '@mitome/ui/components/tooltip';
import { cn } from '@mitome/ui/lib/utils';
import { claimsQuery } from '@/features/inbox/queries';
import { midnightStatus } from '@/features/forms/queries';
import { networkOf } from '@/lib/networks';
import { DOCS_URL, NAV_ITEMS } from '@/lib/constants';
import type { Me } from '@/lib/api';
import { openCommandMenu } from './command-menu';
import { AccountMenu } from './account-menu';
import { modKey } from './platform';

const BAR_ITEMS = NAV_ITEMS.filter((i) => i.inBar);

/**
 * The app's one bar, after Luma's: the mark, the few places you live in, then search,
 * Midnight's status, New form and you. No sidebar, so every page gets the full width.
 */
export function TopBar({ me }: { me: Me }) {
  const pathname = useLocation({ select: (l) => l.pathname });
  const [menuOpen, setMenuOpen] = useState(false);
  const openClaims = useQuery({ ...claimsQuery, select: (rows) => rows.filter((r) => !r.handledAt).length }).data ?? 0;
  const networks = useQuery(midnightStatus).data?.midnight.networks ?? [];
  const ready = networks.length > 0 && networks.every((n) => n.status === 'ready');

  const navLink = (item: (typeof NAV_ITEMS)[number], onPick?: () => void, big = false) => {
    const active = pathname.startsWith(item.to);
    return (
      <Link
        key={item.to}
        to={item.to}
        onClick={onPick}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'relative flex items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground',
          big ? 'h-11 text-[15px]' : 'h-8',
          active && 'text-foreground',
        )}
      >
        <item.icon className="size-4" />
        {item.label}
        {item.to === '/claims' && openClaims > 0 && (
          <span aria-label={`${openClaims} open`} className="ml-0.5 rounded-full bg-seal px-1.5 text-[11px] leading-[18px] font-semibold text-seal-foreground tabular-nums">
            {openClaims}
          </span>
        )}
      </Link>
    );
  };

  return (
    <header className="relative z-30 shrink-0 border-b">
      <div className="flex h-14 items-center gap-2 px-3 sm:px-5">
        <Link to="/home" className="mr-2 flex items-center gap-2 rounded-lg px-1 py-1" aria-label="Mitome home">
          <MitomeMark className="size-6" />
          <span className="hidden text-[15px] font-semibold tracking-tight sm:inline">Mitome</span>
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-0.5 md:flex">
          {BAR_ITEMS.map((item) => navLink(item))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={openCommandMenu} aria-label="Search">
                <SearchIcon />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Search {modKey}K</TooltipContent>
          </Tooltip>
          {networks.length > 0 && (
            <a
              href={`${DOCS_URL}/midnight`}
              target="_blank"
              rel="noreferrer"
              title={`Midnight: ${networks.map((n) => `${networkOf(n.network).short} ${n.status}`).join(', ')}`}
              className="hidden h-8 items-center gap-1.5 rounded-full border bg-background px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground lg:flex"
            >
              <MidnightMark className="size-3.5 text-midnight" title="" aria-hidden />
              {networks.map((n) => networkOf(n.network).short).join(' · ')}
              <span aria-hidden className={cn('size-1.5 rounded-full', ready ? 'bg-success' : 'bg-warning')} />
            </a>
          )}
          <Button asChild size="sm" className="max-sm:size-8 max-sm:px-0">
            <Link to="/forms/new" aria-label="New form">
              <PlusIcon />
              <span className="max-sm:hidden">New form</span>
            </Link>
          </Button>
          <AccountMenu me={me} />
          <Button variant="ghost" size="icon-sm" className="md:hidden" onClick={() => setMenuOpen(true)} aria-label="Menu">
            <MenuIcon />
          </Button>
        </div>
      </div>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" className="w-72 p-0">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle className="flex items-center gap-2 text-base">
              <MitomeMark className="size-5" /> Mitome
            </SheetTitle>
          </SheetHeader>
          <nav aria-label="Main" className="flex flex-col gap-0.5 p-3">
            {NAV_ITEMS.map((item) => navLink(item, () => setMenuOpen(false), true))}
            <a href={DOCS_URL} target="_blank" rel="noreferrer" className="flex h-11 items-center rounded-lg px-2.5 text-[15px] font-medium text-muted-foreground hover:text-foreground">
              Docs
            </a>
          </nav>
          {networks.length > 0 && (
            <p className="mx-5 mt-2 flex items-center gap-2 border-t pt-4 text-sm text-muted-foreground">
              <MidnightMark className="size-4 text-midnight" title="" aria-hidden />
              Midnight · {networks.map((n) => networkOf(n.network).short).join(', ')}
              <span aria-hidden className={cn('size-1.5 rounded-full', ready ? 'bg-success' : 'bg-warning')} />
            </p>
          )}
        </SheetContent>
      </Sheet>
    </header>
  );
}

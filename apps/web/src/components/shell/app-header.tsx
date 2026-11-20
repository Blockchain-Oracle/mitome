import { Fragment } from 'react';
import { Link, useMatches } from '@tanstack/react-router';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@mitome/ui/components/breadcrumb';
import { Separator } from '@mitome/ui/components/separator';
import { SidebarTrigger } from '@mitome/ui/components/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@mitome/ui/components/tooltip';
import { Kbd, KbdGroup } from '@mitome/ui/components/kbd';
import { modKey } from './platform';

/** Thin top bar: sidebar toggle and where you are. Page actions live in each page's header. */
export function AppHeader() {
  const crumbs = useMatches({
    select: (matches) =>
      matches
        .filter((m) => m.staticData.title)
        .map((m) => ({ id: m.id, title: (m.loaderData as { crumb?: string } | undefined)?.crumb ?? m.staticData.title!, pathname: m.pathname })),
  });

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
      <Tooltip>
        <TooltipTrigger asChild>
          <SidebarTrigger className="text-muted-foreground" />
        </TooltipTrigger>
        <TooltipContent side="bottom" className="flex items-center gap-2">
          Toggle sidebar
          <KbdGroup>
            <Kbd>{modKey}</Kbd>
            <Kbd>B</Kbd>
          </KbdGroup>
        </TooltipContent>
      </Tooltip>
      <Separator orientation="vertical" className="mr-1 data-vertical:h-4 data-vertical:self-center" />
      <Breadcrumb>
        <BreadcrumbList>
          {crumbs.map((c, i) => (
            <Fragment key={c.id}>
              {i > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem>
                {i === crumbs.length - 1 ? (
                  <BreadcrumbPage>{c.title}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link to={c.pathname}>{c.title}</Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
    </header>
  );
}

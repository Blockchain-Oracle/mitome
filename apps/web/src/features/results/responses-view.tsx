import { useMemo, useRef, useState } from 'react';
import {
  columnFilteringFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_text,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDownIcon, ArrowUpIcon, Columns3Icon, SearchIcon, StarIcon } from 'lucide-react';
import type { FormDocument } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@mitome/ui/components/dropdown-menu';
import { Input } from '@mitome/ui/components/input';
import { cn } from '@mitome/ui/lib/utils';
import { answerText, questionsOf } from './summarize';
import { IntegrityDot } from './response-sheet';
import type { Response } from './use-results';

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  columnVisibilityFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns: { includesString: filterFn_includesString },
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text },
});

interface Row {
  response: Response;
  sentAt: string;
  cells: Record<string, string>;
}

const ROW_HEIGHT = 44;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

interface Props {
  doc: FormDocument;
  responses: Response[];
  onOpen: (r: Response) => void;
  onStar: (r: Response, starred: boolean) => void;
}

export function ResponsesView({ doc, responses, onOpen, onStar }: Props) {
  const questions = useMemo(() => questionsOf(doc), [doc]);
  const data = useMemo<Row[]>(
    () =>
      responses.map((r) => {
        const cells: Record<string, string> = {};
        for (const q of questions) cells[q.id] = r.payload ? answerText(q, r.payload.answers[q.id], r.payload.other[q.id]) : '';
        for (const h of doc.hiddenFields) cells[`hidden:${h.name}`] = r.payload?.hidden[h.name] ?? '';
        return { response: r, sentAt: r.submission.createdAt, cells };
      }),
    [responses, questions, doc.hiddenFields],
  );

  const columns = useMemo(() => {
    const h = createColumnHelper<typeof features, Row>();
    return h.columns([
      h.display({
        id: 'star',
        header: '',
        enableHiding: false,
        cell: ({ row }) => {
          const starred = row.original.response.submission.starred;
          return (
            <button
              type="button"
              aria-label={starred ? 'Unstar' : 'Star'}
              onClick={(e) => (e.stopPropagation(), onStar(row.original.response, !starred))}
              className={cn('rounded p-1 transition-colors hover:bg-muted', starred ? 'text-warning' : 'text-subtle-foreground')}
            >
              <StarIcon className={cn('size-4', starred && 'fill-current')} />
            </button>
          );
        },
      }),
      h.accessor('sentAt', {
        id: 'sentAt',
        header: 'Sent',
        sortFn: 'text',
        enableHiding: false,
        cell: (info) => (
          <span className="flex items-center gap-2 whitespace-nowrap tabular-nums">
            <IntegrityDot integrity={info.row.original.response.integrity} />
            {when(info.getValue())}
          </span>
        ),
      }),
      ...questions.map((q) =>
        h.accessor((row) => row.cells[q.id] ?? '', {
          id: q.id,
          header: q.title,
          sortFn: 'alphanumeric',
          cell: (info) => <span className="line-clamp-1">{info.getValue() || <span className="text-subtle-foreground">–</span>}</span>,
        }),
      ),
      ...doc.hiddenFields.map((hf) =>
        h.accessor((row) => row.cells[`hidden:${hf.name}`] ?? '', {
          id: `hidden:${hf.name}`,
          header: hf.name,
          sortFn: 'alphanumeric',
          cell: (info) => <span className="font-mono text-xs">{info.getValue() || <span className="text-subtle-foreground">–</span>}</span>,
        }),
      ),
    ]);
  }, [questions, doc.hiddenFields, onStar]);

  const [search, setSearch] = useState('');
  const table = useTable({
    features,
    columns,
    data,
    state: { globalFilter: search },
    onGlobalFilterChange: (v) => setSearch(typeof v === 'function' ? v(search) : v),
    globalFilterFn: 'includesString',
    initialState: { sorting: [{ id: 'sentAt', desc: true }] },
  });
  const rows = table.getRowModel().rows;

  const scroller = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => ROW_HEIGHT, overscan: 12 });
  const items = virtual.getVirtualItems();
  const padTop = items[0]?.start ?? 0;
  const padBottom = items.length ? virtual.getTotalSize() - items.at(-1)!.end : 0;
  const visibleCount = table.getVisibleLeafColumns().length;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search answers" aria-label="Search answers" className="pl-8" />
        </div>
        <span className="text-sm text-muted-foreground tabular-nums">
          {rows.length === data.length ? `${data.length} responses` : `${rows.length} of ${data.length}`}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="ml-auto">
              <Columns3Icon />
              Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-80 w-64 overflow-y-auto">
            <DropdownMenuLabel>Show columns</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {table
              .getAllLeafColumns()
              .filter((c) => c.getCanHide())
              .map((c) => (
                <DropdownMenuCheckboxItem key={c.id} checked={c.getIsVisible()} onCheckedChange={(v) => c.toggleVisibility(!!v)} onSelect={(e) => e.preventDefault()}>
                  <span className="truncate">{typeof c.columnDef.header === 'string' ? c.columnDef.header : c.id}</span>
                </DropdownMenuCheckboxItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-auto rounded-xl border bg-background">
        <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-10 bg-background">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  return (
                    <th key={header.id} className="h-10 max-w-72 border-b px-3 text-left font-medium whitespace-nowrap text-muted-foreground">
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button type="button" onClick={header.column.getToggleSortingHandler()} className="inline-flex max-w-72 items-center gap-1 hover:text-foreground">
                          <span className="truncate">
                            <table.FlexRender header={header} />
                          </span>
                          {sorted === 'asc' ? <ArrowUpIcon className="size-3.5" /> : sorted === 'desc' ? <ArrowDownIcon className="size-3.5" /> : null}
                        </button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {padTop > 0 && (
              <tr aria-hidden>
                <td colSpan={visibleCount} style={{ height: padTop }} />
              </tr>
            )}
            {items.map((item) => {
              const row = rows[item.index]!;
              return (
                <tr
                  key={row.id}
                  onClick={() => onOpen(row.original.response)}
                  className="cursor-pointer transition-colors hover:bg-muted/60"
                  style={{ height: ROW_HEIGHT }}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="max-w-72 border-b px-3">
                      <table.FlexRender cell={cell} />
                    </td>
                  ))}
                </tr>
              );
            })}
            {padBottom > 0 && (
              <tr aria-hidden>
                <td colSpan={visibleCount} style={{ height: padBottom }} />
              </tr>
            )}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">{data.length ? 'No answers match your search.' : 'No answers yet.'}</p>}
      </div>
    </div>
  );
}

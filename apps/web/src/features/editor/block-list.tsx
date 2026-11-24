import { useState } from 'react';
import { CopyIcon, FlagIcon, GripVerticalIcon, HandIcon, MoreHorizontalIcon, PlusIcon, ShieldCheckIcon, Trash2Icon } from 'lucide-react';
import { LIMITS, type Block, type Ending, type FormDocument } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@mitome/ui/components/command';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@mitome/ui/components/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@mitome/ui/components/popover';
import { Sortable, SortableContent, SortableItem, SortableItemHandle } from '@mitome/ui/components/sortable';
import { cn } from '@mitome/ui/lib/utils';
import { BLOCKS, BLOCK_GROUPS, newBlockId, specOf, type BlockSpec } from './blocks';
import { useAccountProviders } from './providers';

export type Selection = { kind: 'welcome' } | { kind: 'block'; id: string } | { kind: 'ending'; id: string };

interface Props {
  doc: FormDocument;
  selection: Selection;
  onSelect: (s: Selection) => void;
  update: (change: (d: FormDocument) => FormDocument) => void;
  /** Block ids with something to fix before publishing. */
  problems: Set<string>;
}

export function BlockList({ doc, selection, onSelect, update, problems }: Props) {
  const [adding, setAdding] = useState(false);
  const usedChecks = new Set(doc.blocks.flatMap((b) => (b.type === 'verification' ? [b.check.kind] : [])));
  const providers = useAccountProviders();

  const add = (spec: BlockSpec) => {
    const block = spec.create(newBlockId);
    const at = selection.kind === 'block' ? doc.blocks.findIndex((b) => b.id === selection.id) + 1 : doc.blocks.length;
    update((d) => ({ ...d, blocks: [...d.blocks.slice(0, at), block, ...d.blocks.slice(at)] }));
    onSelect({ kind: 'block', id: block.id });
    setAdding(false);
  };

  const duplicate = (b: Block) => {
    const copy = { ...structuredClone(b), id: newBlockId(b.id.split('_')[0] ?? 'q') } as Block;
    if ('choices' in copy && copy.choices) copy.choices = copy.choices.map((c) => ({ ...c, id: newBlockId('c') }));
    update((d) => {
      const i = d.blocks.findIndex((x) => x.id === b.id);
      return { ...d, blocks: [...d.blocks.slice(0, i + 1), copy, ...d.blocks.slice(i + 1)] };
    });
    onSelect({ kind: 'block', id: copy.id });
  };

  const addEnding = () => {
    const ending: Ending = { id: newBlockId('end'), type: 'thank_you', title: 'Thanks, your answer is in.' };
    update((d) => ({ ...d, endings: [...d.endings, ending] }));
    onSelect({ kind: 'ending', id: ending.id });
  };

  /** Removes an ending and every jump that led to it (those people then reach the first ending). */
  const removeEnding = (e: Ending) => {
    update((d) => ({
      ...d,
      endings: d.endings.filter((x) => x.id !== e.id),
      logic: d.logic
        .map((r) => ({ ...r, actions: r.actions.filter((a) => !(a.type === 'jump' && a.to === e.id)) }))
        .filter((r) => r.actions.length > 0),
    }));
    const rest = doc.endings.filter((x) => x.id !== e.id);
    if (selection.kind === 'ending' && selection.id === e.id && rest[0]) onSelect({ kind: 'ending', id: rest[0].id });
  };

  /** The welcome screen is always in the list; turning it off keeps its words for later. */
  const selectWelcome = () => {
    if (!doc.welcome) update((d) => ({ ...d, welcome: { enabled: false, title: d.title, buttonLabel: 'Start' } }));
    onSelect({ kind: 'welcome' });
  };

  const remove = (b: Block) => {
    const i = doc.blocks.findIndex((x) => x.id === b.id);
    update((d) => ({ ...d, blocks: d.blocks.filter((x) => x.id !== b.id), logic: d.logic.filter((r) => r.from !== b.id) }));
    const next = doc.blocks[i + 1] ?? doc.blocks[i - 1];
    onSelect(next ? { kind: 'block', id: next.id } : { kind: 'welcome' });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 pt-3 pb-2">
        <span className="text-xs font-medium text-muted-foreground">Content</span>
        <Popover open={adding} onOpenChange={setAdding}>
          <PopoverTrigger asChild>
            <Button size="sm" variant="outline" className="h-7">
              <PlusIcon />
              Add
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" side="right" className="w-80 p-0">
            <Command>
              <CommandInput placeholder="Add a question or a check…" />
              <CommandList className="max-h-[420px]">
                <CommandEmpty>Nothing matches that.</CommandEmpty>
                {BLOCK_GROUPS.map((group) => (
                  <CommandGroup key={group} heading={group === 'Checks' ? 'Checks (proven, not typed)' : group}>
                    {BLOCKS.filter((s) => s.group === group).map((spec) => {
                      const taken = spec.kind.startsWith('check:') && usedChecks.has(spec.kind.slice(6) as never);
                      const notSetUp = spec.kind === 'check:account' && !providers.any;
                      return (
                        <CommandItem key={spec.kind} value={`${spec.label} ${spec.hint}`} disabled={taken || notSetUp} onSelect={() => add(spec)} className="gap-3 py-2">
                          <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-md border bg-background', spec.group === 'Checks' && 'text-foreground')}>
                            <spec.icon className="size-3.5" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm">{spec.label}</span>
                            <span className="block truncate text-xs text-muted-foreground">{taken ? 'Already on this form' : notSetUp ? 'Not set up on this Mitome server yet' : spec.hint}</span>
                          </span>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4">
        <Row
          active={selection.kind === 'welcome'}
          onClick={selectWelcome}
          icon={<HandIcon className="size-3.5" />}
          label={doc.welcome?.enabled ? doc.welcome.title || 'Welcome' : 'Welcome screen'}
          muted={!doc.welcome?.enabled}
          trailing={!doc.welcome?.enabled && <span className="text-xs text-subtle-foreground">Off</span>}
        />
        <Sortable value={doc.blocks} getItemValue={(b: Block) => b.id} onValueChange={(blocks: Block[]) => update((d) => ({ ...d, blocks }))}>
          <SortableContent className="flex flex-col">
            {doc.blocks.map((b, i) => {
              const spec = specOf(b);
              return (
                <SortableItem key={b.id} value={b.id} className="group/row relative">
                  <Row
                    active={selection.kind === 'block' && selection.id === b.id}
                    onClick={() => onSelect({ kind: 'block', id: b.id })}
                    number={i + 1}
                    icon={<spec.icon className={cn('size-3.5', b.type === 'verification' && 'text-foreground')} />}
                    label={b.title || spec.label}
                    problem={problems.has(b.id)}
                    trailing={
                      <>
                        {b.type === 'verification' && <ShieldCheckIcon className="size-3.5 shrink-0 text-muted-foreground group-hover/row:hidden" aria-label="Check" />}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              className="hidden size-5 shrink-0 items-center justify-center rounded text-muted-foreground group-hover/row:flex hover:bg-background data-[state=open]:flex [@media(hover:none)]:flex"
                              aria-label={`Options for ${b.title}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <MoreHorizontalIcon className="size-3.5" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" side="right">
                            <DropdownMenuItem onSelect={() => duplicate(b)}>
                              <CopyIcon />
                              Duplicate
                            </DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onSelect={() => remove(b)}>
                              <Trash2Icon />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </>
                    }
                    handle={
                      <SortableItemHandle className="absolute top-1/2 -left-0.5 hidden -translate-y-1/2 cursor-grab text-subtle-foreground group-hover/row:block" aria-label="Drag to reorder">
                        <GripVerticalIcon className="size-3.5" />
                      </SortableItemHandle>
                    }
                  />
                </SortableItem>
              );
            })}
          </SortableContent>
        </Sortable>
        {doc.blocks.length === 0 && (
          <button onClick={() => setAdding(true)} className="mt-1 w-full rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground hover:border-border-strong">
            Add your first question
          </button>
        )}
        <div className="mt-4 mb-1 flex items-center justify-between pr-1 pl-2">
          <span className="text-xs font-medium text-muted-foreground">Endings</span>
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-6"
            aria-label="Add an ending"
            title={doc.endings.length >= LIMITS.endings ? `Up to ${LIMITS.endings} endings` : 'Add an ending, then send people to it from the Logic tab'}
            disabled={doc.endings.length >= LIMITS.endings}
            onClick={addEnding}
          >
            <PlusIcon className="size-3.5" />
          </Button>
        </div>
        {doc.endings.map((e, i) => (
          <div key={e.id} className="group/row relative">
            <Row
              active={selection.kind === 'ending' && selection.id === e.id}
              onClick={() => onSelect({ kind: 'ending', id: e.id })}
              icon={<FlagIcon className="size-3.5" />}
              label={e.type === 'thank_you' ? e.title : `Go to ${e.url}`}
              trailing={
                doc.endings.length > 1 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        className="hidden size-5 shrink-0 items-center justify-center rounded text-muted-foreground group-hover/row:flex hover:bg-background data-[state=open]:flex [@media(hover:none)]:flex"
                        aria-label={`Options for ending ${i + 1}`}
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        <MoreHorizontalIcon className="size-3.5" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" side="right">
                      <DropdownMenuItem variant="destructive" onSelect={() => removeEnding(e)}>
                        <Trash2Icon />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )
              }
            />
          </div>
        ))}
        {doc.endings.length > 1 && <p className="px-2 pt-1 text-xs text-subtle-foreground">People reach the first ending unless a rule sends them to another.</p>}
      </div>
    </div>
  );
}

function Row(props: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  muted?: boolean;
  number?: number;
  problem?: boolean;
  trailing?: React.ReactNode;
  handle?: React.ReactNode;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={props.onClick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), props.onClick())}
      aria-current={props.active}
      className={cn(
        'relative flex h-9 cursor-pointer items-center gap-2 rounded-md pr-1.5 pl-3 text-sm outline-none',
        'hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50',
        props.active && 'bg-muted font-medium',
        props.muted && !props.active && 'text-muted-foreground',
      )}
    >
      {props.handle}
      {props.number !== undefined && <span className="w-4 shrink-0 text-right text-xs text-subtle-foreground tabular-nums">{props.number}</span>}
      <span className="shrink-0 text-muted-foreground">{props.icon}</span>
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      {props.problem && <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-label="Needs attention" />}
      {props.trailing}
    </div>
  );
}

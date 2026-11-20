import { useEffect, useSyncExternalStore } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { PlusIcon } from 'lucide-react';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@mitome/ui/components/command';
import { setTheme } from '@mitome/ui/hooks/use-theme';
import { GO_TO_PREFIX, NAV_ITEMS } from '@/lib/constants';
import { THEME_OPTIONS } from './theme-menu';
import { isModKey } from './platform';

// Open state lives outside React so any button (sidebar, header, empty states) can open it.
let open = false;
const listeners = new Set<() => void>();
const setOpen = (next: boolean) => {
  open = next;
  listeners.forEach((l) => l());
};
export const openCommandMenu = () => setOpen(true);
const useOpen = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
  );

export function CommandMenu() {
  const isOpen = useOpen();
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && isModKey(e)) {
        e.preventDefault();
        setOpen(!open);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <CommandDialog open={isOpen} onOpenChange={setOpen} title="Search Mitome" description="Go to a page or run a command">
      <Command>
        <CommandInput placeholder="Search pages and actions…" />
        <CommandList>
          <CommandEmpty>Nothing matches that.</CommandEmpty>
          <CommandGroup heading="Create">
            <CommandItem onSelect={run(() => navigate({ to: '/templates' }))}>
              <PlusIcon />
              New form
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Go to">
            {NAV_ITEMS.map((item) => (
              <CommandItem key={item.to} onSelect={run(() => navigate({ to: item.to }))}>
                <item.icon />
                {item.label}
                <CommandShortcut>
                  {GO_TO_PREFIX.toUpperCase()} {item.hotkey.toUpperCase()}
                </CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Theme">
            {THEME_OPTIONS.map((o) => (
              <CommandItem key={o.value} value={`theme ${o.label}`} onSelect={run(() => setTheme(o.value))}>
                <o.icon />
                {o.label} theme
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}

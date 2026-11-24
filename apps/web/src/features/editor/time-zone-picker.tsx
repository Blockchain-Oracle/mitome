// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Pick the zone an event's times are in: this computer's first, then every zone, searchable by city or offset.
import { useMemo, useState } from 'react';
import { CheckIcon } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@mitome/ui/components/command';
import { Popover, PopoverContent, PopoverTrigger } from '@mitome/ui/components/popover';
import { allTimeZones, browserTimeZone, zoneLabel } from '@/features/tickets/event';

export function TimeZonePicker({ value, onChange }: { value: string; onChange: (zone: string) => void }) {
  const [open, setOpen] = useState(false);
  const here = browserTimeZone();
  // Labels carry today's offset; built only when the list opens (there are ~400 zones).
  const zones = useMemo(() => (open ? allTimeZones().map((z) => ({ z, label: zoneLabel(z) })) : []), [open]);
  const item = (z: string, label: string) => (
    <CommandItem
      key={z}
      value={`${label} ${z}`}
      onSelect={() => {
        onChange(z);
        setOpen(false);
      }}
    >
      <CheckIcon className={z === value ? 'opacity-100' : 'opacity-0'} />
      <span className="truncate">{label}</span>
      <span className="ml-auto truncate text-xs text-subtle-foreground">{z.split('/')[0]}</span>
    </CommandItem>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="font-medium text-foreground underline decoration-current/30 underline-offset-2 hover:decoration-current">
          {zoneLabel(value)}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search a city or GMT+1" />
          <CommandList>
            <CommandEmpty>No zone by that name.</CommandEmpty>
            <CommandGroup heading="This computer">{item(here, zoneLabel(here))}</CommandGroup>
            <CommandGroup heading="All zones">{zones.filter((x) => x.z !== here).map((x) => item(x.z, x.label))}</CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

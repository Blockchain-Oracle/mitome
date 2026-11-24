// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The ticket on a receipt (after Luma's pass: event on top, a perforated tear
// line with notches, the code below). Its QR re-signs every 20 seconds in this
// browser; once used at the door it shows the time it was checked in.
import { useEffect, useState } from 'react';
import { MapPinIcon, SmartphoneIcon } from 'lucide-react';
import { entryLabel } from '@mitome/contract/draw';
import { TICKET_REFRESH_SECONDS } from '@mitome/crypto';
import { Button } from '@mitome/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@mitome/ui/components/dialog';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { Seal } from '@mitome/ui/components/seal';
import { Spinner } from '@mitome/ui/components/spinner';
import { cn } from '@mitome/ui/lib/utils';
import type { SentAnswer } from '@/features/respond/local-store';
import type { Receipt } from '@/features/respond/types';
import { networkOf } from '@/lib/networks';
import { moveQrSvg, useTicketQr } from './ticket-code';
import { eventWhen, mapsUrl } from './event';
import { AddToCalendar } from './add-to-calendar';
import { RemindMe } from './remind-me';

const ADMIT = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** "one", "two" … as a ticket says it ("Admit two"). */
const admitWords = (n: number) => ADMIT[n - 1] ?? String(n);

const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export function TicketPass({ receipt, mine }: { receipt: Receipt; mine: SentAnswer | undefined }) {
  const ticket = receipt.ticket!;
  const used = ticket.checkedInAt;
  const qr = useTicketQr(mine, receipt.form.slug, receipt.form.contractAddress, !used);
  const event = receipt.form.event;
  const cover = receipt.form.coverImageUrl;
  const net = networkOf(receipt.form.network);
  const receiptUrl = `${location.origin}/r/${receipt.id}`;

  return (
    <section aria-label="Your ticket" className="relative overflow-hidden rounded-2xl border bg-background shadow-window">
      {cover ? (
        <img src={cover} alt="" className="h-32 w-full object-cover" />
      ) : (
        <div aria-hidden className="relative h-20 overflow-hidden border-b bg-chalk">
          <div className="absolute inset-0 bg-[url(/favicon.svg)] bg-[length:22px_22px] opacity-[0.07]" />
        </div>
      )}
      <div className="space-y-3 px-6 pt-5 pb-6">
        <p className="eyebrow text-seal">Ticket · Admit {admitWords(ticket.admits ?? 1)}</p>
        <h2 className="text-[22px] leading-snug font-title tracking-tight text-balance">{receipt.form.title}</h2>
        {event && (
          <div className="space-y-1 text-sm">
            <p>{eventWhen(event)}</p>
            {event.place && (
              <p className="flex items-start gap-1.5 text-muted-foreground">
                <MapPinIcon className="mt-0.5 size-3.5 shrink-0" />
                {mapsUrl(event.place) ? (
                  <a href={mapsUrl(event.place)!} target="_blank" rel="noreferrer" className="underline decoration-current/30 underline-offset-4 hover:text-foreground">
                    {event.place}
                  </a>
                ) : (
                  event.place
                )}
              </p>
            )}
          </div>
        )}
        <dl className="grid grid-cols-2 gap-4 pt-1 text-sm">
          <div className="space-y-0.5">
            <dt className="eyebrow">Entry</dt>
            <dd className="font-mono text-[13px]">{mine ? entryLabel(BigInt(mine.nullifier)) : (receipt.entry ?? '…')}</dd>
          </div>
          <div className="space-y-0.5">
            <dt className="eyebrow">Checked against</dt>
            <dd className="flex items-center gap-1.5">
              <MidnightMark className="size-3.5 text-midnight" title="" aria-hidden />
              {net.short}
            </dd>
          </div>
        </dl>
      </div>

      {/* The tear line: a dashed rule between two notches cut from the card's edges. */}
      <div aria-hidden className="relative h-0">
        <span className="absolute top-0 -left-3 size-6 -translate-y-1/2 rounded-full border bg-canvas" />
        <span className="absolute top-0 -right-3 size-6 -translate-y-1/2 rounded-full border bg-canvas" />
        <span className="absolute inset-x-5 top-0 border-t-2 border-dashed border-border" />
      </div>

      <div className="flex flex-col items-center gap-3 px-6 pt-7 pb-6">
        {!mine ? (
          <p className="max-w-xs text-center text-sm text-muted-foreground">
            Your ticket’s code lives in the browser you entered from. Open this receipt there, or use “Open on your phone” from it.
          </p>
        ) : (
          <>
            <div className="relative">
              {qr || used ? (
                <div
                  className={cn('size-56 rounded-xl bg-white p-3 ring-1 ring-border transition-opacity [&_svg]:size-full', used && 'opacity-15')}
                  role="img"
                  aria-label={used ? 'Ticket code, already used' : 'Ticket code for the door'}
                  dangerouslySetInnerHTML={{ __html: qr?.svg ?? '' }}
                />
              ) : (
                <div className="flex size-56 items-center justify-center rounded-xl bg-white ring-1 ring-border">
                  <Spinner className="size-5 text-muted-foreground" />
                </div>
              )}
              {used && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center">
                  <Seal className="size-16 -rotate-6 text-seal" title="Checked in" />
                  <p className="text-sm font-medium">
                    Checked in at {time(used)}
                    {ticket.guestsIn ? ` with ${ticket.guestsIn} ${ticket.guestsIn === 1 ? 'guest' : 'guests'}` : ''}
                  </p>
                </div>
              )}
            </div>
            {!used && qr && <Freshness signedAt={qr.signedAt} />}
          </>
        )}
      </div>

      {(event || mine) && (
        <div className="flex flex-wrap justify-center gap-2 border-t bg-muted/30 px-4 py-3">
          {event && <AddToCalendar size="sm" side="top" entry={{ title: receipt.form.title, event, url: receiptUrl, note: 'Your ticket:' }} />}
          {event && !used && <RemindMe receiptId={receipt.id} size="sm" />}
          {mine && !used && <MoveToPhone mine={mine} />}
        </div>
      )}
    </section>
  );
}

/** A bar that empties until the next re-sign, so door staff can see the code is live, not a photo. */
function Freshness({ signedAt }: { signedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, 1 - (now - signedAt) / (TICKET_REFRESH_SECONDS * 1000));
  return (
    <div className="flex w-56 items-center gap-2.5 text-xs text-muted-foreground">
      <span className="relative flex size-2 shrink-0">
        <span className="absolute inset-0 animate-ping rounded-full bg-seal/60 motion-reduce:animate-none" />
        <span className="relative size-2 rounded-full bg-seal" />
      </span>
      <span className="shrink-0">Live code</span>
      <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-foreground/40 transition-[width] duration-200 ease-linear" style={{ width: `${left * 100}%` }} />
      </span>
    </div>
  );
}

/** Shows a QR that carries this ticket to a phone (the key rides in the link's fragment, never to a server). */
export function MoveToPhone({ mine, label = 'Open on your phone', variant = 'ghost' }: { mine: SentAnswer; label?: string; variant?: 'ghost' | 'outline' }) {
  const [open, setOpen] = useState(false);
  const [svg, setSvg] = useState<string>();
  useEffect(() => {
    if (open && !svg) void moveQrSvg(mine).then(setSvg);
  }, [open, svg, mine]);
  return (
    <>
      <Button variant={variant} size="sm" onClick={() => setOpen(true)}>
        <SmartphoneIcon /> {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Take your entry with you</DialogTitle>
            <DialogDescription>
              Scan this with your phone’s camera. Your receipt opens there, with your ticket and everything this browser can do (claim a spot, delete your answer). Only scan it with
              your own phone: whoever holds this code holds your entry.
            </DialogDescription>
          </DialogHeader>
          <div className="mx-auto size-56 rounded-xl bg-white p-3 ring-1 ring-border [&_svg]:size-full" dangerouslySetInnerHTML={svg ? { __html: svg } : undefined} />
        </DialogContent>
      </Dialog>
    </>
  );
}

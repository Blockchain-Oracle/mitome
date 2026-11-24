// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The team's updates, as everyone who entered sees them, on the entries page and
// their receipt. Each signature is checked in this browser against the owner key
// sealed in the form's Midnight contract, so Mitome can't post one in the team's name.
import { useQuery } from '@tanstack/react-query';
import { AlertTriangleIcon, CheckIcon } from 'lucide-react';
import { Spinner } from '@mitome/ui/components/spinner';
import { readChain } from '@/features/results/read-chain';
import { timeAgo } from '@/lib/time';
import { publicAnnouncementsQuery } from './queries';

export function PublicAnnouncements({ slug, network, contractAddress, organiser }: { slug: string; network: string; contractAddress: string; organiser?: string }) {
  const list = useQuery(publicAnnouncementsQuery(slug));
  const items = list.data ?? [];
  const check = useQuery({
    queryKey: ['public', 'announcements-check', slug, items.map((a) => a.id).join(',')],
    queryFn: async () =>
      (
        await readChain(
          network,
          contractAddress,
          undefined,
          items.map((a) => ({ id: a.id, body: a.body, postedAt: new Date(a.postedAt).getTime(), signature: a.signature })),
        )
      ).announcementsValid ?? {},
    enabled: items.length > 0,
    staleTime: Infinity,
  });
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="updates" className="space-y-3">
      <h2 id="updates" className="eyebrow">
        Updates from {organiser ?? 'the organiser'}
      </h2>
      <ul className="space-y-2">
        {items.map((a) => {
          const valid = check.data?.[a.id];
          return (
            <li key={a.id} className="rounded-xl border bg-background p-4">
              <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{a.body}</p>
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-3 text-xs">
                <span className="text-subtle-foreground">{timeAgo(a.postedAt)}</span>
                {check.isPending ? (
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Spinner className="size-3" /> Checking on Midnight…
                  </span>
                ) : valid ? (
                  <span className="flex items-center gap-1.5 text-midnight">
                    <CheckIcon className="size-3.5" strokeWidth={2.5} /> Signed by the organiser · checked on Midnight
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-warning">
                    <AlertTriangleIcon className="size-3.5" /> {check.isError ? 'Couldn’t reach Midnight to check this' : 'Not signed by this form’s owner key'}
                  </span>
                )}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

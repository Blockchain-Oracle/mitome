// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The team posts updates to everyone who entered a form. Each is signed here
// with the workspace owner key, the key sealed in the form's contract, so the
// entries page and every receipt can show it really came from the team.
import { useState, type FormEvent } from 'react';
import { useRouteContext } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { MegaphoneIcon, Trash2Icon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Spinner } from '@mitome/ui/components/spinner';
import { Textarea } from '@mitome/ui/components/textarea';
import { toast } from '@mitome/ui/components/sonner';
import type { FormDetail } from '@/lib/api';
import { timeAgo } from '@/lib/time';
import { ANNOUNCEMENT_MAX_CHARS, announcementsQuery, useDeleteAnnouncement, usePostAnnouncement } from './queries';

/** `limited`: a form handing out spots (people "entered"); otherwise people "answered". */
export function AnnouncementsPanel({ form, limited }: { form: FormDetail & { contractAddress: string }; limited: boolean }) {
  const { me, keys } = useRouteContext({ from: '/_app' });
  const list = useQuery(announcementsQuery(form.id));
  const post = usePostAnnouncement(form, me.workspace?.id ?? '', keys);
  const remove = useDeleteAnnouncement(form.id);
  const [text, setText] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const people = limited ? 'entered' : 'answered';
  const tooLong = text.length > ANNOUNCEMENT_MAX_CHARS;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim() || tooLong || post.isPending) return;
    post.mutate(text, {
      onSuccess: () => {
        setText('');
        setWriting(false);
        toast.success('Update posted', { description: 'It shows on the entries page and every receipt.' });
      },
      onError: (err) => toast.error(err.message),
    });
  };

  return (
    <section aria-labelledby="updates" className="mx-auto w-full max-w-[992px] rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3.5">
        <div className="min-w-0">
          <h2 id="updates" className="flex items-center gap-2 text-sm font-medium">
            <MegaphoneIcon className="size-4" /> Updates to everyone who {people}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Shown on their receipts, signed with the key in this form’s Midnight contract.</p>
        </div>
        {!writing && (
          <Button size="sm" variant="outline" onClick={() => setWriting(true)}>
            Write an update
          </Button>
        )}
      </div>
      {writing && (
        <form onSubmit={submit} className="space-y-2 border-t px-5 py-4">
          <label htmlFor="update-text" className="sr-only">
            Update
          </label>
          <Textarea
            id="update-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
            }}
            placeholder={limited ? 'Tickets go out by email on Friday…' : 'Thanks for answering. We’ll share what we heard next week…'}
            autoFocus
            className="min-h-20"
            aria-invalid={tooLong || undefined}
          />
          <div className="flex items-center justify-between gap-3">
            <span className={tooLong ? 'text-xs text-destructive tabular-nums' : 'text-xs text-subtle-foreground tabular-nums'}>
              {text.length}/{ANNOUNCEMENT_MAX_CHARS}
            </span>
            <span className="flex gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setWriting(false)} disabled={post.isPending}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={post.isPending || tooLong}>
                {post.isPending && <Spinner />}
                {post.isPending ? 'Signing…' : 'Sign and post'}
              </Button>
            </span>
          </div>
        </form>
      )}
      {(list.data?.length ?? 0) > 0 && (
        <ul className="divide-y border-t">
          {list.data!.map((a) => (
            <li key={a.id} className="flex items-start gap-3 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm whitespace-pre-wrap">{a.body}</p>
                <p className="mt-1 text-xs text-subtle-foreground">Posted {timeAgo(a.postedAt)}</p>
              </div>
              {confirming === a.id ? (
                <span className="flex shrink-0 items-center gap-1">
                  <Button size="xs" variant="destructive" onClick={() => remove.mutate(a.id, { onSettled: () => setConfirming(null) })} disabled={remove.isPending}>
                    Delete
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setConfirming(null)}>
                    Keep
                  </Button>
                </span>
              ) : (
                <Button variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground" aria-label="Delete update" onClick={() => setConfirming(a.id)}>
                  <Trash2Icon />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

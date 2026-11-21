// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Version history: every time a form is published, the document people see is
// kept as a version. Restoring one copies it into the draft; nothing changes
// for people answering until the owner publishes again.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HistoryIcon, RotateCcwIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@mitome/ui/components/sheet';
import { Skeleton } from '@mitome/ui/components/skeleton';
import { Spinner } from '@mitome/ui/components/spinner';
import { toast } from '@mitome/ui/components/sonner';
import { api, type FormDetail } from '@/lib/api';
import { formKeys } from '@/features/forms/queries';
import { timeAgo } from '@/lib/time';

interface Version {
  version: number;
  createdAt: string;
  createdBy: string | null;
  title: string;
  questions: number;
}

const versionsKey = (formId: string) => [...formKeys.detail(formId), 'versions'] as const;

export function HistorySheet({
  form,
  open,
  onOpenChange,
  flush,
  reload,
}: {
  form: FormDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Saves pending edits first, so a restore never races an autosave. */
  flush: () => Promise<void>;
  /** Loads the restored draft into the editor. */
  reload: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const { data: versions, isPending } = useQuery({
    queryKey: versionsKey(form.id),
    queryFn: () => api<{ versions: Version[] }>(`/api/forms/${form.id}/versions`).then((r) => r.versions),
    enabled: open,
  });
  const restore = useMutation({
    mutationFn: async (version: number) => {
      await flush();
      await api(`/api/forms/${form.id}/versions/${version}/restore`, { method: 'POST' });
      await reload();
    },
    onSuccess: (_d, version) => {
      toast.success(`Version ${version} is now your draft`, { description: 'Publish to make it live again.' });
      void queryClient.invalidateQueries({ queryKey: versionsKey(form.id) });
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Version history</SheetTitle>
          <SheetDescription>Every publish is kept. Restoring copies a version into your draft; people keep seeing the live version until you publish.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4 pb-6">
          {isPending ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : !versions?.length ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center">
              <HistoryIcon className="size-5 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">No versions yet. Each time you publish, the form people see is saved here.</p>
            </div>
          ) : (
            <ol className="divide-y rounded-xl border">
              {versions.map((v) => {
                const live = v.version === form.publishedVersion;
                return (
                  <li key={v.version} className="flex items-center gap-3 p-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/40 text-xs font-medium tabular-nums">v{v.version}</span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate text-sm font-medium">
                        {v.title}
                        {live && <span className="rounded-full bg-success/10 px-1.5 py-0.5 text-[11px] font-medium text-success">Live</span>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {v.questions} {v.questions === 1 ? 'block' : 'blocks'} · published {timeAgo(v.createdAt)}
                        {v.createdBy ? ` by ${v.createdBy}` : ''}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" disabled={restore.isPending} onClick={() => restore.mutate(v.version)}>
                      {restore.isPending && restore.variables === v.version ? <Spinner /> : <RotateCcwIcon />}
                      Restore
                    </Button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

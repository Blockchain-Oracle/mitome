// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// AI agents connected to this workspace, how to connect one, and disconnecting.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BotIcon, CheckIcon, CopyIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Spinner } from '@mitome/ui/components/spinner';
import { toast } from '@mitome/ui/components/sonner';
import { API_URL, api } from '@/lib/api';
import { timeAgo } from '@/lib/time';
import { appMark } from '@/features/oauth/oauth';

type ConnectedApp = { id: string; name: string; host: string | null; icon: string | null; scopes: string[]; connectedAt: string };
const appsQuery = { queryKey: ['connected-apps'] as const, queryFn: () => api<{ apps: ConnectedApp[] }>('/api/connected-apps').then((r) => r.apps) };

/** The MCP server's address: what people paste into Claude, ChatGPT or Cursor. */
export const MCP_URL = `${new URL(API_URL).origin}/mcp`;

export function ConnectedAppsSection() {
  const queryClient = useQueryClient();
  const apps = useQuery(appsQuery);
  const [copied, setCopied] = useState<string | null>(null);
  const disconnect = useMutation({
    mutationFn: (id: string) => api(`/api/connected-apps/${id}`, { method: 'DELETE' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: appsQuery.queryKey }),
    onError: (err) => toast.error(err.message),
  });
  const copy = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };
  const ways = [
    { key: 'claude', label: 'Claude', how: 'Settings → Connectors → Add custom connector, then paste:', text: MCP_URL },
    { key: 'code', label: 'Claude Code', how: 'Run, then /mcp to sign in:', text: `claude mcp add --transport http mitome ${MCP_URL}` },
    { key: 'cursor', label: 'Cursor and others', how: 'Add a remote MCP server with this address:', text: MCP_URL },
  ];
  return (
    <div className="space-y-5">
      <ul className="divide-y rounded-xl border">
        {ways.map((w) => (
          <li key={w.key} className="space-y-1.5 px-4 py-3">
            <p className="text-sm">
              <span className="font-medium">{w.label}</span> <span className="text-muted-foreground">{w.how}</span>
            </p>
            <div className="flex min-w-0 items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md bg-muted/60 px-2.5 py-1.5 font-mono text-xs">{w.text}</code>
              <Button variant="ghost" size="icon-sm" aria-label={`Copy for ${w.label}`} onClick={() => copy(w.key, w.text)}>
                {copied === w.key ? <CheckIcon /> : <CopyIcon />}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {apps.isPending ? (
        <Spinner />
      ) : apps.data && apps.data.length > 0 ? (
        <ul className="divide-y rounded-xl border">
          {apps.data.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="flex min-w-0 items-center gap-3">
                <AppIcon app={a} />
                <span className="min-w-0">
                  <span className="block font-medium leading-snug break-words">{a.name}</span>
                  <span className="block text-xs text-muted-foreground">Connected {timeAgo(a.connectedAt)}</span>
                </span>
              </span>
              <Button variant="outline" size="sm" onClick={() => disconnect.mutate(a.id)} disabled={disconnect.isPending && disconnect.variables === a.id}>
                {disconnect.isPending && disconnect.variables === a.id && <Spinner />} Disconnect
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No apps connected yet.</p>
      )}
    </div>
  );
}

/** The app's own logo, a known agent's mark, or a robot. */
function AppIcon({ app }: { app: ConnectedApp }) {
  if (app.icon) return <img src={app.icon} alt="" className="size-8 shrink-0 rounded-lg border object-contain" />;
  const mark = appMark(app.name, app.host);
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background" style={mark ? { color: `#${mark.hex}` } : undefined}>
      {mark ? (
        <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden>
          <path d={mark.path} />
        </svg>
      ) : (
        <BotIcon className="size-4" />
      )}
    </span>
  );
}

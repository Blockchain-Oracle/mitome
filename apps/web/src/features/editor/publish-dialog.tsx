import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangleIcon, ArrowUpRightIcon, CheckIcon, CircleIcon, CopyIcon, RocketIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@mitome/ui/components/dialog';
import { Field, FieldContent, FieldDescription, FieldLabel, FieldLegend, FieldSet, FieldTitle } from '@mitome/ui/components/field';
import { RadioGroup, RadioGroupItem } from '@mitome/ui/components/radio-group';
import { Spinner } from '@mitome/ui/components/spinner';
import { cn } from '@mitome/ui/lib/utils';
import { api, API_URL, ApiError } from '@/lib/api';
import { NETWORK_HINTS, networkOf } from '@/lib/networks';
import { formKeys, midnightStatus } from '@/features/forms/queries';
import { meQuery } from '@/features/account/queries';

/** Networks a guest workspace may publish to (the API enforces the same). */
const GUEST_NETWORKS = new Set(['preview', 'local']);

const STEPS = [
  { step: 'preparing', label: 'Preparing your form’s contract' },
  { step: 'proving', label: 'Proving it on Mitome’s server' },
  { step: 'paying', label: 'Paying the network fee (on us)' },
  { step: 'sending', label: 'Sending it to Midnight' },
  { step: 'confirming', label: 'Waiting for the next block' },
  { step: 'live', label: 'Live on Midnight' },
] as const;
type Step = (typeof STEPS)[number]['step'];

type Phase =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'deploying'; step: Step; startedAt: number }
  | { kind: 'live'; contractAddress?: string; seconds?: number; updatedOnly?: boolean }
  | { kind: 'failed'; error: string };

const STATUS_RECHECK_MS = 10_000;

interface Props {
  formId: string;
  /** Set once the form has a contract: it stays on that network. */
  deployedNetwork: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Things to fix first, with a way to jump to each. */
  problems: { id: string; message: string; onShow: () => void }[];
  /** Saves pending edits; publishing uses what the server has. */
  flush: () => Promise<void>;
  onLive: () => void;
  onShare: () => void;
}

export function PublishDialog({ formId, deployedNetwork, open, onOpenChange, problems, flush, onLive, onShare }: Props) {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const { data: status } = useQuery({
    ...midnightStatus,
    enabled: open && !deployedNetwork,
    // While a network is still connecting or waiting for fees, keep asking, so it turns
    // selectable in the open dialog instead of after a reopen.
    refetchInterval: (query) =>
      query.state.data?.midnight.networks.some((n) => n.status !== 'ready') ? STATUS_RECHECK_MS : false,
  });
  const { data: me } = useQuery(meQuery);
  const guest = Boolean(me?.user.isGuest);
  const offered = (status?.midnight.networks ?? []).map((n) => ({ ...n, guestBlocked: guest && !GUEST_NETWORKS.has(n.network) }));
  const usable = (n: (typeof offered)[number]) => n.status === 'ready' && !n.guestBlocked;
  const [picked, setPicked] = useState<string>();
  const network = deployedNetwork ?? picked ?? (offered.find(usable) ?? offered[0])?.network;
  const source = useRef<EventSource | null>(null);
  useEffect(() => () => source.current?.close(), []);
  useEffect(() => {
    if (!open && (phase.kind === 'live' || phase.kind === 'failed')) setPhase({ kind: 'idle' });
  }, [open, phase.kind]);

  const publish = async () => {
    setPhase({ kind: 'starting' });
    try {
      await flush();
      const res = await api<{ kind: 'version' | 'deploy'; jobId?: string; version: number }>(`/api/forms/${formId}/publish`, {
        method: 'POST',
        body: deployedNetwork || !network ? {} : { network },
      });
      if (res.kind === 'version') {
        setPhase({ kind: 'live', updatedOnly: true });
        await queryClient.invalidateQueries({ queryKey: formKeys.all });
        onLive();
        return;
      }
      const startedAt = performance.now();
      setPhase({ kind: 'deploying', step: 'preparing', startedAt });
      const es = new EventSource(`${API_URL}/api/forms/${formId}/publish/${res.jobId}/events`, { withCredentials: true });
      source.current = es;
      es.addEventListener('step', (e) => {
        const data = JSON.parse((e as MessageEvent).data) as { step: Step | 'failed'; contractAddress?: string; error?: string };
        if (data.step === 'failed') {
          es.close();
          setPhase({ kind: 'failed', error: data.error ?? 'Publishing failed. Try again.' });
          return;
        }
        if (data.step === 'live') {
          es.close();
          setPhase({ kind: 'live', contractAddress: data.contractAddress, seconds: (performance.now() - startedAt) / 1000 });
          void queryClient.invalidateQueries({ queryKey: formKeys.all });
          onLive();
          return;
        }
        setPhase({ kind: 'deploying', step: data.step, startedAt });
      });
      es.onerror = () => {
        // The stream ends after the last step; only a drop before that is an error.
        if (es.readyState === EventSource.CLOSED) setPhase((p) => (p.kind === 'deploying' ? { kind: 'failed', error: 'Lost the connection. Your form may still be publishing; reopen it in a moment.' } : p));
      };
    } catch (err) {
      setPhase({ kind: 'failed', error: err instanceof ApiError ? err.message : 'Publishing failed. Try again.' });
    }
  };

  const busy = phase.kind === 'starting' || phase.kind === 'deploying';
  const currentIndex = phase.kind === 'deploying' ? STEPS.findIndex((s) => s.step === phase.step) : phase.kind === 'live' ? STEPS.length : -1;

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{phase.kind === 'live' ? 'Your form is live' : deployedNetwork ? 'Publish your changes' : 'Publish this form'}</DialogTitle>
          <DialogDescription>
            {phase.kind === 'live'
              ? phase.updatedOnly
                ? 'People now see the latest version.'
                : `Recorded on Midnight${phase.seconds ? ` in ${Math.round(phase.seconds)} seconds` : ''}. Answers go into its own contract, and only your team can read them.`
              : deployedNetwork
                ? 'People see them right away. The form keeps its contract on Midnight unless you changed what the contract enforces: its checks, its opening times or the number of winners in a draw.'
                : 'Your form gets its own contract on Midnight. People who answer don’t need a wallet: Mitome pays the fees.'}
          </DialogDescription>
        </DialogHeader>

        {!deployedNetwork && offered.length > 1 && phase.kind === 'idle' && (
          <FieldSet>
            <FieldLegend variant="label">Network</FieldLegend>
            <RadioGroup value={network} onValueChange={setPicked} className="grid-cols-2">
              {offered.map((n) => (
                <FieldLabel key={n.network} htmlFor={`network-${n.network}`}>
                  <Field orientation="horizontal" data-disabled={!usable(n)}>
                    <FieldContent>
                      <FieldTitle>{networkOf(n.network).short}</FieldTitle>
                      <FieldDescription className="text-xs">
                        {n.guestBlocked
                          ? 'Keep your workspace to use it'
                          : n.status === 'ready'
                            ? NETWORK_HINTS[n.network]
                            : n.status === 'starting'
                              ? 'Connecting…'
                              : n.status === 'unfunded'
                                ? 'Waiting for network fees'
                                : 'Not available right now'}
                      </FieldDescription>
                    </FieldContent>
                    <RadioGroupItem value={n.network} id={`network-${n.network}`} disabled={!usable(n)} />
                  </Field>
                </FieldLabel>
              ))}
            </RadioGroup>
            <FieldDescription className="text-xs">A form stays on the network it’s first published to.</FieldDescription>
          </FieldSet>
        )}

        {problems.length > 0 && phase.kind === 'idle' && (
          <div className="space-y-2 rounded-lg border border-warning/30 bg-warning/5 p-3">
            <p className="flex items-center gap-2 text-sm font-medium">
              <AlertTriangleIcon className="size-4 text-warning" />
              Fix {problems.length === 1 ? 'this' : 'these'} first
            </p>
            <ul className="space-y-1">
              {problems.map((p) => (
                <li key={p.id}>
                  <button className="text-left text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => (onOpenChange(false), p.onShow())}>
                    {p.message}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {(phase.kind === 'deploying' || phase.kind === 'starting' || (phase.kind === 'live' && !phase.updatedOnly)) && (
          <ol className="space-y-2.5 py-1">
            {STEPS.map((s, i) => {
              const done = i < currentIndex || (phase.kind === 'live' && i === STEPS.length - 1);
              const active = i === currentIndex && phase.kind !== 'live';
              return (
                <li key={s.step} className={cn('flex items-center gap-3 text-sm', !done && !active && 'text-subtle-foreground')}>
                  <span className="flex size-5 items-center justify-center">
                    {done ? <CheckIcon className="size-4 text-foreground" /> : active ? <Spinner className="size-4" /> : <CircleIcon className="size-2 fill-current" />}
                  </span>
                  <span className={cn(active && 'font-medium')}>{s.label}</span>
                </li>
              );
            })}
          </ol>
        )}

        {phase.kind === 'live' && phase.contractAddress && <ContractAddress address={phase.contractAddress} network={network} />}
        {phase.kind === 'failed' && <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{phase.error}</p>}

        <DialogFooter>
          {phase.kind === 'live' ? (
            <Button onClick={() => (onOpenChange(false), onShare())}>Share it</Button>
          ) : (
            <Button onClick={publish} disabled={busy || problems.length > 0}>
              {busy ? <Spinner /> : <RocketIcon />}
              {phase.kind === 'failed' ? 'Try again' : busy ? 'Publishing…' : 'Publish'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ContractAddress({ address, network }: { address: string; network?: string }) {
  const [copied, setCopied] = useState(false);
  const net = networkOf(network);
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 overflow-hidden rounded-lg border bg-muted/40 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">Contract on {net.label}</p>
        <p className="truncate font-mono text-xs">{address}</p>
      </div>
      {net.explorer && (
        <Button variant="ghost" size="icon-sm" asChild>
          <a href={net.explorer(address)} target="_blank" rel="noreferrer" aria-label="Open in a Midnight explorer">
            <ArrowUpRightIcon />
          </a>
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Copy contract address"
        onClick={() => {
          void navigator.clipboard.writeText(address);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Button>
    </div>
  );
}

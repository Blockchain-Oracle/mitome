// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// "Remind me": reminders on this device without giving an email address. The browser's push subscription is
// tied to this receipt only; Mitome sends a day before the event, an hour before, and when the draw is done.
import { useEffect, useState } from 'react';
import { BellIcon, BellOffIcon, BellRingIcon } from 'lucide-react';
import { Spinner } from '@mitome/ui/components/spinner';
import { cn } from '@mitome/ui/lib/utils';
import { publicApi } from '@/lib/api';

type State = 'checking' | 'unsupported' | 'off' | 'on' | 'denied' | 'busy';

const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const key = (receiptId: string) => `reminders:${receiptId}`;
const remembered = (receiptId: string) => {
  try {
    return localStorage.getItem(key(receiptId));
  } catch {
    return null;
  }
};
const remember = (receiptId: string, endpoint: string | null) => {
  try {
    if (endpoint) localStorage.setItem(key(receiptId), endpoint);
    else localStorage.removeItem(key(receiptId));
  } catch {
    // Private mode: reminders still work; the button just won't remember it's on.
  }
};

/** base64url → bytes, for the server's VAPID key. */
function keyBytes(base64url: string) {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function pushSubscription(create: boolean) {
  const reg = (await navigator.serviceWorker.getRegistration('/')) ?? (create ? await navigator.serviceWorker.register('/sw.js', { scope: '/' }) : undefined);
  if (!reg) return null;
  await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing || !create) return existing;
  const { publicKey } = await publicApi<{ publicKey: string }>('/api/public/push/key');
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
}

export function RemindMe({ receiptId, label = 'Remind me', className, size = 'md' }: { receiptId: string; label?: string; className?: string; size?: 'sm' | 'md' }) {
  const [state, setState] = useState<State>('checking');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supported()) return setState('unsupported');
    if (Notification.permission === 'denied') return setState('denied');
    const mine = remembered(receiptId);
    if (!mine) return setState('off');
    void pushSubscription(false)
      .then((sub) => setState(sub?.endpoint === mine ? 'on' : 'off'))
      .catch(() => setState('off'));
  }, [receiptId]);

  const turnOn = async () => {
    setState('busy');
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return setState(permission === 'denied' ? 'denied' : 'off');
      const sub = await pushSubscription(true);
      if (!sub) throw new Error('No push subscription');
      await publicApi(`/api/public/receipts/${receiptId}/push`, { body: sub.toJSON() });
      remember(receiptId, sub.endpoint);
      setState('on');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t turn reminders on');
      setState('off');
    }
  };
  const turnOff = async () => {
    setState('busy');
    try {
      const sub = await pushSubscription(false);
      if (sub) await publicApi(`/api/public/receipts/${receiptId}/push/off`, { body: { endpoint: sub.endpoint } });
    } finally {
      remember(receiptId, null);
      setState('off');
    }
  };

  if (state === 'checking' || state === 'unsupported') return null; // Calendars carry reminders too.
  const icon = size === 'sm' ? 'size-3.5' : 'size-4';
  const base = cn(
    'inline-flex items-center gap-1.5 rounded-[var(--form-radius,0.5rem)] border border-current/15 font-medium transition-colors hover:bg-current/[0.05] disabled:opacity-60',
    size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
    className,
  );
  if (state === 'denied')
    return (
      <span className={cn('inline-flex items-center gap-1.5 text-xs opacity-70', className)} title="Allow notifications for this site in your browser’s settings">
        <BellOffIcon className={icon} /> Notifications are blocked
      </span>
    );
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        className={base}
        disabled={state === 'busy'}
        onClick={() => void (state === 'on' ? turnOff() : turnOn())}
        aria-pressed={state === 'on'}
        title={state === 'on' ? 'Turn reminders off on this device' : 'A day before and an hour before, on this device. No email needed.'}
      >
        {state === 'busy' ? <Spinner className={icon} /> : state === 'on' ? <BellRingIcon className={icon} /> : <BellIcon className={icon} />}
        {state === 'on' ? 'Reminders on' : label}
      </button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

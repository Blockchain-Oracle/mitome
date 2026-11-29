// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// A guest ("Try it now") keeps their workspace by adding a way back in to the
// same account: a passkey, or an email confirmed by a link. Then they save a
// recovery kit, because their answer keys live in this browser and the first
// recovery key was never shown. Nothing moves: same account, forms and keys.
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRightIcon, FingerprintIcon, MailCheckIcon, MailIcon } from 'lucide-react';
import type { VaultContents } from '@mitome/crypto';
import { Button } from '@mitome/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@mitome/ui/components/dialog';
import { Input } from '@mitome/ui/components/input';
import { Spinner } from '@mitome/ui/components/spinner';
import { toast } from '@mitome/ui/components/sonner';
import { authClient } from '@/lib/auth-client';
import type { Me } from '@/lib/api';
import { refreshMe } from './queries';
import { resealKeys } from '@/features/keys/setup';
import { RecoveryKitCard, SavedCheckbox } from '@/features/keys/recovery-kit-card';

// One dialog for the whole app, opened from the banner, the account menu or a guarded action.
let isOpen = false;
const listeners = new Set<() => void>();
const setOpen = (v: boolean) => {
  isOpen = v;
  listeners.forEach((l) => l());
};
export const openKeepWorkspace = () => setOpen(true);
const useIsOpen = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => isOpen,
  );

// The address a guest asked to confirm, so the banner can say where the link went.
const pendingKey = (userId: string) => `mitome:keep-email:${userId}`;
export function pendingEmail(userId: string): string | null {
  try {
    return localStorage.getItem(pendingKey(userId));
  } catch {
    return null;
  }
}
function setPendingEmail(userId: string, email: string | null) {
  try {
    if (email) localStorage.setItem(pendingKey(userId), email);
    else localStorage.removeItem(pendingKey(userId));
  } catch {
    // Storage blocked: the banner just won't name the address.
  }
}

/** A slim bar on every owner page while the workspace is a guest's. */
export function GuestBanner({ me }: { me: Me }) {
  if (!me.user.isGuest) return null;
  const sentTo = pendingEmail(me.user.id);
  return (
    <div className="flex items-center justify-center gap-x-3 border-y bg-background/70 px-4 py-1.5 text-[13px] backdrop-blur">
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-seal" />
      <p className="min-w-0 truncate text-muted-foreground">
        {sentTo ? (
          <>
            Open the link we sent to <span className="font-medium text-foreground">{sentTo}</span> to keep this workspace.
          </>
        ) : (
          <>
            <span className="font-medium text-foreground">Guest workspace.</span> Live on Midnight Preview, not kept yet.
          </>
        )}
      </p>
      <Button size="xs" variant={sentTo ? 'ghost' : 'outline'} onClick={openKeepWorkspace} className="shrink-0">
        {sentTo ? 'Other ways' : 'Keep it'}
      </Button>
    </div>
  );
}

/** Once a guest's emailed link has been opened, say so once. */
export function useKeptNotice(me: Me) {
  useEffect(() => {
    if (me.user.isGuest || !pendingEmail(me.user.id)) return;
    setPendingEmail(me.user.id, null);
    toast.success('Your workspace is yours', { description: `Sign in with ${me.user.email} from now on.` });
  }, [me.user.id, me.user.isGuest, me.user.email]);
}

type Step = { kind: 'choose' } | { kind: 'kit'; via: 'passkey' | 'email'; email?: string };

export function KeepWorkspaceDialog({ me, keys }: { me: Me; keys: VaultContents }) {
  const open = useIsOpen();
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  useEffect(() => {
    if (open) setStep({ kind: 'choose' });
  }, [open]);
  // The vault is re-sealed as the kit appears, so the only way out is Done: closing
  // early would leave a recovery key nobody saved.
  const onOpenChange = (v: boolean) => (v || step.kind !== 'kit' ? setOpen(v) : undefined);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" showCloseButton={step.kind !== 'kit'}>
        {step.kind === 'choose' ? <ChooseWay me={me} onDone={setStep} /> : <SaveKit me={me} keys={keys} step={step} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ChooseWay({ me, onDone }: { me: Me; onDone: (s: Step) => void }) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState<'passkey' | 'email' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const addPasskey = async () => {
    setError(null);
    setBusy('passkey');
    const result = await authClient.passkey.addPasskey({ name: 'Mitome passkey' });
    setBusy(null);
    if (result?.error) {
      const message = result.error.message ?? '';
      if (/cancel|abort|not allowed/i.test(message)) return;
      setError(
        /fresh/i.test(message) ? 'This browser can’t add a passkey to a guest session that’s over a day old. Use your email instead.' : message || 'Adding the passkey failed. Try your email instead.',
      );
      return;
    }
    await refreshMe(queryClient);
    onDone({ kind: 'kit', via: 'passkey' });
  };

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy('email');
    const { error: failed } = await authClient.changeEmail({ newEmail: email.trim(), callbackURL: `${window.location.origin}/home` });
    setBusy(null);
    if (failed) return setError(failed.message ?? 'We couldn’t send the link. Try again.');
    setPendingEmail(me.user.id, email.trim());
    onDone({ kind: 'kit', via: 'email', email: email.trim() });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Keep this workspace</DialogTitle>
        <DialogDescription>Your forms, answers and keys stay exactly as they are. Pick how you’ll sign in next time.</DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div className="flex items-start gap-3 rounded-xl border p-4">
          <FingerprintIcon className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <p className="font-medium">Passkey</p>
              <p className="text-sm text-muted-foreground">Face ID, Touch ID, Windows Hello or a security key. Nothing to type.</p>
            </div>
            <Button onClick={() => void addPasskey()} disabled={busy !== null}>
              {busy === 'passkey' ? <Spinner /> : <FingerprintIcon />}
              Add a passkey
            </Button>
          </div>
        </div>
        <form onSubmit={sendLink} className="flex items-start gap-3 rounded-xl border p-4">
          <MailIcon className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <p className="font-medium">Email</p>
              <p className="text-sm text-muted-foreground">We send a link to confirm it’s yours. Open it in this browser.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input type="email" required autoComplete="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Your email" />
              <Button type="submit" variant="outline" disabled={busy !== null || !email.trim()} className="shrink-0">
                {busy === 'email' && <Spinner />}
                Send link
              </Button>
            </div>
          </div>
        </form>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </>
  );
}

function SaveKit({ me, keys, step, onDone }: { me: Me; keys: VaultContents; step: Extract<Step, { kind: 'kit' }>; onDone: () => void }) {
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const started = useRef(false);

  const make = () => {
    setFailed(false);
    resealKeys(me.user.id, keys).then(setRecoveryKey, () => setFailed(true));
  };
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    make();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = () => {
    onDone();
    if (step.via === 'passkey') toast.success('Your workspace is yours', { description: 'Sign in with your passkey from now on.' });
    else toast('One step left', { description: `Open the link we sent to ${step.email} to keep this workspace.` });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Save your recovery kit</DialogTitle>
        <DialogDescription>Answers are locked to a key in this browser. On another device you sign in, then enter this recovery key to open them. Mitome can’t reset it.</DialogDescription>
      </DialogHeader>
      {step.via === 'email' && (
        <p className="flex items-start gap-2 rounded-xl bg-muted/60 px-3 py-2.5 text-sm">
          <MailCheckIcon className="mt-0.5 size-4 shrink-0" />
          <span>
            Link sent to <span className="font-medium">{step.email}</span>. Open it in this browser to finish. If that email already has a Mitome account, sign in to it instead: a guest workspace can’t join one.
          </span>
        </p>
      )}
      {failed ? (
        <div className="rounded-2xl bg-muted/60 p-5 text-sm">
          <p className="mb-3">Making your recovery key failed.</p>
          <Button variant="outline" onClick={make}>
            Try again
          </Button>
        </div>
      ) : (
        <RecoveryKitCard recoveryKey={recoveryKey} account={step.email ?? (me.user.isGuest ? 'Guest workspace' : me.user.email)} onSaved={() => setSaved(true)} />
      )}
      <SavedCheckbox checked={saved} onChange={setSaved} />
      <div className="flex justify-end">
        <Button onClick={finish} disabled={!recoveryKey || !saved}>
          Done
          <ArrowRightIcon data-icon="inline-end" />
        </Button>
      </div>
    </>
  );
}

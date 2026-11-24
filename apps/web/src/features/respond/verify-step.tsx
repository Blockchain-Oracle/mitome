// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The verification steps a person passes inside the form. Each shows what the
// form learns and what stays private, then the one action that proves it:
//   passport checks: scan a QR with the ZKPassport app (phone: open the app)
//   email:           a 6-digit code
//   account:         sign in with GitHub, Discord or X in a small window
//   token, wallet:   sign a free message in their own wallet (no funds move)
// One passport scan covers every passport check on the form.
import { useEffect, useRef, useState } from 'react';
import { AlertCircleIcon, CheckIcon, ExternalLinkIcon, MailIcon, RotateCcwIcon, SmartphoneIcon, WalletIcon } from 'lucide-react';
import { siDiscord, siGithub, siX } from 'simple-icons';
import { PASSPORT_CHECKS, type Check, type VerificationBlock } from '@mitome/form-schema';
import { cn } from '@mitome/ui/lib/utils';
import { CheckError, checker, connectAccount, type AccountProvider, type SessionInfo } from './checker';
import { CheckFacts, checkCopy, providerName } from './check-copy';
import type { Respondent } from './use-respondent';
import type { PassportPhase } from './passport';

const errorText = (err: unknown) => (err instanceof CheckError || err instanceof Error ? err.message : 'Something went wrong. Try again.');

export function FormButton({ children, onClick, disabled, busy, variant = 'solid', type = 'button', className }: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  busy?: boolean;
  variant?: 'solid' | 'outline';
  type?: 'button' | 'submit';
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      className={cn(
        'inline-flex h-11 items-center justify-center gap-2 rounded-[var(--form-radius)] px-5 text-[15px] font-medium transition-[opacity,background-color] disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'solid' ? 'bg-[var(--form-accent)] text-[var(--form-button-text)] hover:opacity-90' : 'border border-current/25 hover:bg-current/[0.06]',
        className,
      )}
    >
      {busy && <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />}
      {children}
    </button>
  );
}

function BrandIcon({ icon, className }: { icon: { path: string; title: string }; className?: string }) {
  return (
    <svg role="img" aria-label={icon.title} viewBox="0 0 24 24" className={cn('size-4 fill-current', className)}>
      <path d={icon.path} />
    </svg>
  );
}

const ACCOUNT_ICONS: Record<AccountProvider, { path: string; title: string }> = { github: siGithub, discord: siDiscord, x: siX };

function Problem({ children, onRetry }: { children: React.ReactNode; onRetry?: () => void }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-sm text-[#cb2a2f]">
      <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
      <span className="flex-1">{children}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="inline-flex shrink-0 items-center gap-1 font-medium underline-offset-4 hover:underline">
          <RotateCcwIcon className="size-3.5" />
          Try again
        </button>
      )}
    </p>
  );
}

export function Verified({ label = 'Verified' }: { label?: string }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-full bg-[color-mix(in_srgb,var(--form-midnight)_12%,transparent)] px-3 py-1.5 text-sm font-medium text-[var(--form-midnight)]">
      <CheckIcon className="size-4" strokeWidth={2.5} />
      {label}
    </p>
  );
}

/** Starts (or reuses) the checker session; refreshes what already passed. */
function useSession(r: Respondent) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const s = await r.checks.ensureSession();
      setSession(s);
      return s;
    } catch (err) {
      setError(errorText(err));
      return null;
    } finally {
      setBusy(false);
    }
  };
  /** After the checker accepts something, take its own list of what passed. */
  const refresh = async (s: SessionInfo) => {
    const status = await checker.status(s.sessionId);
    await r.checks.markPassed(status.passed);
  };
  return { session, open, refresh, error, setError, busy };
}

export function VerificationStep({ block, r, active }: { block: VerificationBlock; r: Respondent; active: boolean }) {
  const check = block.check;
  const done = r.checks.passed.has(check.kind);
  const preview = r.mode === 'preview';
  const passportDoneEarlier = done && PASSPORT_CHECKS.includes(check.kind);

  return (
    <div className="max-w-md space-y-5">
      <CheckFacts check={check} />
      {done ? (
        <div className="space-y-3">
          <Verified label={passportDoneEarlier ? 'Verified with your passport scan' : 'Verified'} />
          {r.checks.passError && <Problem onRetry={r.checks.retryPass}>{r.checks.passError}</Problem>}
        </div>
      ) : preview ? (
        <div className="space-y-2">
          <FormButton onClick={() => void r.checks.markPassed([check.kind])}>{checkCopy(check).action}</FormButton>
          <p className="text-xs opacity-60">Preview: the check is skipped here. People see the real step.</p>
        </div>
      ) : check.kind === 'email' ? (
        <EmailStep r={r} check={check} active={active} />
      ) : check.kind === 'account' ? (
        <AccountStep r={r} check={check} />
      ) : check.kind === 'token' || check.kind === 'wallet' ? (
        <WalletStep r={r} check={check} />
      ) : (
        <PassportStep r={r} active={active} />
      )}
      {!done && r.checks.passError && <Problem onRetry={r.checks.retryPass}>{r.checks.passError}</Problem>}
    </div>
  );
}

// --- Passport ------------------------------------------------------------------

const isPhone = () => window.matchMedia('(pointer: coarse)').matches && window.matchMedia('(max-width: 820px)').matches;

function QrCode({ text }: { text: string }) {
  const [svg, setSvg] = useState<string>('');
  useEffect(() => {
    let live = true;
    void import('qrcode').then((QR) => QR.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }).then((s) => live && setSvg(s)));
    return () => {
      live = false;
    };
  }, [text]);
  return (
    <div className="size-60 shrink-0 rounded-xl bg-white p-3 shadow-sm ring-1 ring-black/5">
      {svg ? <div className="size-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="size-full animate-pulse rounded bg-black/5" />}
    </div>
  );
}

const PASSPORT_PHASES: Record<PassportPhase, string> = {
  waiting: 'Scan with your phone’s camera',
  scanned: 'Check your phone and tap Accept',
  proving: 'Your phone is making the proof…',
  checking: 'Checking the proof…',
};

function PassportStep({ r, active }: { r: Respondent; active: boolean }) {
  const s = useSession(r);
  const [request, setRequest] = useState<{ url: string; cancel: () => void } | null>(null);
  const [phase, setPhase] = useState<PassportPhase>('waiting');
  const [showQr, setShowQr] = useState(() => !isPhone());
  const cancel = useRef<() => void>(() => {});
  useEffect(() => () => cancel.current(), []);
  useEffect(() => {
    if (!active) cancel.current();
  }, [active]);

  const begin = async () => {
    cancel.current();
    setRequest(null);
    setPhase('waiting');
    const session = await s.open();
    if (!session) return;
    try {
      const req = await checker.passportRequest(session.sessionId);
      const { requestPassport } = await import('./passport');
      const handle = await requestPassport(req, { title: r.doc.title, logoUrl: r.doc.theme.logoUrl }, {
        onPhase: setPhase,
        onProofs: async (proofs, result) => {
          try {
            await checker.passportProofs(session.sessionId, proofs, result);
            await r.checks.markPassed(req.checks.map((c) => c.kind));
            return true;
          } catch (err) {
            s.setError(errorText(err));
            setRequest(null);
            return false;
          }
        },
        onReject: () => (s.setError('You declined on your phone.'), setRequest(null)),
        onError: (e) => (s.setError(e || 'The passport app on your phone reported a problem. Try again.'), setRequest(null)),
      });
      cancel.current = handle.cancel;
      setRequest(handle);
    } catch (err) {
      s.setError(errorText(err));
    }
  };

  if (!request)
    return (
      <div className="space-y-3">
        <FormButton onClick={() => void begin()} busy={s.busy}>
          <SmartphoneIcon className="size-4" />
          Scan your passport or ID
        </FormButton>
        <p className="text-xs leading-relaxed opacity-60">
          Your phone reads the chip in your passport or ID card and proves only what this form asks. Nothing on it is shared. It uses the free{' '}
          <a className="underline underline-offset-2" href="https://zkpassport.id" target="_blank" rel="noreferrer">
            ZKPassport app
          </a>
          .
        </p>
        {s.error && <Problem onRetry={() => void begin()}>{s.error}</Problem>}
      </div>
    );

  return (
    <div className="space-y-4">
      {showQr ? (
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <QrCode text={request.url} />
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-2 font-medium">
              {phase !== 'waiting' && <span className="size-2 animate-pulse rounded-full bg-[var(--form-midnight)]" />}
              {PASSPORT_PHASES[phase]}
            </p>
            <p className="opacity-60">Open the ZKPassport app if your camera doesn’t offer it.</p>
            <button type="button" className="inline-flex items-center gap-1 underline-offset-4 opacity-70 hover:underline" onClick={() => setShowQr(false)}>
              On your phone already? Open the app
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <FormButton onClick={() => window.open(request.url, '_blank', 'noopener')}>
            <ExternalLinkIcon className="size-4" />
            Open the passport app
          </FormButton>
          <p className="flex items-center gap-2 text-sm">
            {phase !== 'waiting' && <span className="size-2 animate-pulse rounded-full bg-[var(--form-midnight)]" />}
            {phase === 'waiting' ? 'Come back here when the app says done.' : PASSPORT_PHASES[phase]}
          </p>
          <button type="button" className="text-sm underline-offset-4 opacity-70 hover:underline" onClick={() => setShowQr(true)}>
            Show a QR code instead
          </button>
        </div>
      )}
      {s.error && <Problem onRetry={() => void begin()}>{s.error}</Problem>}
    </div>
  );
}

// --- Email ---------------------------------------------------------------------

function CodeInput({ onComplete, disabled }: { onComplete: (code: string) => void; disabled?: boolean }) {
  const [code, setCode] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <label className="relative block w-full max-w-[19rem] cursor-text">
      <span className="sr-only">6-digit code</span>
      <input
        ref={ref}
        value={code}
        disabled={disabled}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, '').slice(0, 6);
          setCode(v);
          if (v.length === 6) onComplete(v);
        }}
        className="absolute inset-0 z-10 w-full cursor-text bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
      />
      <span className="grid grid-cols-6 gap-1.5 sm:gap-2" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            className={cn(
              'flex aspect-[11/14] items-center justify-center rounded-[var(--form-radius)] border text-2xl tabular-nums transition-colors',
              i === Math.min(code.length, 5) && !disabled ? 'border-[var(--form-accent)] ring-2 ring-[color-mix(in_srgb,var(--form-accent)_25%,transparent)]' : 'border-current/25',
            )}
          >
            {code[i] ?? ''}
          </span>
        ))}
      </span>
    </label>
  );
}

function EmailStep({ r, check, active }: { r: Respondent; check: Extract<Check, { kind: 'email' }>; active: boolean }) {
  const s = useSession(r);
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (active && !sentTo) inputRef.current?.focus({ preventScroll: true });
  }, [active, sentTo]);

  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return s.setError('Enter an email address like name@example.com');
    if (check.mode === 'domain' && check.domains?.length && !check.domains.some((d) => email.trim().toLowerCase().endsWith(`@${d.toLowerCase()}`))) {
      return s.setError(`Use an address at ${check.domains.join(' or ')}`);
    }
    setBusy(true);
    const session = await s.open();
    try {
      if (session) {
        await checker.sendEmail(session.sessionId, email.trim());
        setSentTo(email.trim());
      }
    } catch (err) {
      s.setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (code: string) => {
    setBusy(true);
    s.setError(undefined);
    try {
      const session = await s.open();
      if (!session) return;
      await checker.confirmEmail(session.sessionId, code);
      await s.refresh(session);
    } catch (err) {
      s.setError(errorText(err));
      setAttempt((a) => a + 1);
    } finally {
      setBusy(false);
    }
  };

  if (!sentTo)
    return (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void send();
        }}
      >
        <input
          ref={inputRef}
          type="email"
          inputMode="email"
          autoComplete="email"
          aria-label="Your email address"
          placeholder={check.mode === 'domain' && check.domains?.[0] ? `you@${check.domains[0]}` : 'name@example.com'}
          value={email}
          onChange={(e) => (setEmail(e.target.value), s.setError(undefined))}
          onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()}
          className="w-full border-0 border-b border-current/25 bg-transparent pb-2 text-xl text-current outline-none placeholder:text-current placeholder:opacity-30 focus:border-[var(--form-accent)]"
        />
        <FormButton type="submit" busy={busy || s.busy}>
          <MailIcon className="size-4" />
          Send me a code
        </FormButton>
        {s.error && <Problem>{s.error}</Problem>}
      </form>
    );

  return (
    <div className="space-y-3" onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()}>
      <p className="text-sm">
        We sent a 6-digit code to <strong className="font-medium">{sentTo}</strong>.
      </p>
      <CodeInput key={attempt} onComplete={(c) => void confirm(c)} disabled={busy} />
      <div className="flex gap-4 text-sm opacity-70">
        <button type="button" className="underline-offset-4 hover:underline" onClick={() => void send()}>
          Send a new code
        </button>
        <button type="button" className="underline-offset-4 hover:underline" onClick={() => (setSentTo(null), s.setError(undefined))}>
          Use a different email
        </button>
      </div>
      {s.error && <Problem>{s.error}</Problem>}
    </div>
  );
}

// --- Accounts ------------------------------------------------------------------

function AccountStep({ r, check }: { r: Respondent; check: Extract<Check, { kind: 'account' }> }) {
  const s = useSession(r);
  const [available, setAvailable] = useState<AccountProvider[] | null>(null);
  const [pending, setPending] = useState<AccountProvider | null>(null);
  useEffect(() => {
    void s.open().then((session) => session && setAvailable(session.accountProviders));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async (provider: AccountProvider) => {
    const session = await s.open();
    if (!session) return;
    setPending(provider);
    s.setError(undefined);
    const result = await connectAccount(session.sessionId, provider);
    setPending(null);
    if (result.ok) await s.refresh(session).catch((err: unknown) => s.setError(errorText(err)));
    else if (result.message) s.setError(result.message);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:max-w-xs">
        {check.providers.map((p) => {
          const off = available !== null && !available.includes(p);
          return (
            <FormButton key={p} variant="outline" onClick={() => void connect(p)} busy={pending === p} disabled={off || (pending !== null && pending !== p)} className="justify-start">
              <BrandIcon icon={ACCOUNT_ICONS[p]} />
              Continue with {providerName(p)}
              {off && <span className="ml-auto text-xs font-normal opacity-60">Not available yet</span>}
            </FormButton>
          );
        })}
      </div>
      <p className="text-xs opacity-60">A small window opens to sign in. The form never sees which account you used.</p>
      {s.error && <Problem>{s.error}</Problem>}
    </div>
  );
}

// --- Wallets -------------------------------------------------------------------

interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}
interface WalletInfo {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
}

/** Wallets installed in this browser (EIP-6963), plus a legacy injected one. */
function useWallets() {
  const [wallets, setWallets] = useState<{ info: WalletInfo; provider: Eip1193 }[]>([]);
  useEffect(() => {
    const seen = new Map<string, { info: WalletInfo; provider: Eip1193 }>();
    const onAnnounce = (e: Event) => {
      const d = (e as CustomEvent<{ info: WalletInfo; provider: Eip1193 }>).detail;
      if (!d?.info?.uuid || seen.has(d.info.rdns || d.info.uuid)) return;
      seen.set(d.info.rdns || d.info.uuid, d);
      setWallets([...seen.values()]);
    };
    window.addEventListener('eip6963:announceProvider', onAnnounce);
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    const legacy = setTimeout(() => {
      const injected = (window as { ethereum?: Eip1193 }).ethereum;
      if (seen.size === 0 && injected) setWallets([{ info: { uuid: 'injected', name: 'Browser wallet', icon: '', rdns: 'injected' }, provider: injected }]);
    }, 400);
    return () => {
      window.removeEventListener('eip6963:announceProvider', onAnnounce);
      clearTimeout(legacy);
    };
  }, []);
  return wallets;
}

const toHexUtf8 = (text: string) => `0x${Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, '0')).join('')}`;

function WalletStep({ r, check }: { r: Respondent; check: Extract<Check, { kind: 'token' | 'wallet' }> }) {
  const s = useSession(r);
  const wallets = useWallets();
  const [pending, setPending] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const connect = async (w: { info: WalletInfo; provider: Eip1193 }) => {
    setPending(w.info.uuid);
    s.setError(undefined);
    try {
      const session = await s.open();
      if (!session) return;
      const [address] = (await w.provider.request({ method: 'eth_requestAccounts' })) as string[];
      if (!address) throw new Error('Your wallet didn’t share an address.');
      const { message } = await checker.walletChallenge(session.sessionId, address);
      const signature = (await w.provider.request({ method: 'personal_sign', params: [toHexUtf8(message), address] })) as string;
      await checker.walletVerify(session.sessionId, message, signature);
      await s.refresh(session);
    } catch (err) {
      const code = (err as { code?: number })?.code;
      s.setError(code === 4001 ? 'You cancelled in your wallet.' : errorText(err));
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="space-y-3">
      {wallets.length > 0 ? (
        <div className="flex flex-col gap-2 sm:max-w-xs">
          {wallets.map((w) => (
            <FormButton key={w.info.uuid} variant="outline" className="justify-start" busy={pending === w.info.uuid} disabled={pending !== null && pending !== w.info.uuid} onClick={() => void connect(w)}>
              {w.info.icon ? <img src={w.info.icon} alt="" className="size-5 rounded" /> : <WalletIcon className="size-4" />}
              {w.info.name}
            </FormButton>
          ))}
        </div>
      ) : (
        <div className="space-y-2 rounded-[var(--form-radius)] border border-current/15 p-4 text-sm">
          <p className="font-medium">No wallet in this browser</p>
          <p className="opacity-70">Open this form in your wallet app’s browser (MetaMask, Coinbase Wallet, Rainbow…) or in a browser with a wallet extension.</p>
          <button
            type="button"
            className="font-medium underline-offset-4 hover:underline"
            onClick={() => {
              void navigator.clipboard.writeText(location.href);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? 'Link copied' : 'Copy this form’s link'}
          </button>
        </div>
      )}
      <p className="text-xs opacity-60">
        You sign a message for free; nothing moves from your wallet. {check.kind === 'token' ? 'Mitome reads the balance, then forgets the address.' : 'Mitome checks the list, then forgets the address.'}
      </p>
      {s.error && <Problem>{s.error}</Problem>}
    </div>
  );
}

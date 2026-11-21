// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The form a person fills in: one question per screen (or one page), in the
// owner's theme, keyboard first. Nothing here says "proof" or "wallet" until
// the person has pressed Submit, and then only if the proof isn't ready yet.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  AnimatePresence,
  LazyMotion,
  domAnimation,
  m as motion,
  useIsPresent,
  useReducedMotion,
} from "motion/react";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClockIcon,
  CornerDownLeftIcon,
  LockIcon,
  PauseIcon,
  ShieldCheckIcon,
  XIcon,
} from "lucide-react";
import type { Block, Ending } from "@mitome/form-schema";
import { cn } from "@mitome/ui/lib/utils";
import { MitomeMark } from "@mitome/ui/components/mitome-mark";
import { themeStyle } from "./theme";
import { AnswerInput } from "./inputs";
import { FormButton, VerificationStep } from "./verify-step";
import {
  postToHost,
  useRespondent,
  type Blocker,
  type Mode,
  type Respondent,
} from "./use-respondent";
import type { PublicForm, ReceiptStatus } from "./types";

interface Props {
  form: PublicForm;
  mode?: Mode;
  embedded?: boolean;
}

export function FormPage({ form, mode = "live", embedded = false }: Props) {
  const r = useRespondent(form, mode, { wakeOnStart: embedded });
  const doc = r.doc;
  const root = useRef<HTMLDivElement>(null);
  const single = doc.settings.layout === "single_page";
  // With the proof already made, sending takes a moment: no overlay for that.
  const slowSend = useDelayedFlag(!!r.sending, 600);
  const sealing =
    !!r.sending &&
    (!!r.sending.error || r.sending.stage !== "sending" || slowSend);

  // Embedded single-page forms tell the host page how tall they are.
  useEffect(() => {
    if (!embedded || !root.current) return;
    const el = root.current;
    const ro = new ResizeObserver(() =>
      postToHost({
        type: "mitome:height",
        slug: form.slug,
        height: Math.ceil(el.scrollHeight),
      }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [embedded, form.slug]);

  const bg = doc.theme.backgroundImageUrl
    ? {
        backgroundImage: `url(${JSON.stringify(doc.theme.backgroundImageUrl)})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }
    : {};

  return (
    // LazyMotion with only the DOM animation features keeps Motion small on this page.
    <LazyMotion features={domAnimation} strict>
      <div
        ref={root}
        style={{ ...themeStyle(doc.theme), ...bg }}
        className={cn(
          "relative flex flex-col antialiased selection:bg-[color-mix(in_srgb,var(--form-accent)_25%,transparent)]",
          embedded && !single ? "h-svh overflow-hidden" : "min-h-svh",
        )}
      >
        {doc.settings.progressBar &&
          !r.blocker &&
          r.screen.kind === "block" &&
          !single && (
            <div
              className="absolute inset-x-0 top-0 z-20 h-1 bg-current/10"
              role="progressbar"
              aria-valuenow={Math.round(r.progress * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progress"
            >
              <div
                className="h-full bg-[var(--form-accent)] transition-[width] duration-500 ease-out"
                style={{ width: `${r.progress * 100}%` }}
              />
            </div>
          )}
        {doc.theme.logoUrl && (
          <header className="absolute top-0 left-0 z-10 p-5 md:p-8">
            <img
              src={doc.theme.logoUrl}
              alt=""
              className="h-8 w-auto max-w-40 object-contain"
            />
          </header>
        )}
        <main className="flex min-h-0 flex-1 flex-col">
          {r.blocker ? (
            <Centered>
              <BlockerScreen blocker={r.blocker} r={r} />
            </Centered>
          ) : r.screen.kind === "ending" ? (
            <Centered>
              <EndingScreen r={r} />
            </Centered>
          ) : single ? (
            <SinglePage r={r} />
          ) : (
            <OnePerScreen r={r} />
          )}
        </main>
        <Footer r={r} single={single} />
        <AnimatePresence>
          {sealing && (
            <SealingMoment
              r={r}
              onRetry={() => (r.retrySend(), single ? r.submitAll() : r.next())}
            />
          )}
        </AnimatePresence>
      </div>
    </LazyMotion>
  );
}

function useDelayedFlag(on: boolean, ms: number) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) return setLate(false);
    const t = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
  return on && late;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6 py-16 md:px-12">
      <div className="w-full max-w-[640px]">{children}</div>
    </div>
  );
}

// --- One question per screen ---------------------------------------------------

function OnePerScreen({ r }: { r: Respondent }) {
  const reduce = useReducedMotion();
  const key = r.screen.kind === "block" ? r.screen.id : r.screen.kind;
  const y = reduce ? 0 : 40 * r.direction;

  // Enter moves on; Shift+Enter is a new line in long answers.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.isComposing || r.sending) return;
      const t = e.target as HTMLElement;
      if (t.tagName === "BUTTON" || t.tagName === "A") return;
      if (t.tagName === "TEXTAREA" && e.shiftKey) return;
      e.preventDefault();
      if (r.screen.kind === "welcome") r.start();
      else r.next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [r]);

  // The next screen mounts at once and slides in while the last one leaves, so
  // its input has focus immediately and no keystroke lands on the old screen.
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <AnimatePresence initial={false} custom={r.direction}>
        <motion.div
          key={key}
          initial={{ opacity: 0, y }}
          animate={{
            opacity: 1,
            y: 0,
            transition: {
              duration: reduce ? 0.12 : 0.4,
              ease: [0.22, 1, 0.36, 1],
              delay: reduce ? 0 : 0.06,
            },
          }}
          exit={{
            opacity: 0,
            y: -y,
            transition: { duration: reduce ? 0.1 : 0.25, ease: [0.4, 0, 1, 1] },
          }}
          className="absolute inset-0 flex items-center justify-center overflow-y-auto px-6 py-20 md:px-12"
        >
          <Screen>
            {(present) =>
              r.screen.kind === "welcome" ? (
                <Welcome r={r} />
              ) : r.current ? (
                <BlockScreen block={r.current} r={r} active={present} />
              ) : null
            }
          </Screen>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** A screen that is leaving takes no clicks, focus or keyboard shortcuts. */
function Screen({ children }: { children: (present: boolean) => ReactNode }) {
  const present = useIsPresent();
  return (
    <div className="w-full max-w-[640px]" inert={!present}>
      {children(present)}
    </div>
  );
}

function Welcome({ r }: { r: Respondent }) {
  const w = r.doc.welcome!;
  return (
    <div className="space-y-6">
      <h1 className="text-[32px] leading-tight font-title tracking-tight text-balance md:text-[40px]">
        {w.title || r.doc.title}
      </h1>
      {w.description && (
        <p className="text-lg whitespace-pre-line opacity-70 md:text-xl">
          {w.description}
        </p>
      )}
      <div className="flex items-center gap-3 pt-2">
        <FormButton onClick={r.start}>{w.buttonLabel}</FormButton>
        <EnterHint />
      </div>
      <TimeAndPrivacy r={r} />
    </div>
  );
}

/** Before starting: how long it takes and what stays private. */
function TimeAndPrivacy({ r }: { r: Respondent }) {
  const questions = r.doc.blocks.filter((b) => b.type !== "statement").length;
  // About 10 seconds a question and a minute a check, rounded up.
  const minutes = Math.max(
    1,
    Math.ceil((questions * 10 + r.form.checks.length * 60) / 60),
  );
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-sm opacity-60">
      <span className="inline-flex items-center gap-1.5">
        <ClockIcon className="size-4" />
        Takes {minutes} minute{minutes === 1 ? "" : "s"}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <LockIcon className="size-4" />
        Only the form owner can read your answers
      </span>
    </div>
  );
}

function EnterHint({ label = "press Enter" }: { label?: string }) {
  return (
    <span className="hidden items-center gap-1 text-xs opacity-60 sm:inline-flex">
      {label} <CornerDownLeftIcon className="size-3.5" />
    </span>
  );
}

function Media({ url }: { url: string }) {
  return /\.(mp4|webm)(\?|$)/i.test(url) ? (
    <video
      src={url}
      controls
      className="max-h-72 w-full rounded-[var(--form-radius)] object-cover"
    />
  ) : (
    <img
      src={url}
      alt=""
      className="max-h-72 rounded-[var(--form-radius)] object-cover"
    />
  );
}

function BlockScreen({
  block,
  r,
  active,
  single = false,
}: {
  block: Block;
  r: Respondent;
  active: boolean;
  single?: boolean;
}) {
  const n = r.numbers.get(block.id);
  const required = "required" in block && block.required;
  const showProblem = r.problem && r.current?.id === block.id;
  const okLabel = r.isLast
    ? r.doc.settings.strings.submit
    : block.type === "statement"
      ? block.buttonLabel || "Continue"
      : r.doc.settings.strings.next;
  const verified =
    block.type === "verification" && r.checks.passed.has(block.check.kind);

  return (
    <div className="flex items-start gap-3" id={`block-${block.id}`}>
      {n !== undefined && (
        <span
          className="mt-[7px] flex shrink-0 items-center gap-1 text-sm text-[var(--form-accent)] tabular-nums md:mt-[9px]"
          aria-hidden
        >
          {n}
          {block.type === "verification" ? (
            <ShieldCheckIcon className="size-3.5" />
          ) : (
            <ArrowRightIcon className="size-3.5" />
          )}
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-2">
        <h2 className="text-[22px] leading-snug font-title tracking-tight text-balance md:text-[26px]">
          {block.title}
          {required && <span className="text-[var(--form-accent)]"> *</span>}
        </h2>
        {block.description && (
          <p className="text-[17px] whitespace-pre-line opacity-70">
            {block.description}
          </p>
        )}
        {"mediaUrl" in block && block.mediaUrl && (
          <div className="pt-3">
            <Media url={block.mediaUrl} />
          </div>
        )}
        <div className="pt-5">
          {block.type === "verification" ? (
            <VerificationStep block={block} r={r} active={active} />
          ) : block.type === "statement" ? null : (
            <AnswerInput
              block={block}
              value={r.answers[block.id]}
              onChange={(v) => r.setAnswer(block.id, v)}
              active={active}
              onPicked={single ? undefined : r.next}
              strings={r.doc.settings.strings}
              other={r.other[block.id]}
              onOther={(t) => r.setOther(block.id, t)}
              file={r.files[block.id]}
              onFile={(f) => r.setFile(block.id, f)}
            />
          )}
        </div>
        <AnimatePresence>
          {showProblem && (
            <motion.p
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="inline-flex items-center gap-2 rounded-[calc(var(--form-radius)*0.6)] bg-[#cb2a2f]/10 px-2.5 py-1 text-sm text-[#cb2a2f]"
            >
              {r.problem}
            </motion.p>
          )}
        </AnimatePresence>
        {!single &&
          (block.type !== "verification" ||
            verified ||
            r.mode === "preview") && (
            <div className="flex items-center gap-3 pt-5">
              <FormButton onClick={r.next} busy={!!r.sending}>
                {okLabel}
                {!r.isLast && block.type !== "statement" && (
                  <CheckIcon className="size-4" />
                )}
              </FormButton>
              <EnterHint />
            </div>
          )}
      </div>
    </div>
  );
}

// --- Single page ----------------------------------------------------------------

function SinglePage({ r }: { r: Respondent }) {
  return (
    <div className="mx-auto w-full max-w-[640px] space-y-16 px-6 py-16 md:py-24">
      {r.doc.welcome?.enabled && (
        <div className="space-y-4">
          <h1 className="text-[32px] leading-tight font-title tracking-tight text-balance md:text-[40px]">
            {r.doc.welcome.title || r.doc.title}
          </h1>
          {r.doc.welcome.description && (
            <p className="text-lg whitespace-pre-line opacity-70">
              {r.doc.welcome.description}
            </p>
          )}
          <TimeAndPrivacy r={r} />
        </div>
      )}
      {r.path.map((id) => {
        const block = r.doc.blocks.find((b) => b.id === id)!;
        return (
          <section
            key={id}
            onFocusCapture={() => r.current?.id !== id && r.goTo(id)}
          >
            <BlockScreen block={block} r={r} active={false} single />
          </section>
        );
      })}
      <div className="flex items-center gap-3">
        <FormButton onClick={r.submitAll} busy={!!r.sending}>
          {r.doc.settings.strings.submit}
        </FormButton>
      </div>
    </div>
  );
}

// --- Footer ---------------------------------------------------------------------

function Footer({ r, single }: { r: Respondent; single: boolean }) {
  const showNav =
    !single &&
    !r.blocker &&
    r.screen.kind === "block" &&
    r.doc.settings.allowBack;
  return (
    <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-3 p-4 md:p-6">
      <a
        href="/"
        target="_blank"
        rel="noreferrer"
        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-[var(--form-radius)] bg-[var(--form-bg)]/80 px-2.5 py-1.5 text-xs opacity-60 backdrop-blur transition-opacity hover:opacity-100"
      >
        <LockIcon className="size-3.5" />
        Sealed in your browser · <MitomeMark className="size-3.5" /> Mitome
      </a>
      {showNav && (
        <div className="pointer-events-auto flex overflow-hidden rounded-[var(--form-radius)] bg-[var(--form-accent)] text-[var(--form-button-text)]">
          <button
            type="button"
            aria-label="Previous question"
            disabled={!r.canGoBack}
            onClick={r.back}
            className="flex size-9 items-center justify-center hover:opacity-80 disabled:opacity-40"
          >
            <ChevronUpIcon className="size-5" />
          </button>
          <span className="w-px bg-[var(--form-button-text)]/25" />
          <button
            type="button"
            aria-label="Next question"
            onClick={r.next}
            className="flex size-9 items-center justify-center hover:opacity-80"
          >
            <ChevronDownIcon className="size-5" />
          </button>
        </div>
      )}
    </footer>
  );
}

// --- The sealing moment ------------------------------------------------------------

const SEAL_STEPS: { key: string; label: string; stages: string[] }[] = [
  { key: "ready", label: "Getting ready", stages: ["loading"] },
  {
    key: "check",
    label: "Checking your answer against the form’s rules",
    stages: ["building"],
  },
  { key: "proof", label: "Making your private proof", stages: ["proving"] },
  {
    key: "seal",
    label: "Sealing it so only the form owner can read it",
    stages: ["sealing", "ready"],
  },
  { key: "send", label: "Sending it to Midnight", stages: ["sending"] },
];

function SealingMoment({ r, onRetry }: { r: Respondent; onRetry: () => void }) {
  const stage = r.sending?.stage ?? "loading";
  const at = SEAL_STEPS.findIndex((s) => s.stages.includes(stage));
  const error = r.sending?.error;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--form-bg)]/85 p-6 backdrop-blur-sm"
      role="status"
      aria-live="polite"
    >
      <motion.div
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="w-full max-w-sm space-y-5 rounded-[calc(var(--form-radius)*1.5)] border border-current/10 bg-[var(--form-bg)] p-6 shadow-xl"
      >
        <div className="space-y-1">
          <p className="text-lg font-medium">
            {error ? "Your answer wasn’t sent" : "Sealing your answer"}
          </p>
          <p className="text-sm opacity-60">
            {error ??
              "This happens on your device, so nobody else sees your answers."}
          </p>
        </div>
        <ol className="space-y-3">
          {SEAL_STEPS.map((s, i) => {
            const done = i < at;
            const active = i === at;
            return (
              <li
                key={s.key}
                className={cn(
                  "flex items-center gap-3 text-sm transition-opacity",
                  !done && !active && "opacity-40",
                )}
              >
                <span className="flex size-5 shrink-0 items-center justify-center">
                  {done ? (
                    <CheckIcon
                      className="size-4 text-[#0070f3]"
                      strokeWidth={2.5}
                    />
                  ) : active && !error ? (
                    <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
                  ) : active && error ? (
                    <XIcon className="size-4 text-[#cb2a2f]" />
                  ) : (
                    <span className="size-1.5 rounded-full bg-current" />
                  )}
                </span>
                <span className={cn(active && "font-medium")}>{s.label}</span>
              </li>
            );
          })}
        </ol>
        {error && (
          <div className="flex gap-2">
            <FormButton onClick={onRetry}>Try again</FormButton>
            <FormButton variant="outline" onClick={r.retrySend}>
              Back to the form
            </FormButton>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

// --- Endings ----------------------------------------------------------------------

const STATUS_TEXT: Record<ReceiptStatus, string> = {
  sponsoring: "Recording on Midnight…",
  submitted: "Recording on Midnight…",
  rebuild: "Recording on Midnight…",
  recorded: "Recorded on Midnight",
  rejected: "The network refused this answer",
};

function EndingScreen({ r }: { r: Respondent }) {
  const ending = (r.doc.endings.find(
    (e) => e.id === (r.screen as { id: string }).id,
  ) ?? r.doc.endings[0]!) as Ending;
  const status = r.receipt?.status;

  // Redirect endings leave once the network has the answer.
  useEffect(() => {
    if (ending.type !== "redirect") return;
    if (r.mode === "preview") return;
    if (status === "submitted" || status === "recorded") {
      const t = setTimeout(
        () => (window.top ?? window).location.assign(ending.url),
        600,
      );
      return () => clearTimeout(t);
    }
  }, [ending, status, r.mode]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-8"
    >
      {ending.type === "thank_you" ? (
        <div className="space-y-4">
          <span className="flex size-11 items-center justify-center rounded-full bg-[var(--form-accent)] text-[var(--form-button-text)]">
            <CheckIcon className="size-5" strokeWidth={2.5} />
          </span>
          <h1 className="text-[28px] leading-tight font-title tracking-tight text-balance md:text-[34px]">
            {ending.title}
          </h1>
          {ending.description && (
            <p className="text-lg whitespace-pre-line opacity-70">
              {ending.description}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <h1 className="text-2xl font-title tracking-tight">
            Thanks, your answer is in.
          </h1>
          <p className="opacity-70">
            Taking you to {new URL(ending.url).hostname} in a moment…
          </p>
        </div>
      )}
      {r.mode === "preview" ? (
        <p className="text-sm opacity-60">
          Preview: answers aren’t sent from here.
        </p>
      ) : (
        r.receipt && (
          <div className="max-w-md space-y-3 rounded-[var(--form-radius)] border border-current/15 p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              {status === "recorded" ? (
                <CheckIcon
                  className="size-4 text-[#0070f3]"
                  strokeWidth={2.5}
                />
              ) : status === "rejected" ? (
                <XIcon className="size-4 text-[#cb2a2f]" />
              ) : (
                <span className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent opacity-70" />
              )}
              {STATUS_TEXT[status ?? "sponsoring"]}
            </p>
            <p className="text-sm opacity-60">
              Your receipt proves your answer was counted, without saying who
              you are. Keep it to check or delete your answer later.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="font-mono text-xs opacity-60">
                {r.receipt.id}
              </span>
              <Link
                to="/r/$id"
                params={{ id: r.receipt.id }}
                target="_blank"
                className="font-medium underline-offset-4 hover:underline"
              >
                View receipt
              </Link>
            </div>
          </div>
        )
      )}
    </motion.div>
  );
}

// --- When this person can't answer -------------------------------------------------

function BlockerScreen({ blocker, r }: { blocker: Blocker; r: Respondent }) {
  const s = r.doc.settings;
  const content: Record<
    Blocker["kind"],
    { icon: ReactNode; title: string; text: string }
  > = {
    answered: {
      icon: <CheckIcon className="size-5" />,
      title: "You’ve already answered this form",
      text: "Each person can answer once. Your answer is sealed and only the form owner can read it.",
    },
    paused: {
      icon: <PauseIcon className="size-5" />,
      title: "This form is paused",
      text: "It isn’t taking answers right now. Try again later.",
    },
    closed: {
      icon: <LockIcon className="size-5" />,
      title: "This form is closed",
      text: s.closedMessage,
    },
    not_open: {
      icon: <ClockIcon className="size-5" />,
      title: "This form isn’t open yet",
      text:
        blocker.kind === "not_open"
          ? `It opens ${new Date(blocker.opensAt * 1000).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}.`
          : "",
    },
    full: {
      icon: <CheckIcon className="size-5" />,
      title: "This form is full",
      text: "It has all the answers it needs. Thanks for stopping by.",
    },
    unsupported: {
      icon: <XIcon className="size-5" />,
      title: "This browser can’t answer this form",
      text: "Open the link in a recent Chrome, Safari, Firefox or Edge.",
    },
  };
  const c = content[blocker.kind];
  return (
    <div className="space-y-4">
      <span className="flex size-11 items-center justify-center rounded-full bg-current/[0.08]">
        {c.icon}
      </span>
      <h1 className="text-[28px] leading-tight font-title tracking-tight text-balance">
        {c.title}
      </h1>
      <p className="text-lg opacity-70">{c.text}</p>
      {blocker.kind === "answered" && blocker.receiptId && (
        <Link
          to="/r/$id"
          params={{ id: blocker.receiptId }}
          className="inline-flex font-medium underline-offset-4 hover:underline"
        >
          See your receipt
        </Link>
      )}
    </div>
  );
}

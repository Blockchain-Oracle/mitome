// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The editor's first-run tour: four tips, each pointing at the part of the
// editor it explains. It runs after onboarding's "Make your first form"
// (`?tour=true`), once per browser.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@mitome/ui/components/button';

const TIPS = [
  {
    target: 'outline',
    title: 'Everything people see, in order',
    text: 'The welcome screen, each question and check, and the endings. Pick any of them to edit it.',
  },
  {
    target: 'canvas',
    title: 'Click any text to change it',
    text: 'Titles, descriptions and buttons edit right here, as people will see them.',
  },
  {
    target: 'settings-tab',
    title: 'Spots, dates and the draw',
    text: 'Settings holds how many get in, first come or by a draw, and when entries close.',
  },
  {
    target: 'publish',
    title: 'Publish on Midnight',
    text: 'The form gets its own contract. People enter with no wallet; Mitome pays the fees.',
  },
] as const;

const SEEN_KEY = 'mitome:editor-tour-seen';
export const tourSeen = () => {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
};

const CARD_WIDTH = 288;
const GAP = 12;

type Box = { top: number; left: number; width: number; height: number };

const CARD_HEIGHT = 170;

/**
 * Where the tip goes: beside a tall target when there's room (the outline), inside
 * its top when there isn't (the canvas), else below a short one (a button) or above.
 */
function placeCard(box: Box | null, vw: number, vh: number) {
  const clampLeft = (x: number) => Math.min(Math.max(GAP, x), vw - CARD_WIDTH - GAP);
  if (!box) return { top: vh / 2 - CARD_HEIGHT / 2, left: vw / 2 - CARD_WIDTH / 2 };
  if (box.height > vh * 0.5) {
    if (box.left + box.width + GAP + CARD_WIDTH < vw) return { top: box.top + 24, left: box.left + box.width + GAP };
    return { top: box.top + 56, left: clampLeft(box.left + box.width / 2 - CARD_WIDTH / 2) };
  }
  const below = box.top + box.height + GAP;
  return { top: below + CARD_HEIGHT < vh ? below : Math.max(GAP, box.top - GAP - CARD_HEIGHT), left: clampLeft(box.left + box.width / 2 - CARD_WIDTH / 2) };
}

export function EditorTour({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const next = useRef<HTMLButtonElement>(null);
  const tip = TIPS[index]!;

  const finish = useCallback(() => {
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      // Storage blocked: the tour may show again next time.
    }
    onDone();
  }, [onDone]);

  // Follow the target as the window changes; skip a tip whose target isn't on screen (a narrow window).
  useLayoutEffect(() => {
    const measure = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${tip.target}"]`);
      const r = el?.getBoundingClientRect();
      if (!r || r.width === 0) return setBox(null);
      setBox({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [tip.target]);

  useEffect(() => next.current?.focus(), [index]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && finish();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish]);

  const last = index === TIPS.length - 1;
  const advance = () => (last ? finish() : setIndex(index + 1));

  const { top: cardTop, left: cardLeft } = placeCard(box, window.innerWidth, window.innerHeight);

  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {box ? (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-lg ring-2 ring-foreground/70 transition-[top,left,width,height] duration-200 ease-out motion-reduce:transition-none"
          style={{ top: box.top - 4, left: box.left - 4, width: box.width + 8, height: box.height + 8, boxShadow: '0 0 0 9999px rgb(17 17 17 / 0.32)' }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-[rgb(17_17_17/0.32)]" />
      )}
      <div className="absolute rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-window" style={{ top: cardTop, left: cardLeft, width: CARD_WIDTH }}>
        <p className="eyebrow flex items-center gap-2">
          <span aria-hidden className="size-1.5 bg-seal" /> Tip {index + 1} of {TIPS.length}
        </p>
        <h2 id="tour-title" className="mt-2.5 text-[15px] font-medium">
          {tip.title}
        </h2>
        <p className="mt-1 text-muted-foreground">{tip.text}</p>
        <div className="mt-4 flex items-center justify-between">
          <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={finish}>
            Skip tour
          </Button>
          <Button ref={next} size="sm" onClick={advance}>
            {last ? 'Got it' : 'Next'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Times the zero-knowledge proof this browser makes, so the page can show it
// happening ("Making your proof… 6 s") and how long it took once it's ready.
import { useEffect, useRef, useState } from 'react';
import type { ProofStage } from './types';

const WORKING: ProofStage[] = ['building', 'proving', 'sealing'];

export function useProofClock(stage: ProofStage) {
  const startedAt = useRef<number | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const [took, setTook] = useState<number | null>(null);

  useEffect(() => {
    if (WORKING.includes(stage)) {
      if (startedAt.current === null) startedAt.current = performance.now();
      setTook(null);
      const t = setInterval(() => setNow(performance.now()), 250);
      return () => clearInterval(t);
    }
    if (stage === 'ready' && startedAt.current !== null) setTook(performance.now() - startedAt.current);
    startedAt.current = null;
  }, [stage]);

  return {
    /** Milliseconds so far while a proof is being made, else null. */
    running: startedAt.current !== null ? Math.max(0, now - startedAt.current) : null,
    /** How long the last finished proof took, in milliseconds. */
    took,
  };
}

export const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;

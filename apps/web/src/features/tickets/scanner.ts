// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The door's camera: the back camera into a <video>, read for QR codes a few
// times a second. Uses the browser's own BarcodeDetector where it has one
// (Chrome on Android), else ZXing compiled to WebAssembly (Safari on iPhone),
// served from Mitome itself rather than a CDN.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

/** How often a frame is read for a code. */
const SCAN_EVERY_MS = 200;
/** The same code is ignored for this long, so one ticket held up isn't read ten times. */
const SAME_CODE_MS = 4_000;

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

async function makeDetector(): Promise<Detector> {
  const Native = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (Native && (await Native.getSupportedFormats().catch((): string[] => [])).includes('qr_code')) return new Native({ formats: ['qr_code'] });
  const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([import('barcode-detector/ponyfill'), import('zxing-wasm/reader/zxing_reader.wasm?url')]);
  prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } });
  return new BarcodeDetector({ formats: ['qr_code'] });
}

export type CameraState = 'starting' | 'running' | 'denied' | 'unavailable' | 'error';

export function useQrCamera(video: RefObject<HTMLVideoElement | null>, onCode: (text: string) => void, paused: boolean) {
  const [state, setState] = useState<CameraState>('starting');
  const [torch, setTorch] = useState<{ on: boolean; toggle: () => void } | null>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const last = { text: '', at: 0 };
    setState('starting');
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setState('unavailable');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch (err) {
        const name = (err as DOMException)?.name;
        return setState(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'unavailable' : 'error');
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      const el = video.current;
      if (!el) return;
      el.srcObject = stream;
      await el.play().catch(() => undefined);
      const track = stream.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
      if (track && caps.torch) {
        const set = (on: boolean) => {
          void track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
          setTorch({ on, toggle: () => set(!on) });
        };
        setTorch({ on: false, toggle: () => set(true) });
      }
      let detector: Detector;
      try {
        detector = await makeDetector();
      } catch {
        return setState('error');
      }
      setState('running');
      const tick = async () => {
        if (stopped) return;
        if (!pausedRef.current && el.readyState >= 2) {
          const found = await detector.detect(el).catch(() => []);
          const text = found[0]?.rawValue;
          const now = Date.now();
          if (text && !(text === last.text && now - last.at < SAME_CODE_MS)) {
            last.text = text;
            last.at = now;
            onCodeRef.current(text);
          }
        }
        timer = setTimeout(() => void tick(), SCAN_EVERY_MS);
      };
      void tick();
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      setTorch(null);
    };
  }, [video, attempt]);

  return { state, torch, retry };
}

// --- Feedback: a short tone and a buzz, so the door doesn't need to look down -------

let audio: AudioContext | undefined;
export function feedback(kind: 'ok' | 'warn' | 'error') {
  navigator.vibrate?.(kind === 'ok' ? 60 : [80, 60, 80]);
  try {
    audio ??= new AudioContext();
    const notes = kind === 'ok' ? [880, 1320] : kind === 'warn' ? [660, 660] : [330, 220];
    notes.forEach((freq, i) => {
      const osc = audio!.createOscillator();
      const gain = audio!.createGain();
      const at = audio!.currentTime + i * 0.12;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.15, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
      osc.connect(gain).connect(audio!.destination);
      osc.start(at);
      osc.stop(at + 0.11);
    });
  } catch {
    // No sound on this device; the screen and the buzz are enough.
  }
}

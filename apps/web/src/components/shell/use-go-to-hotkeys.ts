import { useEffect } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { GO_TO_PREFIX, GO_TO_WINDOW_MS, NAV_ITEMS } from '@/lib/constants';
import { isTypingTarget } from './platform';

/** "G" then a letter jumps to a page (G F → Forms), as in Linear and GitHub. */
export function useGoToHotkeys() {
  const navigate = useNavigate();

  useEffect(() => {
    let armedAt = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || isTypingTarget(e.target)) return;
      const key = e.key.toLowerCase();
      if (performance.now() - armedAt < GO_TO_WINDOW_MS) {
        armedAt = 0;
        const item = NAV_ITEMS.find((i) => i.hotkey === key);
        if (item) {
          e.preventDefault();
          void navigate({ to: item.to });
        }
        return;
      }
      if (key === GO_TO_PREFIX) armedAt = performance.now();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [navigate]);
}

// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Pages that need the width (the editor) fold the app sidebar to icons on
// smaller screens while they're open. Not saved: leaving the page, or reloading
// elsewhere, brings back whatever the person chose.
import { useEffect, useSyncExternalStore } from 'react';

/** Below this window width, a page asking for room folds the sidebar. */
export const FOLD_BELOW_PX = 1280;

let folders = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

/** Whether some open page wants the sidebar folded (read by the app layout). */
export const useSidebarFolded = () => useSyncExternalStore(subscribe, () => folders > 0 && window.innerWidth < FOLD_BELOW_PX);

/** Call in a page that needs the width. */
export function useFoldSidebar() {
  useEffect(() => {
    folders += 1;
    emit();
    const onResize = () => emit();
    window.addEventListener('resize', onResize);
    return () => {
      folders -= 1;
      window.removeEventListener('resize', onResize);
      emit();
    };
  }, []);
}

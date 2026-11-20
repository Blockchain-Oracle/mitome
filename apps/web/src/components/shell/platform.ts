const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** The label for the command key: ⌘ on Apple devices, Ctrl elsewhere. */
export const modKey = isMac ? '⌘' : 'Ctrl';

/** True for ⌘ on Apple devices and Ctrl elsewhere. */
export const isModKey = (e: KeyboardEvent) => (isMac ? e.metaKey : e.ctrlKey);

/** Keystrokes typed into a field are text, not shortcuts. */
export const isTypingTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

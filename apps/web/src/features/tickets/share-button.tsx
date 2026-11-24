// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// "Share": the phone's own share sheet where there is one, else copy the link.
// Only public links are shared (a form, its entries); never a receipt.
import { useState } from 'react';
import { CheckIcon, Share2Icon } from 'lucide-react';
import { cn } from '@mitome/ui/lib/utils';

export function ShareButton({ url, title, text, size = 'md', label = 'Share', className }: { url: string; title: string; text?: string; size?: 'sm' | 'md'; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ url, title, text });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return; // They closed the sheet.
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  const icon = size === 'sm' ? 'size-3.5' : 'size-4';
  return (
    <button
      type="button"
      onClick={() => void share()}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[var(--form-radius,0.5rem)] border border-current/15 font-medium transition-colors hover:bg-current/[0.05]',
        size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
        className,
      )}
    >
      {copied ? <CheckIcon className={icon} /> : <Share2Icon className={icon} />}
      <span aria-live="polite">{copied ? 'Link copied' : label}</span>
    </button>
  );
}

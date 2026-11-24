// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Country flags as small SVG files (country-flag-icons, MIT), each its own
// asset fetched only when shown; the bundle holds just the code-to-URL map.
// Images, not emoji: Windows shows emoji flags as two letters.
import { alpha2Of } from '@mitome/form-schema';
import { cn } from '@mitome/ui/lib/utils';

const FILES = import.meta.glob<string>('../../../../node_modules/country-flag-icons/3x2/*.svg', { query: '?no-inline', import: 'default', eager: true });
const BY_CODE: Record<string, string> = Object.fromEntries(Object.entries(FILES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -4), url]));

/** A country's flag by its three-letter code, at text height; nothing if there's no flag for it. */
export function Flag({ alpha3, className }: { alpha3: string; className?: string }) {
  const code = alpha2Of(alpha3);
  const src = code ? BY_CODE[code] : undefined;
  if (!src) return null;
  return <img src={src} alt="" width={18} height={12} loading="lazy" decoding="async" className={cn('inline-block h-3 w-[18px] shrink-0 rounded-[2px] object-cover ring-1 ring-black/10', className)} />;
}

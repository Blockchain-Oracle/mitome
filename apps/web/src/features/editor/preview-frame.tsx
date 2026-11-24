import { useEffect, useRef } from 'react';
import { checksOf, formHasChecks, needsPassport, type FormDocument } from '@mitome/form-schema';
import { cn } from '@mitome/ui/lib/utils';
import type { FormDetail } from '@/lib/api';
import type { PreviewMessage } from '@/routes/preview';

export type Device = 'desktop' | 'phone';

/**
 * The real respondent page in preview mode, in an iframe so a phone size gets
 * a phone-sized viewport. Edits to `doc` show up live; bump `run` to restart.
 */
/** What the frame needs of a form: enough to name it (a template preview passes a stand-in). */
export type PreviewForm = Pick<FormDetail, 'id' | 'slug' | 'network' | 'contractAddress'>;

export function PreviewFrame({ form, doc, device, run, className }: { form: PreviewForm; doc: FormDocument; device: Device; run: number; className?: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const latest = useRef({ doc, run });
  latest.current = { doc, run };

  const send = () => {
    const { doc: d, run: r } = latest.current;
    const message: PreviewMessage = {
      type: 'mitome:preview',
      run: r,
      form: {
        id: form.id,
        slug: form.slug,
        status: 'live',
        version: 1,
        network: form.network ?? 'local',
        contractAddress: form.contractAddress ?? '',
        rulesHash: '',
        document: d,
        checks: checksOf(d).map((c) => c.kind),
        needsPass: formHasChecks(d),
        needsPassport: needsPassport(d),
        limitReached: false,
      },
    };
    frame.current?.contentWindow?.postMessage(message, location.origin);
  };

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow || e.data?.type !== 'mitome:preview-ready') return;
      ready.current = true;
      send();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (ready.current) send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, run]);

  return (
    <iframe
      ref={frame}
      title="Form preview"
      src="/preview"
      className={cn(
        'bg-background transition-[width,height] duration-300',
        device === 'phone' ? 'h-[min(812px,100%)] w-[375px] rounded-[28px] border-[6px] border-foreground/90 shadow-xl' : 'size-full',
        className,
      )}
    />
  );
}

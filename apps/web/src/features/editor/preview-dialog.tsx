import { useEffect, useRef, useState } from 'react';
import { MonitorIcon, RotateCcwIcon, SmartphoneIcon } from 'lucide-react';
import { checksOf, formHasChecks, needsPassport, type FormDocument } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@mitome/ui/components/dialog';
import { ToggleGroup, ToggleGroupItem } from '@mitome/ui/components/toggle-group';
import { cn } from '@mitome/ui/lib/utils';
import type { FormDetail } from '@/lib/api';
import type { PreviewMessage } from '@/routes/preview';

type Device = 'desktop' | 'phone';

interface Props {
  form: FormDetail;
  doc: FormDocument;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The draft as people will see it, at desktop or phone size. Edits show up live. */
export function PreviewDialog({ form, doc, open, onOpenChange }: Props) {
  const [device, setDevice] = useState<Device>('desktop');
  const [run, setRun] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);

  const send = () => {
    const message: PreviewMessage = {
      type: 'mitome:preview',
      run,
      form: {
        id: form.id,
        slug: form.slug,
        status: 'live',
        version: 1,
        network: form.network ?? 'local',
        contractAddress: form.contractAddress ?? '',
        rulesHash: '',
        document: doc,
        checks: checksOf(doc).map((c) => c.kind),
        needsPass: formHasChecks(doc),
        needsPassport: needsPassport(doc),
        limitReached: false,
      },
    };
    frame.current?.contentWindow?.postMessage(message, location.origin);
  };

  useEffect(() => {
    if (!open) ready.current = false;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow || e.data?.type !== 'mitome:preview-ready') return;
      ready.current = true;
      send();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  });
  // Live edits and restarts reach the open preview.
  useEffect(() => {
    if (ready.current) send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, run]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[calc(100svh-2rem)] max-h-none w-[calc(100vw-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none" showCloseButton>
        <div className="flex h-12 shrink-0 items-center gap-3 border-b px-4 pr-12">
          <DialogTitle className="text-sm font-medium">Preview</DialogTitle>
          <DialogDescription className="sr-only">How the form looks to people answering it. Nothing is sent.</DialogDescription>
          <ToggleGroup type="single" variant="outline" size="sm" value={device} onValueChange={(d) => d && setDevice(d as Device)} className="ml-auto">
            <ToggleGroupItem value="desktop" aria-label="Desktop">
              <MonitorIcon />
            </ToggleGroupItem>
            <ToggleGroupItem value="phone" aria-label="Phone">
              <SmartphoneIcon />
            </ToggleGroupItem>
          </ToggleGroup>
          <Button variant="ghost" size="sm" onClick={() => setRun((n) => n + 1)}>
            <RotateCcwIcon />
            Restart
          </Button>
        </div>
        <div className={cn('flex min-h-0 flex-1 items-center justify-center bg-muted/50', device === 'phone' && 'p-6')}>
          <iframe
            ref={frame}
            title="Form preview"
            src="/preview"
            className={cn(
              'bg-background transition-[width,height] duration-300',
              device === 'phone' ? 'h-[min(812px,100%)] w-[375px] rounded-[28px] border-[6px] border-foreground/90 shadow-xl' : 'size-full',
            )}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

import { useState } from 'react';
import { MonitorIcon, RotateCcwIcon, SmartphoneIcon } from 'lucide-react';
import type { FormDocument } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@mitome/ui/components/dialog';
import { ToggleGroup, ToggleGroupItem } from '@mitome/ui/components/toggle-group';
import { cn } from '@mitome/ui/lib/utils';
import type { FormDetail } from '@/lib/api';
import { PreviewFrame, type Device } from './preview-frame';

interface Props {
  form: FormDetail;
  doc: FormDocument;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** A device switch and a restart button, shared by the preview dialog and the Theme tab. */
export function PreviewToolbar({ device, onDevice, onRestart }: { device: Device; onDevice: (d: Device) => void; onRestart: () => void }) {
  return (
    <>
      <ToggleGroup type="single" variant="outline" size="sm" value={device} onValueChange={(d) => d && onDevice(d as Device)}>
        <ToggleGroupItem value="desktop" aria-label="Desktop">
          <MonitorIcon />
        </ToggleGroupItem>
        <ToggleGroupItem value="phone" aria-label="Phone">
          <SmartphoneIcon />
        </ToggleGroupItem>
      </ToggleGroup>
      <Button variant="ghost" size="sm" onClick={onRestart}>
        <RotateCcwIcon />
        Restart
      </Button>
    </>
  );
}

/** The draft as people will see it, at desktop or phone size. Edits show up live. */
export function PreviewDialog({ form, doc, open, onOpenChange }: Props) {
  const [device, setDevice] = useState<Device>('desktop');
  const [run, setRun] = useState(0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[calc(100svh-2rem)] max-h-none w-[calc(100vw-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none" showCloseButton>
        <div className="flex h-12 shrink-0 items-center gap-3 border-b px-4 pr-12">
          <DialogTitle className="text-sm font-medium">Preview</DialogTitle>
          <DialogDescription className="sr-only">How the form looks to people answering it. Nothing is sent.</DialogDescription>
          <div className="ml-auto flex items-center gap-3">
            <PreviewToolbar device={device} onDevice={setDevice} onRestart={() => setRun((n) => n + 1)} />
          </div>
        </div>
        <div className={cn('flex min-h-0 flex-1 items-center justify-center bg-muted/50', device === 'phone' && 'p-6')}>
          {open && <PreviewFrame form={form} doc={doc} device={device} run={run} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

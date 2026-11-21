import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { AlertTriangleIcon, ArchiveIcon, DownloadIcon, ExternalLinkIcon, ShieldCheckIcon, StarIcon, Trash2Icon } from 'lucide-react';
import { fromHex, openFile } from '@mitome/crypto';
import type { FileAnswer, FormDocument } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@mitome/ui/components/sheet';
import { Spinner } from '@mitome/ui/components/spinner';
import { cn } from '@mitome/ui/lib/utils';
import { API_URL } from '@/lib/api';
import { answerText, questionsOf } from './summarize';
import type { Integrity, Response } from './use-results';

const INTEGRITY: Record<Integrity, { label: string; tone: string }> = {
  verified: { label: 'Verified on Midnight', tone: 'bg-verified' },
  deleted: { label: 'Deleted by its sender', tone: 'bg-subtle-foreground' },
  tampered: { label: 'Signature doesn’t match: altered after it was sent', tone: 'bg-destructive' },
  not_on_chain: { label: 'No receipt on Midnight', tone: 'bg-destructive' },
  mismatch: { label: 'Midnight’s receipt is for a different answer', tone: 'bg-destructive' },
  checking: { label: 'Checking…', tone: 'bg-border-strong' },
};

export function IntegrityDot({ integrity }: { integrity: Integrity }) {
  return <span title={INTEGRITY[integrity].label} aria-label={INTEGRITY[integrity].label} className={cn('inline-block size-2 shrink-0 rounded-full', INTEGRITY[integrity].tone)} />;
}

interface Props {
  doc: FormDocument;
  formId: string;
  contractAddress: string;
  secretKey: Uint8Array;
  response: Response | null;
  onClose: () => void;
  onStar: (r: Response, starred: boolean) => void;
  onArchive: (r: Response, archived: boolean) => void;
}

export function ResponseSheet({ doc, formId, contractAddress, secretKey, response, onClose, onStar, onArchive }: Props) {
  const r = response;
  const p = r?.payload;
  return (
    <Sheet open={!!r} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {r && (
          <>
            <SheetHeader className="border-b">
              <SheetTitle className="flex items-center gap-2">
                <IntegrityDot integrity={r.integrity} />
                {new Date(r.submission.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
              </SheetTitle>
              <SheetDescription>{INTEGRITY[r.integrity].label}</SheetDescription>
              <div className="flex gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => onStar(r, !r.submission.starred)}>
                  <StarIcon className={cn(r.submission.starred && 'fill-warning text-warning')} />
                  {r.submission.starred ? 'Starred' : 'Star'}
                </Button>
                <Button variant="outline" size="sm" onClick={() => onArchive(r, !r.submission.archived)}>
                  <ArchiveIcon />
                  {r.submission.archived ? 'Unarchive' : 'Archive'}
                </Button>
                <Button variant="ghost" size="sm" asChild className="ml-auto">
                  <Link to="/r/$id" params={{ id: r.submission.id }} target="_blank">
                    Receipt
                    <ExternalLinkIcon />
                  </Link>
                </Button>
              </div>
            </SheetHeader>
            <div className="space-y-6 p-4">
              {r.integrity === 'deleted' && (
                <p className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                  <Trash2Icon className="mt-0.5 size-4 shrink-0" />
                  The person who sent this answer deleted it. Midnight still counts it.
                </p>
              )}
              {r.unreadable && (
                <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">
                  <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning" />
                  Your key can’t open this answer. It was sealed before you joined the team, or to keys you don’t hold.
                </p>
              )}
              {p &&
                questionsOf(doc).map((q) => {
                  const v = p.answers[q.id];
                  return (
                    <div key={q.id} className="space-y-1">
                      <p className="text-xs text-muted-foreground">{q.title}</p>
                      {q.type === 'file_upload' && v && typeof v === 'object' && !Array.isArray(v) ? (
                        <FileDownload file={v as FileAnswer} formId={formId} contractAddress={contractAddress} answerKey={r.submission.answerKey} secretKey={secretKey} />
                      ) : (
                        <p className="text-sm whitespace-pre-line">{answerText(q, v, p.other[q.id]) || <span className="text-subtle-foreground">No answer</span>}</p>
                      )}
                    </div>
                  );
                })}
              {p && (Object.keys(p.hidden).length > 0 || Object.keys(p.variables).length > 0 || p.seconds !== undefined) && (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t pt-4 text-sm">
                  {Object.entries(p.hidden).map(([k, v]) => (
                    <div key={`hidden-${k}`} className="contents">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="font-mono text-xs">{v}</dd>
                    </div>
                  ))}
                  {Object.entries(p.variables).map(([k, v]) => (
                    <div key={`variable-${k}`} className="contents">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="tabular-nums">{Number.isInteger(v) ? v : v.toFixed(2)}</dd>
                    </div>
                  ))}
                  {p.seconds !== undefined && (
                    <>
                      <dt className="text-muted-foreground">Time to answer</dt>
                      <dd>{p.seconds < 90 ? `${p.seconds} s` : `${Math.round(p.seconds / 60)} min`}</dd>
                    </>
                  )}
                </dl>
              )}
              <p className="flex items-start gap-2 border-t pt-4 text-xs text-muted-foreground">
                <ShieldCheckIcon className="mt-0.5 size-3.5 shrink-0 text-verified" />
                Opened in your browser with your key. Mitome stores this answer sealed and can’t read it.
              </p>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Downloads a sealed file and opens it here, with the owner's key. */
function FileDownload({ file, formId, contractAddress, answerKey, secretKey }: { file: FileAnswer; formId: string; contractAddress: string; answerKey: string; secretKey: Uint8Array }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const download = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const res = await fetch(`${API_URL}/api/forms/${formId}/files/${file.ref}`, { credentials: 'include' });
      if (!res.ok) throw new Error('Couldn’t fetch the file');
      const opened = openFile(new Uint8Array(await res.arrayBuffer()), { formAddress: fromHex(contractAddress), answerPublicKey: fromHex(answerKey), secretKey });
      const url = URL.createObjectURL(new Blob([opened.bytes as Uint8Array<ArrayBuffer>], { type: opened.type || 'application/octet-stream' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: opened.name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t open the file');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-1">
      <Button variant="outline" size="sm" onClick={() => void download()} disabled={busy}>
        {busy ? <Spinner /> : <DownloadIcon />}
        {file.name}
        <span className="text-muted-foreground">{(file.size / 1024).toFixed(0)} KB</span>
      </Button>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

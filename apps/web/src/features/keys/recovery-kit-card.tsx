// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { useState } from 'react';
import { CheckIcon, CopyIcon, DownloadIcon, LockKeyholeIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Spinner } from '@mitome/ui/components/spinner';
import { downloadRecoveryKit } from './recovery-kit';

/**
 * The recovery key, shown once, with download and copy. It opens the vault
 * that holds this person's answer keys on any other device.
 */
export function RecoveryKitCard({ recoveryKey, account, onSaved }: { recoveryKey: string | null; account: string; onSaved: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!recoveryKey) return;
    await navigator.clipboard.writeText(recoveryKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="rounded-2xl bg-muted/60 p-5">
      <div className="mb-3 flex items-center gap-2 text-sm font-medium">
        <LockKeyholeIcon className="size-4" /> Your recovery key
      </div>
      {recoveryKey ? (
        <p className="grid grid-cols-4 gap-x-3 gap-y-2 font-mono text-[13px] tracking-wide select-all sm:text-sm" aria-label="Recovery key">
          {recoveryKey.split('-').map((group, i) => (
            <span key={i}>{group}</span>
          ))}
        </p>
      ) : (
        <div className="flex h-[124px] items-center justify-center gap-2 text-sm text-muted-foreground">
          <Spinner /> Making your key…
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => {
            if (!recoveryKey) return;
            downloadRecoveryKit(recoveryKey, account);
            onSaved();
          }}
          disabled={!recoveryKey}
        >
          <DownloadIcon /> Download recovery kit
        </Button>
        <Button variant="ghost" onClick={() => void copy()} disabled={!recoveryKey}>
          {copied ? <CheckIcon /> : <CopyIcon />} {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}

/** The "I've saved it" tick that gates continuing past a recovery key. */
export function SavedCheckbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <input type="checkbox" className="mt-0.5 size-4 accent-foreground" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>I’ve saved my recovery kit somewhere safe, like a password manager.</span>
    </label>
  );
}

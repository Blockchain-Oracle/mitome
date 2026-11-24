// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The recovery kit: the recovery key with what it's for and how to use it, as a
// text file the person keeps (a password manager, a printed page).

export function downloadRecoveryKit(recoveryKey: string, account: string) {
  const when = new Date().toLocaleDateString(undefined, { dateStyle: 'long' });
  const text = [
    'MITOME RECOVERY KIT',
    '',
    `Account: ${account}`,
    `Made: ${when}`,
    '',
    'Recovery key',
    recoveryKey,
    '',
    'What it is for',
    'Answers to your forms are locked so only your team can open them. Your key lives in your browser.',
    'On a new device, or after clearing your browser, sign in and enter this recovery key to open your answers again.',
    '',
    'Keep it safe',
    'Store it in a password manager or print it. Anyone with it and your sign-in can read your answers.',
    'Mitome never sees it and cannot reset it for you.',
    '',
  ].join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'mitome-recovery-kit.txt' });
  a.click();
  URL.revokeObjectURL(url);
}

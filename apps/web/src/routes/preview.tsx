import { useEffect, useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { FormPage } from '@/features/respond/form-page';
import type { PublicForm } from '@/features/respond/types';

/** What the editor sends this page (same origin only). */
export interface PreviewMessage {
  type: 'mitome:preview';
  form: PublicForm;
  /** Bumped to start the form again from the top. */
  run: number;
}

// The editor's preview: the real respondent page in preview mode, inside an
// iframe so phone sizes get a phone-sized viewport. Nothing is sent: no
// engine, no checker, no answers.
export const Route = createFileRoute('/preview')({
  staticData: { title: 'Preview', standalone: true },
  component: Preview,
});

function Preview() {
  const [msg, setMsg] = useState<PreviewMessage | null>(null);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || (e.data as PreviewMessage)?.type !== 'mitome:preview') return;
      setMsg(e.data as PreviewMessage);
    };
    // Only the editor opens this page (in a frame); on its own it has nothing to show.
    if (window.parent === window) {
      window.location.replace('/');
      return;
    }
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: 'mitome:preview-ready' }, location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  if (!msg) return <div className="min-h-svh bg-background" />;
  return <FormPage key={`${msg.run}`} form={msg.form} mode="preview" />;
}

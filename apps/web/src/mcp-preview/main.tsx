// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The form preview an AI agent shows inside the chat (MCP Apps). It is the real
// respondent page in preview mode, built into one HTML file. The form arrives
// with the tool result (create_form / preview_form); while the preview is on
// screen it asks Mitome for a newer draft every 2 s (poll_form_draft), so it
// follows the agent's edits. Nothing is ever answered or sent.
import { Component, StrictMode, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { useApp } from '@modelcontextprotocol/ext-apps/react';
import type { App } from '@modelcontextprotocol/ext-apps';
import { ExternalLinkIcon, MonitorIcon, RotateCcwIcon, SmartphoneIcon } from 'lucide-react';
import type { FormDocument } from '@mitome/form-schema';
import { FormPage } from '@/features/respond/form-page';
import type { PublicForm } from '@/features/respond/types';
import '@mitome/ui/globals.css';

const POLL_MS = 2_000;

type Shown = { formId: string; revision: number; document: FormDocument; editorUrl?: string; appOrigin?: string };

/** Mitome's own covers are paths on the app; the chat's sandbox needs the full address. */
const absolute = (doc: FormDocument, origin?: string): FormDocument =>
  origin && doc.theme.coverImageUrl?.startsWith('/') ? { ...doc, theme: { ...doc.theme, coverImageUrl: `${origin}${doc.theme.coverImageUrl}` } } : doc;

/** The form page in preview mode wants a public form; a draft has no contract yet. */
const asPublic = (s: Shown): PublicForm => ({
  id: s.formId,
  slug: 'preview',
  status: 'live',
  version: s.revision,
  network: 'preview',
  contractAddress: '',
  rulesHash: '',
  document: absolute(s.document, s.appOrigin),
  checks: [],
  needsPass: false,
  needsPassport: false,
  limitReached: false,
});

function Preview() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [device, setDevice] = useState<'phone' | 'desktop'>('phone');
  const [run, setRun] = useState(0);
  const { app, error } = useApp({
    appInfo: { name: 'Mitome form preview', version: '1.0.0' },
    capabilities: {},
    onAppCreated: (a) => {
      a.ontoolresult = (result) => {
        const s = result.structuredContent as Partial<Shown> | undefined;
        if (s?.formId && s.document && typeof s.revision === 'number') setShown({ formId: s.formId, revision: s.revision, document: s.document, editorUrl: s.editorUrl, appOrigin: s.appOrigin });
      };
    },
  });
  useFollowEdits(app, shown, setShown);

  if (error) return <p className="p-6 text-sm text-muted-foreground">The preview couldn’t connect: {error.message}</p>;
  if (!shown) return <p className="p-6 text-sm text-muted-foreground">Waiting for the form…</p>;
  return (
    <div className="flex h-[640px] flex-col bg-muted/40">
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b bg-background px-3 text-xs">
        <span className="truncate font-medium">{shown.document.title}</span>
        <span className="flex items-center gap-1">
          {(['phone', 'desktop'] as const).map((d) => (
            <button key={d} type="button" aria-pressed={device === d} onClick={() => setDevice(d)} className={`rounded-md p-1.5 text-muted-foreground hover:text-foreground ${device === d ? 'bg-muted text-foreground' : ''}`} aria-label={d === 'phone' ? 'Phone size' : 'Desktop size'}>
              {d === 'phone' ? <SmartphoneIcon className="size-3.5" /> : <MonitorIcon className="size-3.5" />}
            </button>
          ))}
          <button type="button" onClick={() => setRun((n) => n + 1)} className="rounded-md p-1.5 text-muted-foreground hover:text-foreground" aria-label="Start again">
            <RotateCcwIcon className="size-3.5" />
          </button>
          {shown.editorUrl && (
            <button type="button" onClick={() => void app?.openLink({ url: shown.editorUrl! })} className="flex items-center gap-1 rounded-md px-2 py-1 text-muted-foreground hover:text-foreground">
              Open in Mitome <ExternalLinkIcon className="size-3" />
            </button>
          )}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-3">
        <div className={device === 'phone' ? 'relative h-full w-[375px] max-w-full overflow-hidden rounded-[28px] border-4 border-foreground/80 bg-background' : 'relative size-full overflow-hidden rounded-lg border bg-background'}>
          <FormPage key={`${shown.formId}:${run}`} form={asPublic(shown)} mode="preview" />
        </div>
      </div>
    </div>
  );
}

/** While on screen, redraw when the agent saves a newer draft. */
function useFollowEdits(app: App | null, shown: Shown | null, setShown: (s: Shown) => void) {
  const latest = useRef(shown);
  latest.current = shown;
  const formId = shown?.formId;
  useEffect(() => {
    if (!app || !formId) return;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === 'visible' && latest.current) {
        try {
          const r = await app.callServerTool({ name: 'poll_form_draft', arguments: { formId, afterRevision: latest.current.revision } });
          const s = r.structuredContent as { unchanged?: boolean; revision?: number; document?: FormDocument } | undefined;
          if (s && !s.unchanged && s.document && typeof s.revision === 'number') setShown({ ...latest.current, revision: s.revision, document: s.document });
        } catch {
          // The host may be busy or the connection gone; try again next time.
        }
      }
      if (!stopped) setTimeout(() => void tick(), POLL_MS);
    };
    const first = setTimeout(() => void tick(), POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(first);
    };
  }, [app, formId, setShown]);
}

/** A preview that fails says why, instead of showing an empty frame in the chat. */
class ShowErrors extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error ? <p className="p-6 text-sm text-muted-foreground">The preview hit a problem: {this.state.error.message}</p> : this.props.children;
  }
}

// FormPage links to a form's entries page; a memory router gives those links somewhere harmless to point.
const router = createRouter({
  routeTree: createRootRoute({
    component: () => (
      <ShowErrors>
        <Preview />
      </ShowErrors>
    ),
  }),
  history: createMemoryHistory({ initialEntries: ['/'] }),
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);

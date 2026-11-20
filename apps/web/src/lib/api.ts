// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The owner app's API client: one fetch wrapper (cookies, JSON, the API's
// { error } shape) and the response types the app reads. Hand-written rather
// than inferred from the server, so the browser build never pulls server code.
import type { CheckKind, FormDocument } from '@mitome/form-schema';

export const API_URL = (import.meta.env['VITE_API_URL'] as string | undefined) ?? 'http://localhost:8787';
export const CHECKER_URL = (import.meta.env['VITE_CHECKER_URL'] as string | undefined) ?? 'http://127.0.0.1:8788';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      credentials: 'include',
      headers: init.body === undefined ? undefined : { 'content-type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
    });
  } catch {
    throw new ApiError(0, "Can't reach Mitome. Check your connection and try again.");
  }
  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) throw new ApiError(res.status, String(json['error'] ?? 'Something went wrong'), json);
  return json as T;
}

// --- Shapes the API returns --------------------------------------------------

export type Role = 'owner' | 'admin' | 'member';
export interface Workspace {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  role: string;
}
export interface Me {
  user: { id: string; name: string; email: string; image: string | null };
  workspace: Workspace | null;
  workspaces: Workspace[];
  setup: { vault: boolean; workspaceKey: boolean; myShare: boolean };
}

export type FormStatus = 'draft' | 'publishing' | 'live' | 'paused' | 'closed';
export interface FormSummary {
  id: string;
  slug: string;
  title: string;
  status: FormStatus;
  responses: number;
  checks: CheckKind[];
  contractAddress: string | null;
  network: string | null;
  publishedAt: string | null;
  updatedAt: string;
  archivedAt: string | null;
}
export interface FormDetail extends FormSummary {
  draft: FormDocument;
  revision: number;
  publishedVersion: number | null;
  rulesHash: string | null;
}

export interface WorkspaceKeys {
  signingPublicKey: { x: string; y: string } | null;
  myShare: string | null;
  members: { userId: string; name: string; email: string; role: string; boxPublicKey: string | null; hasShare: boolean }[];
}

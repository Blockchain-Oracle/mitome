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

type RequestInit_ = { method?: string; body?: unknown; signal?: AbortSignal };

/** The owner app's calls: they carry the signed-in session. */
export const api = <T>(path: string, init: RequestInit_ = {}) => request<T>(path, init, 'include');

/**
 * Calls from people answering forms (`/api/public/*`): never with cookies, so an
 * answer, a receipt or a deletion can't be tied to a Mitome account.
 */
export const publicApi = <T>(path: string, init: RequestInit_ = {}) => request<T>(path, init, 'omit');

async function request<T>(path: string, init: RequestInit_, credentials: RequestCredentials): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      credentials,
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
  /** `isGuest`: a "Try it now" workspace with no email or passkey yet. */
  user: { id: string; name: string; email: string; image: string | null; isGuest: boolean };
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
  /** How spots are handed out, as people see it (published version first). */
  entry: { kind: 'draw'; winners: number; closesAt: string | null; drawn: boolean } | { kind: 'first-come'; limit: number } | null;
  /** Signed updates posted to everyone who entered. */
  announcements: number;
  /** The published version gives each spot a ticket. */
  tickets: boolean;
  /** Tickets used at the door (in the forms list). */
  checkedIn?: number;
  /** In the trash since then (null: not deleted). */
  deletedAt?: string | null;
  /** Unix seconds; a live form before or after these is Scheduled or Ended. */
  opensAt?: number | null;
  closesAt?: number | null;
}
export interface FormDetail extends FormSummary {
  draft: FormDocument;
  revision: number;
  publishedVersion: number | null;
  rulesHash: string | null;
  /** The version people see now (null before the first publish). */
  published?: FormDocument | null;
}

export interface WorkspaceKeys {
  signingPublicKey: { x: string; y: string } | null;
  myShare: string | null;
  members: { userId: string; name: string; email: string; role: string; boxPublicKey: string | null; hasShare: boolean }[];
}

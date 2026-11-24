// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Only for `npm run auth:schema`: the plugin set without a database, so the
// Better Auth CLI can write src/db/auth-schema.ts.
import { betterAuth } from 'better-auth';
import { authPlugins } from './auth-plugins.js';

// The OAuth provider needs a base URL to start; any will do for writing the schema.
export const auth = betterAuth({ baseURL: 'http://localhost:8787', plugins: authPlugins, telemetry: { enabled: false } });

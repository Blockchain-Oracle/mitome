// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Only for `npm run auth:schema`: the plugin set without a database, so the
// Better Auth CLI can write src/db/auth-schema.ts.
import { betterAuth } from 'better-auth';
import { authPlugins } from './auth-plugins.js';

export const auth = betterAuth({ plugins: authPlugins, telemetry: { enabled: false } });

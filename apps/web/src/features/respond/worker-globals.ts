// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Node globals Midnight's libraries read, set before they load (the page gets
// these from vite-plugin-node-polyfills; a worker starts without them).
import { Buffer } from 'buffer';
import process from 'process';

const g = globalThis as { Buffer?: unknown; process?: unknown; global?: unknown };
g.Buffer ??= Buffer;
g.process ??= process;
g.global ??= globalThis;

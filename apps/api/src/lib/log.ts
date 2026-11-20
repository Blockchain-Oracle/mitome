// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import pino from 'pino';
import { isProduction } from '../env.js';

export const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  ...(isProduction ? {} : { transport: { target: 'pino-pretty', options: { ignore: 'pid,hostname' } } }),
});

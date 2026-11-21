// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// What a person's browser seals: their answers plus what the owner needs to
// read them. Only the form's team can open it; Mitome stores it sealed.
import { z } from 'zod';

export const ANSWER_PAYLOAD_VERSION = 1;

const fileAnswer = z.object({ name: z.string(), size: z.number(), type: z.string(), ref: z.string() });
const answerValue = z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), fileAnswer]);

export const AnswerPayloadSchema = z.object({
  version: z.literal(ANSWER_PAYLOAD_VERSION),
  /** By question id. Values as described in logic.ts. */
  answers: z.record(z.string(), answerValue),
  /** Values from the link's query string, by hidden field name. */
  hidden: z.record(z.string(), z.string()).default({}),
  /** Calculated variables at the end, by variable name. */
  variables: z.record(z.string(), z.number()).default({}),
  /** Which ending the person reached. */
  ending: z.string().optional(),
  /** "Other" texts, by question id. */
  other: z.record(z.string(), z.string()).default({}),
  /** Whole seconds from the first screen to Submit. */
  seconds: z.number().int().nonnegative().optional(),
  /** The published version of the form the person answered. */
  formVersion: z.number().int().positive().optional(),
});
export type AnswerPayload = z.infer<typeof AnswerPayloadSchema>;

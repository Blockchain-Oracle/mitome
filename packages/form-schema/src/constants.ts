// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Limits shared by the editor, the API and the respondent page.

export const LIMITS = {
  titleLength: 120,
  questionTitleLength: 500,
  descriptionLength: 2_000,
  blocks: 200,
  choices: 100,
  choiceLabelLength: 200,
  shortTextLength: 500,
  longTextLength: 10_000,
  logicRules: 200,
  conditionsPerRule: 20,
  variables: 20,
  hiddenFields: 20,
  endings: 10,
  /** The form contract accepts at most 8 answer keys. */
  answerKeys: 8,
  /** One file per upload question, encrypted in the browser. */
  fileBytes: 25 * 1024 * 1024,
  listEntries: 100_000,
  countries: 250,
  minAge: 13,
  maxAge: 99,
  ratingSteps: { min: 3, max: 10 },
} as const;

export const FORM_DOCUMENT_VERSION = 1;

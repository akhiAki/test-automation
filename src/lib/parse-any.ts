import { isQaResults, parseQaResults } from './qa-results.ts';
import { parseResults } from './results.ts';
import type { ParsedRun } from './results.ts';

/** Reads the results of any supported runner: the normalized format (pytest) or Playwright JSON. */
export function parseAnyResults(json: unknown): ParsedRun {
  return isQaResults(json) ? parseQaResults(json) : parseResults(json);
}

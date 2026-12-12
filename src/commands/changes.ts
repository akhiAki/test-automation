import { parseArgs } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { git, isGitRepo } from '../lib/git.ts';
import { classify, isDependencyFile, isTestFile, mapImpact } from '../lib/classify.ts';
import type { Category, ChangedFile, ImpactItem, TestGaps } from '../lib/classify.ts';
import { defaultStateDir, newState, readState, writeState } from '../lib/state.ts';

export const CHANGES_HELP = `qa changes - summarize what changed in a project since the last reviewed commit

Usage: qa changes --project <path-to-repository> [options]

Options:
  --project <path>     The git repository (the clone in projects/<name>/repo)   [required]
  --from <commit>      Start of the range (default: the reviewed commit recorded by qa sync)
  --to <commit>        End of the range (default: HEAD)
  --state <dir>        State folder (default: same as qa sync)
  --out <dir>          Where to write the report (default: <state>/changes/<from>-<to>)
  --patch              Also write changes.patch (size-limited)
  --max-patch-kb <n>   Size limit of the patch file in KB (default: 256)
  --mark               Record the end of the range as reviewed
  --json               Print the report as JSON only
  -h, --help           Show this help

Writes changes.md and changes.json. The report classifies files (source, test, style, docs,
dependency, migration, config), lists commits, and suggests where tests are missing, using naming
conventions only (no import analysis yet). Exit codes: 0 ok, 2 usage error, 3 git problem.
`;

export interface CommitInfo {
  hash: string;
  author: string;
  subject: string;
}

export interface ChangesReport {
  repo: string;
  branch: string | null;
  from: string;
  to: string;
  commits: CommitInfo[];
  files: ChangedFile[];
  counts: Record<Category, number>;
  totals: { files: number; added: number; deleted: number };
  dependencyFiles: string[];
  impact: ImpactItem[];
  gaps: TestGaps;
}

export interface ChangesOptions {
  repo: string;
  from?: string;
  to: string;
  stateDir: string;
  outDir?: string;
  mark: boolean;
  patch: boolean;
  maxPatchBytes: number;
}

export type ChangesOutcome =
  | { ok: true; report: ChangesReport; outDir: string; files: string[] }
  | { ok: false; error: string };

export function parseNameStatus(text: string): Array<{ status: string; path: string }> {
  const rows: Array<{ status: string; path: string }> = [];
  for (const line of text.split('\n')) {
    const tab = line.indexOf('\t');
    if (line.trim() === '' || tab === -1) continue;
    rows.push({ status: line.slice(0, 1), path: line.slice(tab + 1) });
  }
  return rows;
}

export function parseNumstat(text: string): Map<string, { added: number; deleted: number }> {
  const map = new Map<string, { added: number; deleted: number }>();
  for (const line of text.split('\n')) {
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    // Binary files report "-" for both numbers.
    map.set(parts.slice(2).join('\t'), { added: Number(parts[0]) || 0, deleted: Number(parts[1]) || 0 });
  }
  return map;
}

const CATEGORY_ORDER: Category[] = ['source', 'test', 'style', 'docs', 'dependency', 'migration', 'config', 'other'];

export function analyzeChanges(o: ChangesOptions): ChangesOutcome {
  if (!isGitRepo(o.repo)) return { ok: false, error: `${o.repo} is not a git repository.` };

  const state = readState(o.stateDir);
  const fromRev = o.from ?? state?.reviewed ?? null;
  if (fromRev === null) {
    return { ok: false, error: 'No baseline commit. Run qa sync first (it records one) or pass --from <commit>.' };
  }
  const from = git(o.repo, ['rev-parse', '--verify', `${fromRev}^{commit}`]);
  if (!from.ok) return { ok: false, error: `Cannot resolve the start of the range (${fromRev}): ${from.err}` };
  const to = git(o.repo, ['rev-parse', '--verify', `${o.to}^{commit}`]);
  if (!to.ok) return { ok: false, error: `Cannot resolve the end of the range (${o.to}): ${to.err}` };

  const quiet = ['-c', 'core.quotepath=off'];
  const nameStatus = git(o.repo, [...quiet, 'diff', '--name-status', '--no-renames', from.out, to.out]);
  if (!nameStatus.ok) return { ok: false, error: `git diff failed: ${nameStatus.err}` };
  const numstat = parseNumstat(git(o.repo, [...quiet, 'diff', '--numstat', '--no-renames', from.out, to.out]).stdout);

  const files: ChangedFile[] = parseNameStatus(nameStatus.stdout).map((row) => {
    const stat = numstat.get(row.path);
    return {
      path: row.path,
      status: row.status,
      category: classify(row.path),
      added: stat?.added ?? 0,
      deleted: stat?.deleted ?? 0,
    };
  });

  const commits: CommitInfo[] = git(o.repo, ['log', '--format=%h%x09%an%x09%s', '-n', '200', `${from.out}..${to.out}`])
    .stdout.split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const [hash = '', author = '', ...subject] = line.split('\t');
      return { hash, author, subject: subject.join(' ') };
    });

  const allTests = git(o.repo, [...quiet, 'ls-tree', '-r', '--name-only', to.out])
    .stdout.split('\n')
    .filter((p) => p !== '' && isTestFile(p));
  const { impact, gaps } = mapImpact(files, allTests);

  const counts = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, 0])) as Record<Category, number>;
  for (const f of files) counts[f.category] += 1;

  const report: ChangesReport = {
    repo: o.repo,
    branch: git(o.repo, ['rev-parse', '--abbrev-ref', 'HEAD']).out || null,
    from: from.out,
    to: to.out,
    commits,
    files,
    counts,
    totals: {
      files: files.length,
      added: files.reduce((sum, f) => sum + f.added, 0),
      deleted: files.reduce((sum, f) => sum + f.deleted, 0),
    },
    dependencyFiles: files.filter((f) => isDependencyFile(f.path)).map((f) => f.path),
    impact,
    gaps,
  };

  const outDir = resolve(o.outDir ?? join(o.stateDir, 'changes', `${from.out.slice(0, 7)}-${to.out.slice(0, 7)}`));
  mkdirSync(outDir, { recursive: true });
  const written: string[] = [];
  const write = (name: string, text: string): void => {
    writeFileSync(join(outDir, name), text, 'utf8');
    written.push(join(outDir, name));
  };
  write('changes.json', `${JSON.stringify(report, null, 2)}\n`);
  write('changes.md', renderChangesMarkdown(report));
  if (o.patch) {
    const patch = git(o.repo, [...quiet, 'diff', '--no-renames', from.out, to.out]).stdout;
    write('changes.patch', patch.length > o.maxPatchBytes ? `${patch.slice(0, o.maxPatchBytes)}\n... (truncated)\n` : patch);
  }

  if (o.mark) {
    const now = new Date().toISOString();
    const base = state ?? newState(report.branch ?? 'unknown', to.out, now);
    writeState(o.stateDir, { ...base, reviewed: to.out });
  }
  return { ok: true, report, outDir, files: written };
}

export function renderChangesMarkdown(r: ChangesReport): string {
  const code = (text: string): string => '`' + text + '`';
  const out: string[] = [];
  out.push('# Change summary', '');
  out.push(`- Range: ${code(`${r.from.slice(0, 7)}..${r.to.slice(0, 7)}`)}${r.branch ? ` (checked out: ${r.branch})` : ''}`);
  out.push(`- Commits: ${r.commits.length} | files: ${r.totals.files} | +${r.totals.added} / -${r.totals.deleted}`, '');

  out.push('| Category | Files |', '|---|---|');
  for (const c of CATEGORY_ORDER) if (r.counts[c] > 0) out.push(`| ${c} | ${r.counts[c]} |`);
  out.push('');

  if (r.dependencyFiles.length > 0) {
    out.push('## Dependencies changed', '', 'Reinstall dependencies before running tests:');
    for (const p of r.dependencyFiles) out.push(`- ${code(p)}`);
    out.push('');
  }

  out.push('## Where tests may be missing', '');
  const section = (title: string, paths: string[]): void => {
    if (paths.length === 0) return;
    out.push(`**${title}**`, '');
    for (const p of paths) out.push(`- ${code(p)}`);
    out.push('');
  };
  section('New source files without a related test', r.gaps.newWithoutTests);
  section('Changed source files whose related tests were not updated', r.gaps.changedTestsNotUpdated);
  section('Changed source files with no related test found', r.gaps.changedNoTests);
  section('Removed source files (their tests may be obsolete)', r.gaps.removedSources);
  const anyGap = r.gaps.newWithoutTests.length + r.gaps.changedTestsNotUpdated.length + r.gaps.changedNoTests.length + r.gaps.removedSources.length;
  if (anyGap === 0) out.push('No gaps found by naming convention.', '');

  out.push('## Files', '', '| Status | Category | +/- | Path |', '|---|---|---|---|');
  for (const f of r.files.slice(0, 200)) out.push(`| ${f.status} | ${f.category} | +${f.added}/-${f.deleted} | ${code(f.path)} |`);
  if (r.files.length > 200) out.push('', `(${r.files.length - 200} more files not listed; see changes.json)`);
  out.push('');

  out.push('## Commits', '');
  if (r.commits.length === 0) out.push('None.');
  for (const c of r.commits.slice(0, 50)) out.push(`- ${code(c.hash)} ${c.subject} (${c.author})`);
  out.push('');
  return out.join('\n');
}

export async function changesCli(args: string[]): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      allowPositionals: false,
      options: {
        project: { type: 'string' },
        from: { type: 'string' },
        to: { type: 'string' },
        state: { type: 'string' },
        out: { type: 'string' },
        patch: { type: 'boolean' },
        'max-patch-kb': { type: 'string' },
        mark: { type: 'boolean' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    console.error(`qa changes: ${(error as Error).message}\n`);
    console.error(CHANGES_HELP);
    return 2;
  }
  if (values.help === true) {
    console.log(CHANGES_HELP);
    return 0;
  }
  if (values.project === undefined) {
    console.error('qa changes: --project is required.\n');
    console.error(CHANGES_HELP);
    return 2;
  }
  const maxKb = Number(values['max-patch-kb'] ?? '256');
  if (!Number.isFinite(maxKb) || maxKb <= 0) {
    console.error('qa changes: --max-patch-kb must be a positive number.');
    return 2;
  }

  const repo = resolve(values.project);
  const outcome = analyzeChanges({
    repo,
    from: values.from,
    to: values.to ?? 'HEAD',
    stateDir: resolve(values.state ?? defaultStateDir(repo)),
    outDir: values.out,
    mark: values.mark === true,
    patch: values.patch === true,
    maxPatchBytes: Math.round(maxKb * 1024),
  });
  if (!outcome.ok) {
    console.error(`qa changes: ${outcome.error}`);
    return 3;
  }

  const { report } = outcome;
  if (values.json === true) {
    console.log(JSON.stringify({ ...report, outDir: outcome.outDir, written: outcome.files }, null, 2));
    return 0;
  }
  console.log(`Range ${report.from.slice(0, 7)}..${report.to.slice(0, 7)}: ${report.commits.length} commit(s), ${report.totals.files} file(s), +${report.totals.added}/-${report.totals.deleted}`);
  const gaps = report.gaps;
  console.log(`Possible test gaps: ${gaps.newWithoutTests.length} new without tests, ${gaps.changedTestsNotUpdated.length} changed with tests not updated, ${gaps.changedNoTests.length} changed with no related test`);
  if (report.dependencyFiles.length > 0) console.log(`Dependencies changed: ${report.dependencyFiles.join(', ')}`);
  for (const f of outcome.files) console.log(`Wrote ${f}`);
  if (values.mark === true) console.log(`Marked ${report.to.slice(0, 7)} as reviewed.`);
  return 0;
}

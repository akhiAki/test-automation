export type Category = 'test' | 'source' | 'style' | 'docs' | 'dependency' | 'migration' | 'config' | 'other';

export interface ChangedFile {
  path: string;
  status: string;
  category: Category;
  added: number;
  deleted: number;
}

export interface ImpactItem {
  source: string;
  status: string;
  relatedTests: string[];
  relatedTestChanged: boolean;
}

export interface TestGaps {
  /** New source files that no test seems to cover. */
  newWithoutTests: string[];
  /** Changed source files whose related tests were not touched. */
  changedTestsNotUpdated: string[];
  /** Changed source files for which no related test was found. */
  changedNoTests: string[];
  /** Deleted source files (their tests may be obsolete). */
  removedSources: string[];
}

const SOURCE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.py']);
const STYLE_EXT = new Set(['.css', '.scss', '.sass', '.less']);
const DOC_EXT = new Set(['.md', '.rst', '.txt']);
const CONFIG_EXT = new Set(['.json', '.yaml', '.yml', '.toml', '.ini', '.cfg']);
const DEPENDENCY_NAMES = new Set([
  'package.json',
  'yarn.lock',
  'package-lock.json',
  'pnpm-lock.yaml',
  'pyproject.toml',
  'poetry.lock',
  'pipfile',
  'pipfile.lock',
]);
const TEST_DIRS = new Set(['tests', 'test', '__tests__', 'e2e']);
const GENERIC_STEMS = new Set([
  'index',
  'main',
  'app',
  'utils',
  'helpers',
  'types',
  'models',
  'views',
  'urls',
  'serializers',
  'settings',
  'admin',
  'apps',
  'forms',
  'tasks',
  'signals',
]);

function baseName(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? path : path.slice(i + 1);
}

function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i <= 0 ? '' : name.slice(i).toLowerCase();
}

function normalizeStem(text: string): string {
  return text.toLowerCase().replaceAll('-', '').replaceAll('_', '');
}

export function isDependencyFile(path: string): boolean {
  const name = baseName(path).toLowerCase();
  return DEPENDENCY_NAMES.has(name) || (name.startsWith('requirements') && name.endsWith('.txt'));
}

export function isTestFile(path: string): boolean {
  const parts = path.toLowerCase().split('/');
  const name = parts[parts.length - 1] ?? '';
  if (parts.slice(0, -1).some((part) => TEST_DIRS.has(part))) return true;
  return (
    name.includes('.spec.') ||
    name.includes('.test.') ||
    name.startsWith('test_') ||
    name.endsWith('_test.py') ||
    name === 'conftest.py'
  );
}

export function classify(path: string): Category {
  const lower = path.toLowerCase();
  const name = baseName(lower);
  const ext = extOf(name);
  if (`/${lower}`.includes('/migrations/') && ext === '.py') return 'migration';
  if (isDependencyFile(path)) return 'dependency';
  if (isTestFile(path)) return 'test';
  if (DOC_EXT.has(ext)) return 'docs';
  if (STYLE_EXT.has(ext)) return 'style';
  if (SOURCE_EXT.has(ext)) return 'source';
  if (CONFIG_EXT.has(ext) || name.startsWith('.')) return 'config';
  return 'other';
}

/** Name of a file without folder, extension and test markers, lower-case, without - and _. */
export function stemOf(path: string): string {
  let name = baseName(path);
  const ext = extOf(name);
  if (ext) name = name.slice(0, -ext.length);
  let lower = name.toLowerCase();
  for (const marker of ['.spec', '.test']) {
    if (lower.endsWith(marker)) lower = lower.slice(0, -marker.length);
  }
  if (lower.startsWith('test_')) lower = lower.slice(5);
  if (lower.endsWith('_test')) lower = lower.slice(0, -5);
  return normalizeStem(lower);
}

function parentFolder(path: string): string {
  const parts = path.split('/');
  return parts.length >= 2 ? (parts[parts.length - 2] ?? '') : '';
}

/**
 * Tests that probably cover a source file, by naming convention only (no import analysis yet).
 * A generic file name such as index.tsx or views.py is matched through its folder name.
 */
export function relatedTests(sourcePath: string, tests: string[]): string[] {
  const stem = stemOf(sourcePath);
  const folderRaw = parentFolder(sourcePath).toLowerCase();
  const folder = normalizeStem(folderRaw);
  const generic = stem === '' || GENERIC_STEMS.has(stem);

  const matches = tests.filter((test) => {
    const testStem = stemOf(test);
    if (!generic) return stem.length >= 3 && testStem.includes(stem);
    if (stem === 'index' || stem === '') return folder.length >= 3 && testStem.includes(folder);
    const inFolder = `/${test.toLowerCase()}`.includes(`/${folderRaw}/`);
    return folderRaw !== '' && inFolder && testStem.includes(stem);
  });
  return [...new Set(matches)].sort();
}

export function mapImpact(files: ChangedFile[], allTests: string[]): { impact: ImpactItem[]; gaps: TestGaps } {
  const changedTests = new Set(files.filter((f) => f.category === 'test' && f.status !== 'D').map((f) => f.path));
  const impact: ImpactItem[] = [];
  const gaps: TestGaps = { newWithoutTests: [], changedTestsNotUpdated: [], changedNoTests: [], removedSources: [] };

  for (const file of files) {
    if (file.category !== 'source') continue;
    if (file.status === 'D') {
      gaps.removedSources.push(file.path);
      continue;
    }
    const related = relatedTests(file.path, allTests);
    const touched = related.some((t) => changedTests.has(t));
    impact.push({ source: file.path, status: file.status, relatedTests: related, relatedTestChanged: touched });
    if (touched) continue;
    if (related.length > 0) gaps.changedTestsNotUpdated.push(file.path);
    else if (file.status === 'A') gaps.newWithoutTests.push(file.path);
    else gaps.changedNoTests.push(file.path);
  }
  return { impact, gaps };
}

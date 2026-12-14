import { basename, isAbsolute, join, resolve } from 'node:path';

/** A project is given by name (looked up in the projects folder) or by path. */
export function resolveProjectDir(value: string, projectsDir: string): string {
  const looksLikePath = basename(value) !== value || isAbsolute(value);
  return looksLikePath ? resolve(value) : join(projectsDir, value);
}

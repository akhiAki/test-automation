import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export interface SizeInfo {
  bytes: number;
  files: number;
}

/** Total size of a folder. Symbolic links and junctions are not followed. Unreadable entries are skipped. */
export function dirSize(root: string): SizeInfo {
  const total: SizeInfo = { bytes: 0, files: 0 };
  const stack: string[] = [root];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    let stat;
    try {
      stat = lstatSync(current);
    } catch {
      continue;
    }
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) {
      let names: string[];
      try {
        names = readdirSync(current);
      } catch {
        continue;
      }
      for (const name of names) stack.push(join(current, name));
    } else {
      total.bytes += stat.size;
      total.files += 1;
    }
  }
  return total;
}

export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${value} B` : `${value.toFixed(1)} ${units[unit]}`;
}

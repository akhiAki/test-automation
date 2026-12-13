import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream } from 'node:fs';

/** Quote one argument for the platform shell (cmd.exe on Windows, sh elsewhere). */
export function quote(arg: string): string {
  if (/^[A-Za-z0-9_\-./:=,@\\]+$/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '\\"')}"`;
}

export interface RunOptions {
  command: string;
  cwd: string;
  env?: Record<string, string>;
  logFile: string;
  timeoutMs: number;
}

export interface RunResult {
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
}

function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F']);
  } else {
    try {
      process.kill(-pid, 'SIGTERM'); // the whole process group (the child runs detached on POSIX)
    } catch {
      // process already gone
    }
  }
}

/**
 * Run a shell command, echo its output to the console, copy it to a log file,
 * and stop it (with everything it started) if it exceeds the timeout.
 */
export function runCommand(options: RunOptions): Promise<RunResult> {
  return new Promise((resolvePromise) => {
    const started = Date.now();
    const log = createWriteStream(options.logFile);
    const child = spawn(options.command, {
      cwd: options.cwd,
      shell: true,
      env: { ...process.env, ...options.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    });

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, options.timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      process.stdout.write(chunk);
      log.write(chunk);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      process.stderr.write(chunk);
      log.write(chunk);
    });

    const finish = (exitCode: number | null): void => {
      clearTimeout(timer);
      log.end();
      resolvePromise({ exitCode, timedOut, durationMs: Date.now() - started });
    };
    child.on('error', () => finish(null));
    child.on('close', (code) => finish(code));
  });
}

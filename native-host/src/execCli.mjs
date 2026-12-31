import { execFile } from 'node:child_process';
import { accessSync, constants as fsConstants, statSync } from 'node:fs';
import { basename, isAbsolute } from 'node:path';

export const DEFAULT_CLI_TIMEOUT_MS = 6000;
const MAX_BUFFER_BYTES = 256 * 1024;

/**
 * Checks that `candidate` is an absolute path to an existing regular executable file
 * whose basename matches one of the allowlisted CLI binary names.
 */
export function isValidExecutableCandidate(
  candidate,
  allowedBasenames,
  platform = process.platform,
) {
  if (typeof candidate !== 'string' || candidate.length === 0) return false;
  const checkAbsolute =
    platform === 'win32'
      ? /^[A-Za-z]:[\\/]|^\\\\/.test(candidate) || isAbsolute(candidate)
      : isAbsolute(candidate);
  if (!checkAbsolute) return false;

  const base = basename(candidate).toLowerCase();
  const allowed = allowedBasenames.map((b) => b.toLowerCase());
  if (!allowed.includes(base)) return false;

  try {
    const st = statSync(candidate);
    if (!st.isFile()) return false;
    const mode = platform === 'win32' ? fsConstants.F_OK : fsConstants.X_OK;
    accessSync(candidate, mode);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the first existing absolute executable path from fixed safe locations
 * (or an explicit validated override used by tests / custom installations).
 */
export function resolveCliBinary(
  candidates,
  allowedBasenames,
  overridePath,
  platform = process.platform,
) {
  const all = [];
  if (typeof overridePath === 'string' && overridePath.trim().length > 0) {
    all.push(overridePath.trim());
  }
  all.push(...candidates);

  for (const candidate of all) {
    if (isValidExecutableCandidate(candidate, allowedBasenames, platform)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Safely executes a CLI binary via `execFile` (never `shell: true`) with an explicit timeout.
 * Always resolves to a structured result rather than throwing raw ChildProcess errors.
 */
export function runCli(binaryPath, args, timeoutMs = DEFAULT_CLI_TIMEOUT_MS) {
  return new Promise((resolve) => {
    if (!isAbsolute(binaryPath) && !/^[A-Za-z]:[\\/]/.test(binaryPath)) {
      resolve({
        exitCode: -1,
        stdout: '',
        stderr: 'CLI path must be absolute',
        timedOut: false,
        notFound: true,
      });
      return;
    }

    execFile(
      binaryPath,
      args,
      {
        timeout: timeoutMs,
        maxBuffer: MAX_BUFFER_BYTES,
        windowsHide: true,
        encoding: 'utf8',
      },
      (err, stdout, stderr) => {
        if (!err) {
          resolve({
            exitCode: 0,
            stdout: stdout ?? '',
            stderr: stderr ?? '',
            timedOut: false,
            notFound: false,
          });
          return;
        }

        const code = err.code;
        const timedOut = Boolean(err.killed) && err.signal === 'SIGTERM';
        const notFound = code === 'ENOENT';
        const exitCode = typeof code === 'number' ? code : 1;

        resolve({
          exitCode,
          stdout: stdout ?? '',
          stderr: stderr ?? err.message ?? '',
          timedOut,
          notFound,
        });
      },
    );
  });
}

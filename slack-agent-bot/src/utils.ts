import * as fs from "fs";
import * as path from "path";

/**
 * Remove the @mention from a Slack message text.
 * Slack encodes mentions as <@USERID> or <@USERID|username>.
 */
export function extractTask(text: string): string {
  // Remove <@USERID> and <@USERID|name> patterns
  return text
    .replace(/<@[A-Z0-9]+(?:\|[^>]+)?>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Truncate a string to maxLength, appending a suffix if truncated.
 */
export function truncate(text: string, maxLength: number, suffix = "..."): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - suffix.length) + suffix;
}

/**
 * Format a duration in milliseconds to a human-readable string.
 */
export function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

/**
 * Find files in a directory that were modified within the last N minutes.
 * Returns up to `maxFiles` results.
 */
export function findRecentFiles(
  dir: string,
  maxAgeMinutes: number,
  maxFiles: number
): string[] {
  if (!fs.existsSync(dir)) return [];

  const cutoff = Date.now() - maxAgeMinutes * 60 * 1000;
  const results: Array<{ file: string; mtime: number }> = [];

  function walk(current: string) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        try {
          const stat = fs.statSync(full);
          if (stat.mtimeMs >= cutoff) {
            results.push({ file: full, mtime: stat.mtimeMs });
          }
        } catch {
          // skip unreadable files
        }
      }
    }
  }

  walk(dir);
  return results
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, maxFiles)
    .map((r) => r.file);
}

/**
 * Read a file and return its contents, or null on error.
 */
export function safeReadFile(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, "utf-8");
  } catch {
    return null;
  }
}

/**
 * Get the file extension MIME type for Slack uploads.
 */
export function getFiletype(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase().slice(1);
  const map: Record<string, string> = {
    ts: "typescript",
    tsx: "typescript",
    js: "javascript",
    jsx: "javascript",
    py: "python",
    sh: "shell",
    bash: "shell",
    md: "markdown",
    json: "json",
    yaml: "yaml",
    yml: "yaml",
    html: "html",
    css: "css",
    sql: "sql",
    txt: "text",
    csv: "csv",
  };
  return map[ext] ?? "text";
}

/**
 * Simple logger with timestamp and level prefix.
 */
export const logger = {
  info: (msg: string, ...args: unknown[]) =>
    console.log(`[${new Date().toISOString()}] INFO  ${msg}`, ...args),
  warn: (msg: string, ...args: unknown[]) =>
    console.warn(`[${new Date().toISOString()}] WARN  ${msg}`, ...args),
  error: (msg: string, ...args: unknown[]) =>
    console.error(`[${new Date().toISOString()}] ERROR ${msg}`, ...args),
};

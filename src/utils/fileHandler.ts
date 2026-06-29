import * as fs from "fs";
import * as path from "path";

// The project root is configured via RPGMAKER_PROJECT_PATH. Fall back to the
// path the scaffolding shipped with so the server still runs without the env
// var set.
const DEFAULT_PROJECT_PATH = "C:/Users/Jowhi/Documents/Western_Animation_Test";

export function getProjectPath(): string {
  return process.env.RPGMAKER_PROJECT_PATH || DEFAULT_PROJECT_PATH;
}

/**
 * Reads and parses a JSON file relative to RPGMAKER_PROJECT_PATH.
 * Not cached — data files may be edited between calls.
 */
export function readJson(relativePath: string): unknown {
  const filePath = path.join(getProjectPath(), relativePath);
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw);
}

/** zeroPad(3, 3) -> "003". Used for map file names (Map001.json, ...). */
export function zeroPad(n: number, width: number): string {
  return String(n).padStart(width, "0");
}

/**
 * Checks whether an asset file exists. `relativePath` is relative to the
 * project root (e.g. "img/faces/Actor1.png").
 */
export function fileExists(relativePath: string): boolean {
  try {
    return fs.existsSync(path.join(getProjectPath(), relativePath));
  } catch {
    return false;
  }
}

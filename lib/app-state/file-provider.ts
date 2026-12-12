import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { AppStateProvider, AppStateSnapshot } from "./types";

function resolveDataFilePath(): string {
  return path.join(process.cwd(), "data", "app-state.json");
}

function isValidSnapshot(value: unknown): value is AppStateSnapshot {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<AppStateSnapshot>;
  return (
    candidate.version === 1 &&
    Array.isArray(candidate.surveys) &&
    Array.isArray(candidate.collaborators) &&
    typeof candidate.updatedAt === "string"
  );
}

export function createFileAppStateProvider(
  filePath = resolveDataFilePath(),
): AppStateProvider {
  return {
    name: "file",
    load() {
      if (!existsSync(/*turbopackIgnore: true*/ filePath)) {
        return null;
      }
      try {
        const raw = readFileSync(/*turbopackIgnore: true*/ filePath, "utf8");
        const parsed: unknown = JSON.parse(raw);
        if (!isValidSnapshot(parsed)) {
          throw new Error("App state file is unreadable.");
        }
        return structuredClone(parsed);
      } catch (error) {
        if (error instanceof Error && error.message === "App state file is unreadable.") {
          throw error;
        }
        throw new Error("App state file is unreadable.");
      }
    },
    save(snapshot) {
      const dir = path.dirname(filePath);
      mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
      const tempPath = `${filePath}.${process.pid}.tmp`;
      writeFileSync(
        /*turbopackIgnore: true*/ tempPath,
        JSON.stringify(snapshot, null, 2),
        "utf8",
      );
      renameSync(/*turbopackIgnore: true*/ tempPath, filePath);
    },
  };
}

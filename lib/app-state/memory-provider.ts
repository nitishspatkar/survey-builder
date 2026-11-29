import type { AppStateProvider, AppStateSnapshot } from "./types";

export function createMemoryAppStateProvider(): AppStateProvider {
  let snapshot: AppStateSnapshot | null = null;
  return {
    name: "memory",
    load() {
      return snapshot ? structuredClone(snapshot) : null;
    },
    save(next) {
      snapshot = structuredClone(next);
    },
  };
}

import { createFileResponseStorage } from "./file";
import { createGoogleSheetsResponseStorage } from "./google-sheets";
import { createMemoryResponseStorage } from "./memory";
import type { ResponseStorageProvider } from "./types";

export type ResponseStorageProviderName = "memory" | "google_sheets" | "file";

export function getConfiguredStorageProviderName(): ResponseStorageProviderName {
  const configured = (process.env.RESPONSE_STORAGE_PROVIDER ?? "memory")
    .trim()
    .toLowerCase();
  if (configured === "google_sheets") {
    return "google_sheets";
  }
  if (configured === "file") {
    return "file";
  }
  return "memory";
}

export function createResponseStorageProvider(
  providerName: ResponseStorageProviderName = getConfiguredStorageProviderName(),
): ResponseStorageProvider {
  if (providerName === "google_sheets") {
    return createGoogleSheetsResponseStorage();
  }
  if (providerName === "file") {
    return createFileResponseStorage();
  }
  return createMemoryResponseStorage();
}

let cachedProvider: ResponseStorageProvider | null = null;

export function getResponseStorageProvider(): ResponseStorageProvider {
  if (!cachedProvider) {
    cachedProvider = createResponseStorageProvider();
  }
  return cachedProvider;
}

/** Test helper to reset provider cache between cases. */
export function resetResponseStorageProviderCache(): void {
  cachedProvider = null;
}

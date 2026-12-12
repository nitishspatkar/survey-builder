export function safeNextPath(value: string | null | undefined): string | null {
  const next = value?.trim() ?? "";
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return null;
  }
  if (next.startsWith("/s/") || next.startsWith("/researcher")) {
    return next;
  }
  return null;
}

/** Resolve on/off labels for a two-option toggle single-choice question. */
export function resolveToggleOptions(
  options: string[],
): { on: string; off: string } | null {
  const cleaned = options.map((option) => option.trim()).filter(Boolean);
  if (cleaned.length !== 2) {
    return null;
  }
  const [first, second] = cleaned as [string, string];
  const yesLike = (value: string) => /^(yes|y|true|on)\b/i.test(value);
  const noLike = (value: string) => /^(no|n|false|off)\b/i.test(value);

  if (yesLike(first) && noLike(second)) {
    return { on: first, off: second };
  }
  if (noLike(first) && yesLike(second)) {
    return { on: second, off: first };
  }
  // Fallback: first option = off, second = on (common No / Yes ordering).
  return { off: first, on: second };
}

export function looksLikeBinaryYesNo(options: string[]): boolean {
  const resolved = resolveToggleOptions(options);
  if (!resolved) return false;
  return (
    /^(yes|y)\b/i.test(resolved.on) && /^(no|n)\b/i.test(resolved.off)
  );
}

export function isToggleSingleChoice(question: {
  type: string;
  display?: string;
  options?: string[];
  allowOther?: boolean;
}): boolean {
  if (question.type !== "single_choice") return false;
  if (question.display !== "toggle") return false;
  if (question.allowOther) return false;
  return resolveToggleOptions(question.options ?? []) != null;
}

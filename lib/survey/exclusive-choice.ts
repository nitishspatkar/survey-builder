/**
 * Detect exclusive multi-select options such as "None of the above".
 * Selecting one of these clears other choices; selecting anything else clears them.
 */
export function looksLikeExclusiveNoneOption(option: string): boolean {
  const normalized = option.trim().toLowerCase();
  return (
    /^none of the above\b/.test(normalized) ||
    /^none of these\b/.test(normalized) ||
    /^none of the following\b/.test(normalized) ||
    /^neither\b/.test(normalized) ||
    /^not interested\b/.test(normalized) ||
    /^no thanks\b/.test(normalized)
  );
}

export function findExclusiveNoneOptions(options: string[]): string[] {
  return options.filter((option) => looksLikeExclusiveNoneOption(option));
}

/**
 * Apply a checkbox toggle with exclusive-none semantics.
 */
export function toggleMultipleChoiceOption(
  current: string[],
  option: string,
  checked: boolean,
  allOptions: string[],
): string[] {
  if (!checked) {
    return current.filter((item) => item !== option);
  }

  if (looksLikeExclusiveNoneOption(option)) {
    return [option];
  }

  const withoutExclusive = current.filter(
    (item) => !looksLikeExclusiveNoneOption(item),
  );
  if (withoutExclusive.includes(option)) {
    return withoutExclusive;
  }
  // Keep only known options (ignore stale values).
  const allowed = new Set(allOptions);
  return [...withoutExclusive.filter((item) => allowed.has(item)), option];
}

/** Drop invalid exclusive+interest mixes from a stored answer. */
export function sanitizeMultipleChoiceSelection(
  selected: string[],
  allOptions: string[],
): string[] {
  const exclusiveSelected = selected.filter((item) =>
    looksLikeExclusiveNoneOption(item),
  );
  const interestSelected = selected.filter(
    (item) => !looksLikeExclusiveNoneOption(item),
  );
  if (exclusiveSelected.length > 0 && interestSelected.length > 0) {
    // Prefer the non-exclusive interests if both somehow appear.
    return interestSelected.filter((item) => allOptions.includes(item));
  }
  if (exclusiveSelected.length > 1) {
    return [exclusiveSelected[0]!];
  }
  return selected.filter((item) => allOptions.includes(item));
}

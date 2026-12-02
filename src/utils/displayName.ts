const TAMIL_SCRIPT_RE = /[\u0B80-\u0BFF]/;

/**
 * Normalizes ALL-CAPS or all-lowercase Latin names to Title Case for display only.
 * Leaves mixed-case names and Tamil text untouched.
 */
export function displayName(name?: string | null): string {
  if (!name) return '';
  if (TAMIL_SCRIPT_RE.test(name)) return name;

  const hasLower = /[a-z]/.test(name);
  const hasUpper = /[A-Z]/.test(name);
  if ((hasLower && hasUpper) || (!hasLower && !hasUpper)) {
    return name;
  }

  return name.replace(/[A-Za-z]+/g, (word) => word[0].toUpperCase() + word.slice(1).toLowerCase());
}

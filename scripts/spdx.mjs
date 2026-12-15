// The license gate for what ships (§14.6): GPL, LGPL and AGPL are not allowed in the apps.

/**
 * True if an SPDX license expression can be used without copyleft obligations: at least one
 * OR-alternative names no GPL-family license. Parenthesised groups count as one alternative.
 * @param {string | null | undefined} expr
 */
export function permissive(expr) {
  if (!expr || !expr.trim()) return false;
  const alts = [];
  let depth = 0;
  let cur = '';
  for (const tok of expr.split(/(\(|\)|\s+OR\s+|\/)/i)) {
    if (tok === '(') depth++;
    if (tok === ')') depth--;
    if (depth === 0 && /^(\s+OR\s+|\/)$/i.test(tok)) {
      alts.push(cur);
      cur = '';
    } else cur += tok;
  }
  alts.push(cur);
  return alts.some((alt) => alt.trim() && !/\b(A|L)?GPL/i.test(alt));
}

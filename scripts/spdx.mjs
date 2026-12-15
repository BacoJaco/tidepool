// The license gate for what ships (§14.6): only licenses on this list are allowed in the apps.
// Anything else (GPL family, unknown, "SEE LICENSE IN …", UNLICENSED) fails the check and has to
// be looked at by hand. MPL-2.0 is allowed because we ship those crates unmodified and the
// notices name where their source is.

const ALLOWED = new Set([
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BSL-1.0',
  'CC0-1.0',
  'ISC',
  'MIT',
  'MIT-0',
  'MPL-2.0',
  'OFL-1.1',
  'Unicode-3.0',
  'Unicode-DFS-2016',
  'Unlicense',
  'Zlib',
]);

/** Licenses that keep weak-copyleft duties (say where the source is). */
export const WEAK_COPYLEFT = new Set(['MPL-2.0']);

/**
 * True if an SPDX license expression can be met using only allowed licenses: some
 * OR-alternative whose AND-parts are all on the list. "/" counts as OR (older crate metadata).
 * @param {string | null | undefined} expr
 */
export function permissive(expr) {
  if (!expr || !expr.trim()) return false;
  const toks = expr.replace(/\//g, ' OR ').replace(/[()]/g, ' $& ').trim().split(/\s+/);
  let i = 0;
  const peek = () => toks[i]?.toUpperCase();
  /** @returns {boolean} */
  const orExpr = () => {
    let ok = andExpr();
    while (peek() === 'OR') {
      i++;
      ok = andExpr() || ok;
    }
    return ok;
  };
  const andExpr = () => {
    let ok = atom();
    while (peek() === 'AND') {
      i++;
      ok = atom() && ok;
    }
    return ok;
  };
  const atom = () => {
    const t = toks[i++];
    if (t === undefined) throw new Error('unexpected end');
    if (t === '(') {
      const ok = orExpr();
      if (toks[i++] !== ')') throw new Error('missing )');
      return ok;
    }
    if (/^(AND|OR|WITH|\))$/i.test(t)) throw new Error(`unexpected ${t}`);
    // An exception only adds permissions (e.g. LLVM-exception), so it doesn't change the answer.
    if (peek() === 'WITH') i += 2;
    return ALLOWED.has(t.replace(/\+$/, ''));
  };
  try {
    const ok = orExpr();
    return i === toks.length && ok;
  } catch {
    return false;
  }
}

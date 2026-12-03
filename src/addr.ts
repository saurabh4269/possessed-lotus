/** Column and cell addresses. Columns are 0-based, rows are 0-based internally. */

export const MAX_COL = 79;
export const MAX_ROW = 399;

export function indexToCol(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function colToIndex(col: string): number {
  let n = 0;
  for (const ch of col.toUpperCase()) {
    n = n * 26 + (ch.charCodeAt(0) - 64);
  }
  return n - 1;
}

export function addr(c: number, r: number): string {
  return indexToCol(c) + String(r + 1);
}

export function keyOf(c: number, r: number): string {
  return c + "," + r;
}

const ADDR_RE = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,4})$/;

export interface Ref {
  c: number;
  r: number;
  absC: boolean;
  absR: boolean;
}

export function parseRef(text: string): Ref | null {
  const m = ADDR_RE.exec(text.trim());
  if (!m) return null;
  const c = colToIndex(m[2]);
  const r = Number(m[4]) - 1;
  if (c < 0 || c > 255 || r < 0 || r > 9999) return null;
  return { c, r, absC: m[1] === "$", absR: m[3] === "$" };
}

export function formatRef(ref: Ref): string {
  return (ref.absC ? "$" : "") + indexToCol(ref.c) + (ref.absR ? "$" : "") + String(ref.r + 1);
}

export function clampPos(c: number, r: number): { c: number; r: number } {
  return {
    c: Math.max(0, Math.min(MAX_COL, c)),
    r: Math.max(0, Math.min(MAX_ROW, r)),
  };
}

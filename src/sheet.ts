import { addr, keyOf, MAX_COL, MAX_ROW } from "./addr.ts";
import { formatNumber, type Format } from "./format.ts";
import { evalAst, interpret, serialize, shiftAst, type Ast, type Value } from "./formula.ts";

export type Owner = "user" | "auditor";
export type Kind = "empty" | "label" | "number" | "formula";

export interface Stored {
  raw: string;
  kind: Kind;
  literal?: number | string;
  ast?: Ast;
  format: Format;
  owner: Owner;
}

export interface Computed {
  value: number | string | null;
  error: "ERR" | "DIV0" | "CIRC" | null;
  kind: Kind;
  raw: string;
  format: Format;
  owner: Owner;
}

export interface CellView {
  text: string;
  align: "left" | "right";
  kind: Kind;
  error: boolean;
  raw: string;
  owner: Owner;
}

interface UndoCell {
  c: number;
  r: number;
  prev?: Stored;
}

const DEFAULT_WIDTH = 12;

export class Sheet {
  cells = new Map<string, Stored>();
  widths = new Map<number, number>();
  name = "BUDGET.WK1";
  computed = new Map<string, Computed>();
  private memo = new Map<string, Value>();
  private undo: UndoCell[][] = [];
  private redo: UndoCell[][] = [];
  private batch: UndoCell[] | null = null;

  width(c: number): number {
    return this.widths.get(c) ?? DEFAULT_WIDTH;
  }

  setWidth(c: number, w: number): void {
    this.widths.set(c, Math.max(1, Math.min(72, Math.round(w))));
  }

  has(c: number, r: number): boolean {
    const cell = this.cells.get(keyOf(c, r));
    return !!cell && cell.kind !== "empty" && cell.raw !== "";
  }

  stored(c: number, r: number): Stored | undefined {
    return this.cells.get(keyOf(c, r));
  }

  beginUndo(): void {
    if (!this.batch) this.batch = [];
  }

  endUndo(): void {
    if (this.batch && this.batch.length) {
      this.undo.push(this.batch);
      if (this.undo.length > 80) this.undo.shift();
      this.redo = [];
    }
    this.batch = null;
  }

  private remember(c: number, r: number): void {
    const prev = this.cells.get(keyOf(c, r));
    const entry: UndoCell = { c, r, prev: prev ? { ...prev } : undefined };
    if (this.batch) this.batch.push(entry);
    else {
      this.undo.push([entry]);
      if (this.undo.length > 80) this.undo.shift();
      this.redo = [];
    }
  }

  undoOnce(): boolean {
    const batch = this.undo.pop();
    if (!batch) return false;
    const inverse: UndoCell[] = [];
    for (let i = batch.length - 1; i >= 0; i--) {
      const step = batch[i];
      const key = keyOf(step.c, step.r);
      inverse.push({ c: step.c, r: step.r, prev: this.cells.get(key) ? { ...this.cells.get(key)! } : undefined });
      if (step.prev) this.cells.set(key, { ...step.prev });
      else this.cells.delete(key);
    }
    this.redo.push(inverse);
    return true;
  }

  redoOnce(): boolean {
    const batch = this.redo.pop();
    if (!batch) return false;
    const inverse: UndoCell[] = [];
    for (let i = batch.length - 1; i >= 0; i--) {
      const step = batch[i];
      const key = keyOf(step.c, step.r);
      inverse.push({ c: step.c, r: step.r, prev: this.cells.get(key) ? { ...this.cells.get(key)! } : undefined });
      if (step.prev) this.cells.set(key, { ...step.prev });
      else this.cells.delete(key);
    }
    this.undo.push(inverse);
    return true;
  }

  setRaw(c: number, r: number, raw: string, owner: Owner = "user", record = owner === "user"): void {
    if (c < 0 || r < 0 || c > 255 || r > 9999) return;
    if (record) this.remember(c, r);
    const key = keyOf(c, r);
    const prev = this.cells.get(key);
    const trimmed = raw.replace(/^\uFEFF/, "");
    const interpreted = interpret(trimmed);
    if (interpreted.kind === "empty") {
      this.cells.delete(key);
      return;
    }
    let format: Format = "auto";
    if (interpreted.format) format = interpreted.format;
    else if (prev && prev.kind !== "label" && interpreted.kind !== "label") format = prev.format;
    const displayRaw =
      interpreted.kind === "label" && trimmed.startsWith("'")
        ? trimmed
        : trimmed.trim();
    this.cells.set(key, {
      raw: displayRaw,
      kind: interpreted.kind,
      literal: interpreted.literal,
      ast: interpreted.ast,
      format,
      owner,
    });
  }

  setFormat(c: number, r: number, format: Format): void {
    const key = keyOf(c, r);
    const cell = this.cells.get(key);
    if (!cell) return;
    this.remember(c, r);
    cell.format = format;
  }

  erase(c: number, r: number, owner: Owner = "user"): void {
    if (!this.cells.has(keyOf(c, r))) return;
    if (owner === "user") this.remember(c, r);
    this.cells.delete(keyOf(c, r));
  }

  clearAll(): void {
    this.beginUndo();
    for (const [k, cell] of this.cells) {
      if (cell.owner !== "user") continue;
      const [c, r] = k.split(",").map(Number);
      this.remember(c, r);
      this.cells.delete(k);
    }
    this.endUndo();
    this.widths.clear();
  }

  clearAuditor(): void {
    for (const [k, cell] of this.cells) {
      if (cell.owner === "auditor") this.cells.delete(k);
    }
  }

  userBounds(): { c0: number; r0: number; c1: number; r1: number } | null {
    let c0 = Infinity;
    let r0 = Infinity;
    let c1 = -1;
    let r1 = -1;
    for (const [k, cell] of this.cells) {
      if (cell.owner !== "user" || cell.kind === "empty") continue;
      const [c, r] = k.split(",").map(Number);
      c0 = Math.min(c0, c);
      r0 = Math.min(r0, r);
      c1 = Math.max(c1, c);
      r1 = Math.max(r1, r);
    }
    if (c1 < 0) return null;
    return { c0, r0, c1, r1 };
  }

  contentBounds(): { c0: number; r0: number; c1: number; r1: number } | null {
    let c0 = Infinity;
    let r0 = Infinity;
    let c1 = -1;
    let r1 = -1;
    for (const [k, cell] of this.cells) {
      if (cell.kind === "empty") continue;
      const [c, r] = k.split(",").map(Number);
      c0 = Math.min(c0, c);
      r0 = Math.min(r0, r);
      c1 = Math.max(c1, c);
      r1 = Math.max(r1, r);
    }
    if (c1 < 0) return null;
    return { c0, r0, c1, r1 };
  }

  formulaCount(): number {
    let n = 0;
    for (const cell of this.cells.values()) if (cell.kind === "formula" && cell.owner === "user") n++;
    return n;
  }

  evaluate(): void {
    this.memo.clear();
    this.computed.clear();
    for (const [k, cell] of this.cells) {
      const [c, r] = k.split(",").map(Number);
      const v = this.cellValue(c, r, new Set());
      this.computed.set(k, {
        value: v.ok ? v.v : null,
        error: v.ok ? null : v.err,
        kind: cell.kind,
        raw: cell.raw,
        format: cell.format,
        owner: cell.owner,
      });
    }
  }

  valueAt(c: number, r: number): Computed {
    return (
      this.computed.get(keyOf(c, r)) ?? {
        value: null,
        error: null,
        kind: "empty",
        raw: "",
        format: "auto",
        owner: "user",
      }
    );
  }

  /** Value a formula sees. Empty cells are blank, and arithmetic coerces blank to 0. */
  private cellValue(c: number, r: number, stack: Set<string>): Value {
    if (c < 0 || r < 0 || c > 255 || r > 9999) return { ok: false, err: "ERR" };
    const key = keyOf(c, r);
    if (stack.has(key)) return { ok: false, err: "CIRC" };
    const hit = this.memo.get(key);
    if (hit) return hit;
    const cell = this.cells.get(key);
    if (!cell || cell.kind === "empty") return { ok: true, v: "" };
    if (cell.kind === "number") return { ok: true, v: cell.literal as number };
    if (cell.kind === "label") return { ok: true, v: String(cell.literal ?? "") };
    if (!cell.ast) return { ok: false, err: "ERR" };
    stack.add(key);
    const v = evalAst(cell.ast, (c2, r2, st) => this.cellValue(c2, r2, st), stack);
    stack.delete(key);
    this.memo.set(key, v);
    return v;
  }

  view(c: number, r: number): CellView {
    const cell = this.cells.get(keyOf(c, r));
    const comp = this.valueAt(c, r);
    if (!cell || cell.kind === "empty") {
      return { text: "", align: "left", kind: "empty", error: false, raw: "", owner: "user" };
    }
    if (comp.error) {
      return {
        text: comp.error === "CIRC" ? "CIRC" : "ERR",
        align: "right",
        kind: cell.kind,
        error: true,
        raw: cell.raw,
        owner: cell.owner,
      };
    }
    if (cell.kind === "label") {
      return { text: String(cell.literal ?? ""), align: "left", kind: "label", error: false, raw: cell.raw, owner: cell.owner };
    }
    const n = typeof comp.value === "number" ? comp.value : null;
    const text = n == null ? String(comp.value ?? "") : formatNumber(n, cell.format);
    return { text, align: "right", kind: cell.kind, error: false, raw: cell.raw, owner: cell.owner };
  }

  panelValue(c: number, r: number): string {
    const view = this.view(c, r);
    return view.text;
  }

  loadTable(rows: string[][], replace: boolean): void {
    this.beginUndo();
    if (replace) {
      for (const [k, cell] of [...this.cells]) {
        if (cell.owner !== "user") continue;
        const [c, r] = k.split(",").map(Number);
        this.erase(c, r);
      }
      this.widths.clear();
    }
    for (let r = 0; r < rows.length && r <= MAX_ROW; r++) {
      const line = rows[r] ?? [];
      for (let c = 0; c < line.length && c <= MAX_COL; c++) {
        const raw = line[c] ?? "";
        if (raw.trim() === "") {
          if (!replace) this.erase(c, r);
          continue;
        }
        this.setRaw(c, r, raw);
      }
    }
    this.endUndo();
  }

  pasteAt(rows: string[][], c0: number, r0: number): void {
    this.beginUndo();
    for (let r = 0; r < rows.length; r++) {
      const line = rows[r] ?? [];
      for (let c = 0; c < line.length; c++) {
        const raw = line[c] ?? "";
        const nc = c0 + c;
        const nr = r0 + r;
        if (nc > MAX_COL || nr > MAX_ROW) continue;
        if (raw.trim() === "") this.erase(nc, nr);
        else this.setRaw(nc, nr, raw);
      }
    }
    this.endUndo();
  }

  copy(c0: number, r0: number, c1: number, r1: number, destC: number, destR: number, nest = false): void {
    const left = Math.min(c0, c1);
    const right = Math.max(c0, c1);
    const top = Math.min(r0, r1);
    const bottom = Math.max(r0, r1);
    const dc = destC - left;
    const dr = destR - top;
    const jobs: { c: number; r: number; raw: string | null }[] = [];
    for (let r = top; r <= bottom; r++) {
      for (let c = left; c <= right; c++) {
        const cell = this.cells.get(keyOf(c, r));
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc > MAX_COL || nr > MAX_ROW) continue;
        if (!cell || cell.owner === "auditor") {
          jobs.push({ c: nc, r: nr, raw: null });
          continue;
        }
        if (cell.kind === "formula" && cell.ast) {
          jobs.push({ c: nc, r: nr, raw: serialize(shiftAst(cell.ast, dc, dr)) });
        } else {
          jobs.push({ c: nc, r: nr, raw: cell.raw });
        }
      }
    }
    if (!nest) this.beginUndo();
    for (const job of jobs) {
      if (job.raw == null) this.erase(job.c, job.r);
      else this.setRaw(job.c, job.r, job.raw, "user");
    }
    if (!nest) this.endUndo();
  }

  move(c0: number, r0: number, c1: number, r1: number, destC: number, destR: number): void {
    const left = Math.min(c0, c1);
    const right = Math.max(c0, c1);
    const top = Math.min(r0, r1);
    const bottom = Math.max(r0, r1);
    const dc = destC - left;
    const dr = destR - top;
    this.beginUndo();
    this.copy(c0, r0, c1, r1, destC, destR, true);
    for (let r = top; r <= bottom; r++) {
      for (let c = left; c <= right; c++) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc === c && nr === r) continue;
        const insideDest =
          nc >= destC && nc <= destC + (right - left) && nr >= destR && nr <= destR + (bottom - top);
        if (insideDest && nc >= left && nc <= right && nr >= top && nr <= bottom) continue;
        this.erase(c, r);
      }
    }
    this.endUndo();
  }

  autofit(maxCol = 12): void {
    const bounds = this.userBounds();
    if (!bounds) return;
    const limit = Math.min(bounds.c1, maxCol);
    for (let c = bounds.c0; c <= limit; c++) {
      let w = 11;
      for (let r = bounds.r0; r <= bounds.r1; r++) {
        const view = this.view(c, r);
        const n = Math.max(view.text.length, this.cells.get(keyOf(c, r))?.kind === "label" ? view.text.length : 0);
        w = Math.max(w, Math.min(22, n + 1));
      }
      this.setWidth(c, w);
    }
  }

  toJSON(): Persist {
    const cells: PersistCell[] = [];
    for (const [k, cell] of this.cells) {
      if (cell.owner !== "user" || cell.kind === "empty") continue;
      const [c, r] = k.split(",").map(Number);
      cells.push({ a: addr(c, r), raw: cell.raw, format: cell.format });
    }
    return {
      name: this.name,
      cells,
      widths: [...this.widths.entries()].filter(([c]) => c < 26),
    };
  }

  loadJSON(data: Persist): void {
    this.cells.clear();
    this.widths.clear();
    this.name = data.name || "BUDGET.WK1";
    for (const cell of data.cells) {
      const ref = parseAddrLoose(cell.a);
      if (!ref) continue;
      this.setRaw(ref.c, ref.r, cell.raw, "user", false);
      if (cell.format && cell.format !== "auto") {
        const stored = this.stored(ref.c, ref.r);
        if (stored) stored.format = cell.format;
      }
    }
    for (const [c, w] of data.widths) this.setWidth(c, w);
  }
}

export interface PersistCell {
  a: string;
  raw: string;
  format: Format;
}

export interface Persist {
  name: string;
  cells: PersistCell[];
  widths: [number, number][];
}

function parseAddrLoose(a: string): { c: number; r: number } | null {
  const m = /^([A-Za-z]{1,3})(\d{1,4})$/.exec(a.trim());
  if (!m) return null;
  let n = 0;
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return { c: n - 1, r: Number(m[2]) - 1 };
}

export function selectionAddrs(c0: number, r0: number, c1: number, r1: number): { c: number; r: number }[] {
  const out: { c: number; r: number }[] = [];
  for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r++) {
    for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++) out.push({ c, r });
  }
  return out;
}

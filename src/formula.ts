import { formatRef, parseRef, type Ref } from "./addr.ts";
import { formatNumber, type Format } from "./format.ts";

export type Value =
  | { ok: true; v: number | string }
  | { ok: false; err: "ERR" | "DIV0" | "CIRC" };

export type Ast =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "ref"; ref: Ref }
  | { t: "range"; a: Ref; b: Ref }
  | { t: "bin"; op: string; l: Ast; r: Ast }
  | { t: "un"; op: "+" | "-"; x: Ast }
  | { t: "call"; name: string; args: Ast[] };

const FNS = new Set([
  "SUM",
  "AVG",
  "AVERAGE",
  "MIN",
  "MAX",
  "COUNT",
  "COUNTA",
  "ROUND",
  "ABS",
  "INT",
  "IF",
  "AND",
  "OR",
  "NOT",
  "MOD",
]);

export function num(v: number | string | null | undefined): Value {
  if (v == null || v === "") return { ok: true, v: 0 };
  if (typeof v === "number") return Number.isFinite(v) ? { ok: true, v } : { ok: false, err: "ERR" };
  const n = Number(String(v).replace(/[$,]/g, ""));
  return Number.isFinite(n) ? { ok: true, v: n } : { ok: false, err: "ERR" };
}

export function parseNumber(input: string): { n: number; format?: Format } | null {
  let t = input.trim();
  if (!t) return null;
  t = t.replace(/[$,\s]/g, "");
  let format: Format | undefined;
  if (t.endsWith("%")) {
    format = "percent";
    t = t.slice(0, -1);
    if (!NUMBER_RE.test(t)) return null;
    const n = Number(t);
    if (!Number.isFinite(n)) return null;
    return { n: n / 100, format };
  }
  if (/^\(.*\)$/.test(t)) t = "-" + t.slice(1, -1);
  if (!NUMBER_RE.test(t)) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return { n, format };
}

const NUMBER_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export interface Interpreted {
  kind: "empty" | "label" | "number" | "formula";
  ast?: Ast;
  literal?: number | string;
  format?: Format;
}

export function interpret(raw: string): Interpreted {
  const text = raw.replace(/^\uFEFF/, "");
  if (text.trim() === "") return { kind: "empty" };
  if (text.startsWith("'")) return { kind: "label", literal: text.slice(1) };
  const asNumber = parseNumber(text.trim());
  if (asNumber && !/^[=@+]/.test(text.trim()) && !/[()]/.test(text.trim().replace(/^\(.*\)$/, "x"))) {
    return { kind: "number", literal: asNumber.n, format: asNumber.format };
  }
  // Accounting "(1,234.00)" is a number, already handled. A leading "=" or "@" is a formula
  // even when the rest is a number.
  const ast = parseFormula(text.trim());
  if (ast) return { kind: "formula", ast };
  if (asNumber) return { kind: "number", literal: asNumber.n, format: asNumber.format };
  return { kind: "label", literal: text.trim() };
}

export function parseFormula(input: string): Ast | null {
  const p = new Parser(input.trim());
  if (p.peek() === "=") p.i++;
  const ast = p.parseCmp();
  p.skip();
  if (!ast || p.i !== p.s.length) return null;
  if (!p.meaningful && !input.trim().startsWith("=") && !input.trim().startsWith("@")) return null;
  return ast;
}

class Parser {
  s: string;
  i = 0;
  meaningful = false;

  constructor(s: string) {
    this.s = s;
  }

  peek(): string {
    return this.s[this.i] ?? "";
  }

  skip(): void {
    while (this.s[this.i] === " " || this.s[this.i] === "\t") this.i++;
  }

  eat(token: string): boolean {
    this.skip();
    if (this.s.startsWith(token, this.i)) {
      this.i += token.length;
      return true;
    }
    return false;
  }

  parseCmp(): Ast | null {
    let left = this.parseConcat();
    if (!left) return null;
    for (;;) {
      let op = "";
      if (this.eat("<>")) op = "<>";
      else if (this.eat("<=")) op = "<=";
      else if (this.eat(">=")) op = ">=";
      else if (this.eat("<")) op = "<";
      else if (this.eat(">")) op = ">";
      else if (this.eat("=")) op = "=";
      else break;
      this.meaningful = true;
      const right = this.parseConcat();
      if (!right) return null;
      left = { t: "bin", op, l: left, r: right };
    }
    return left;
  }

  parseConcat(): Ast | null {
    let left = this.parseAdd();
    if (!left) return null;
    while (this.eat("&")) {
      this.meaningful = true;
      const right = this.parseAdd();
      if (!right) return null;
      left = { t: "bin", op: "&", l: left, r: right };
    }
    return left;
  }

  parseAdd(): Ast | null {
    let left = this.parseMul();
    if (!left) return null;
    for (;;) {
      let op = "";
      if (this.eat("+")) op = "+";
      else if (this.eat("-")) op = "-";
      else break;
      this.meaningful = true;
      const right = this.parseMul();
      if (!right) return null;
      left = { t: "bin", op, l: left, r: right };
    }
    return left;
  }

  parseMul(): Ast | null {
    let left = this.parsePow();
    if (!left) return null;
    for (;;) {
      let op = "";
      if (this.eat("*")) op = "*";
      else if (this.eat("/")) op = "/";
      else break;
      this.meaningful = true;
      const right = this.parsePow();
      if (!right) return null;
      left = { t: "bin", op, l: left, r: right };
    }
    return left;
  }

  parsePow(): Ast | null {
    const left = this.parseUnary();
    if (!left) return null;
    if (this.eat("^")) {
      this.meaningful = true;
      const right = this.parsePow();
      if (!right) return null;
      return { t: "bin", op: "^", l: left, r: right };
    }
    return left;
  }

  parseUnary(): Ast | null {
    if (this.eat("+")) {
      this.meaningful = true;
      const x = this.parseUnary();
      return x ? { t: "un", op: "+", x } : null;
    }
    if (this.eat("-")) {
      this.meaningful = true;
      const x = this.parseUnary();
      return x ? { t: "un", op: "-", x } : null;
    }
    return this.parsePostfix();
  }

  parsePostfix(): Ast | null {
    const base = this.parsePrimary();
    if (!base) return null;
    this.skip();
    if (this.peek() === "%") {
      this.i++;
      this.meaningful = true;
      return { t: "bin", op: "/", l: base, r: { t: "num", v: 100 } };
    }
    return base;
  }

  parsePrimary(): Ast | null {
    this.skip();
    if (this.eat("(")) {
      const inner = this.parseCmp();
      if (!inner || !this.eat(")")) return null;
      this.meaningful = true;
      return inner;
    }
    if (this.peek() === '"') return this.parseString();
    if (this.peek() === "@") {
      this.i++;
      this.meaningful = true;
      return this.parseCall();
    }
    if (/[0-9.]/.test(this.peek())) {
      const n = this.parseNumToken();
      if (n == null) return null;
      return { t: "num", v: n };
    }
    if (/[A-Za-z]/.test(this.peek())) return this.parseIdent();
    return null;
  }

  parseString(): Ast | null {
    this.i++;
    let out = "";
    while (this.i < this.s.length) {
      const ch = this.s[this.i++];
      if (ch === '"') {
        if (this.s[this.i] === '"') {
          out += '"';
          this.i++;
          continue;
        }
        this.meaningful = true;
        return { t: "str", v: out };
      }
      out += ch;
    }
    return null;
  }

  parseNumToken(): number | null {
    const m = /^(\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(this.s.slice(this.i));
    if (!m) return null;
    this.i += m[0].length;
    const n = Number(m[0]);
    return Number.isFinite(n) ? n : null;
  }

  parseIdent(): Ast | null {
    const start = this.i;
    const word = this.readWord();
    if (!word) return null;
    this.skip();
    if (this.peek() === "(" && !/[$0-9]/.test(word)) {
      this.i = start;
      return this.parseCall();
    }
    const ref = parseRef(word);
    if (!ref) return null;
    this.meaningful = true;
    return this.tryRange(ref);
  }

  readWord(): string {
    this.skip();
    let dollarLead = false;
    if (this.peek() === "$") {
      dollarLead = true;
      this.i++;
    }
    const m = /^[A-Za-z]+/.exec(this.s.slice(this.i));
    if (!m) {
      if (dollarLead) this.i--;
      return "";
    }
    let word = m[0];
    this.i += m[0].length;
    if (this.peek() === "$") {
      word += "$";
      this.i++;
    }
    const digits = /^\d+/.exec(this.s.slice(this.i));
    if (digits) {
      word += digits[0];
      this.i += digits[0].length;
    }
    if (dollarLead) word = "$" + word;
    return word;
  }

  parseCall(): Ast | null {
    this.skip();
    const name = /^[A-Za-z][A-Za-z0-9]*/.exec(this.s.slice(this.i));
    if (!name) return null;
    const fn = name[0].toUpperCase();
    if (!FNS.has(fn)) return null;
    this.i += name[0].length;
    if (!this.eat("(")) return null;
    const args: Ast[] = [];
    this.skip();
    if (!this.eat(")")) {
      for (;;) {
        const arg = this.parseCmp();
        if (!arg) return null;
        args.push(arg);
        if (this.eat(",")) continue;
        if (this.eat(")")) break;
        return null;
      }
    }
    this.meaningful = true;
    return { t: "call", name: fn === "AVG" ? "AVERAGE" : fn, args };
  }

  tryRange(ref: Ref): Ast | null {
    this.skip();
    const saved = this.i;
    let sep = false;
    if (this.s.startsWith("..", this.i)) {
      this.i += 2;
      sep = true;
    } else if (this.peek() === ":") {
      this.i++;
      sep = true;
    }
    if (!sep) return { t: "ref", ref };
    const word = this.readWord();
    const other = word ? parseRef(word) : null;
    if (!other) {
      this.i = saved;
      return { t: "ref", ref };
    }
    this.meaningful = true;
    return { t: "range", a: ref, b: other };
  }
}

// The ident path above is awkward because $ can precede a name. Rebuild primary
// letter handling by intercepting $ in parsePrimary. The class method parseIdent
// calls readWord which handles $. But parsePrimary routes letters to parseIdent
// and $ is not a letter. Fix: handle $ in parsePrimary via a small wrapper.

const PREC: Record<string, number> = {
  "^": 5,
  "*": 4,
  "/": 4,
  "+": 3,
  "-": 3,
  "&": 2,
  "=": 1,
  "<>": 1,
  "<": 1,
  ">": 1,
  "<=": 1,
  ">=": 1,
};

export function serialize(ast: Ast): string {
  return stripUnaryPlus(write(ast));
}

function stripUnaryPlus(s: string): string {
  if (s.startsWith("+")) return s;
  if (s.startsWith("@") || s.startsWith('"')) return s;
  return "+" + s;
}

function write(ast: Ast): string {
  switch (ast.t) {
    case "num":
      return String(ast.v);
    case "str":
      return '"' + ast.v.replace(/"/g, '""') + '"';
    case "ref":
      return formatRef(ast.ref);
    case "range":
      return formatRef(ast.a) + ".." + formatRef(ast.b);
    case "un": {
      const inner = write(ast.x);
      return ast.op === "-" ? "-" + inner : inner;
    }
    case "call":
      return "@" + ast.name + "(" + ast.args.map((a) => write(a)).join(",") + ")";
    case "bin": {
      const p = PREC[ast.op] ?? 0;
      let left = write(ast.l);
      let right = write(ast.r);
      if (ast.l.t === "bin" && (PREC[ast.l.op] ?? 0) < p) left = "(" + left + ")";
      if (ast.r.t === "bin" && (PREC[ast.r.op] ?? 0) < p) right = "(" + right + ")";
      if (ast.l.t === "un" && ast.op !== "^") left = "(" + left + ")";
      return left + ast.op + right;
    }
  }
}

export function shiftAst(ast: Ast, dc: number, dr: number): Ast {
  switch (ast.t) {
    case "num":
    case "str":
      return ast;
    case "ref":
      return { t: "ref", ref: shiftRef(ast.ref, dc, dr) };
    case "range":
      return { t: "range", a: shiftRef(ast.a, dc, dr), b: shiftRef(ast.b, dc, dr) };
    case "un":
      return { t: "un", op: ast.op, x: shiftAst(ast.x, dc, dr) };
    case "bin":
      return { t: "bin", op: ast.op, l: shiftAst(ast.l, dc, dr), r: shiftAst(ast.r, dc, dr) };
    case "call":
      return { t: "call", name: ast.name, args: ast.args.map((a) => shiftAst(a, dc, dr)) };
  }
}

function shiftRef(ref: Ref, dc: number, dr: number): Ref {
  return {
    c: ref.absC ? ref.c : ref.c + dc,
    r: ref.absR ? ref.r : ref.r + dr,
    absC: ref.absC,
    absR: ref.absR,
  };
}

export function evalAst(ast: Ast, get: (c: number, r: number, stack: Set<string>) => Value, stack: Set<string>): Value {
  switch (ast.t) {
    case "num":
      return { ok: true, v: ast.v };
    case "str":
      return { ok: true, v: ast.v };
    case "ref":
      return get(ast.ref.c, ast.ref.r, stack);
    case "range":
      return { ok: false, err: "ERR" };
    case "un": {
      const v = evalAst(ast.x, get, stack);
      if (!v.ok) return v;
      const n = num(v.v);
      if (!n.ok) return n;
      return { ok: true, v: ast.op === "-" ? -(n.v as number) : (n.v as number) };
    }
    case "bin":
      return evalBin(ast.op, evalAst(ast.l, get, stack), evalAst(ast.r, get, stack));
    case "call":
      return evalCall(ast.name, ast.args, get, stack);
  }
}

const CMP = new Set(["=", "<>", "<", ">", "<=", ">="]);

function evalBin(op: string, l: Value, r: Value): Value {
  if (!l.ok) return l;
  if (!r.ok) return r;
  if (op === "&") return { ok: true, v: String(l.v ?? "") + String(r.v ?? "") };
  if (CMP.has(op)) {
    if (typeof l.v === "string" || typeof r.v === "string") {
      const ls = String(l.v).toLowerCase();
      const rs = String(r.v).toLowerCase();
      const cmp = ls < rs ? -1 : ls > rs ? 1 : 0;
      return { ok: true, v: cmpOp(op, cmp) };
    }
    const cmp = (l.v as number) < (r.v as number) ? -1 : (l.v as number) > (r.v as number) ? 1 : 0;
    return { ok: true, v: cmpOp(op, cmp) };
  }
  const a = num(l.v);
  const b = num(r.v);
  if (!a.ok || !b.ok || typeof a.v !== "number" || typeof b.v !== "number") return { ok: false, err: "ERR" };
  switch (op) {
    case "+":
      return { ok: true, v: a.v + b.v };
    case "-":
      return { ok: true, v: a.v - b.v };
    case "*":
      return { ok: true, v: a.v * b.v };
    case "/":
      if (b.v === 0) return { ok: false, err: "DIV0" };
      return { ok: true, v: a.v / b.v };
    case "^":
      return { ok: true, v: a.v ** b.v };
    default:
      return { ok: false, err: "ERR" };
  }
}

function cmpOp(op: string, cmp: number): number {
  switch (op) {
    case "=":
      return cmp === 0 ? 1 : 0;
    case "<>":
      return cmp !== 0 ? 1 : 0;
    case "<":
      return cmp < 0 ? 1 : 0;
    case ">":
      return cmp > 0 ? 1 : 0;
    case "<=":
      return cmp <= 0 ? 1 : 0;
    case ">=":
      return cmp >= 0 ? 1 : 0;
    default:
      return 0;
  }
}

function evalCall(name: string, args: Ast[], get: (c: number, r: number, stack: Set<string>) => Value, stack: Set<string>): Value {
  if (name === "IF") {
    if (args.length < 2) return { ok: false, err: "ERR" };
    const cond = evalAst(args[0], get, stack);
    if (!cond.ok) return cond;
    const truth = typeof cond.v === "number" ? cond.v !== 0 : String(cond.v) !== "";
    return evalAst(truth ? args[1] : args[2] ?? { t: "num", v: 0 }, get, stack);
  }
  const flat = flatten(args, get, stack);
  if (!flat.ok) return flat;
  const values = flat.values;
  switch (name) {
    case "SUM":
      return { ok: true, v: values.filter((v) => typeof v === "number").reduce((a, b) => a + (b as number), 0) };
    case "COUNT":
      return { ok: true, v: values.filter((v) => typeof v === "number").length };
    case "COUNTA":
      return { ok: true, v: values.filter((v) => v !== "" && v != null).length };
    case "AVERAGE": {
      const nums = values.filter((v) => typeof v === "number") as number[];
      if (!nums.length) return { ok: false, err: "ERR" };
      return { ok: true, v: nums.reduce((a, b) => a + b, 0) / nums.length };
    }
    case "MIN":
    case "MAX": {
      const nums = values.filter((v) => typeof v === "number") as number[];
      if (!nums.length) return { ok: false, err: "ERR" };
      return { ok: true, v: name === "MIN" ? Math.min(...nums) : Math.max(...nums) };
    }
    case "ROUND": {
      const n = num(values[0]);
      const d = num(values[1] ?? 0);
      if (!n.ok || !d.ok || typeof n.v !== "number" || typeof d.v !== "number") return { ok: false, err: "ERR" };
      const f = 10 ** Math.trunc(d.v);
      return { ok: true, v: Math.round(n.v * f) / f };
    }
    case "ABS":
    case "INT": {
      const n = num(values[0]);
      if (!n.ok || typeof n.v !== "number") return { ok: false, err: "ERR" };
      return { ok: true, v: name === "ABS" ? Math.abs(n.v) : Math.trunc(n.v) };
    }
    case "MOD": {
      const a = num(values[0]);
      const b = num(values[1]);
      if (!a.ok || !b.ok || typeof a.v !== "number" || typeof b.v !== "number" || b.v === 0) return { ok: false, err: "DIV0" };
      return { ok: true, v: a.v % b.v };
    }
    case "NOT": {
      const n = num(values[0]);
      if (!n.ok || typeof n.v !== "number") return { ok: false, err: "ERR" };
      return { ok: true, v: n.v === 0 ? 1 : 0 };
    }
    case "AND":
    case "OR": {
      const nums = values.map((v) => num(v));
      if (nums.some((n) => !n.ok)) return { ok: false, err: "ERR" };
      const flags = nums.map((n) => (n as { ok: true; v: number }).v !== 0);
      const result = name === "AND" ? flags.every(Boolean) : flags.some(Boolean);
      return { ok: true, v: result ? 1 : 0 };
    }
    default:
      return { ok: false, err: "ERR" };
  }
}

function flatten(
  args: Ast[],
  get: (c: number, r: number, stack: Set<string>) => Value,
  stack: Set<string>,
): { ok: true; values: (number | string)[] } | { ok: false; err: "ERR" | "DIV0" | "CIRC" } {
  const values: (number | string)[] = [];
  for (const arg of args) {
    if (arg.t === "range") {
      const got = eachInRange(arg.a, arg.b, get, stack);
      if (!got.ok) return got;
      values.push(...got.values);
      continue;
    }
    const v = evalAst(arg, get, stack);
    if (!v.ok) return v;
    values.push(v.v);
  }
  return { ok: true, values };
}

function eachInRange(
  a: Ref,
  b: Ref,
  get: (c: number, r: number, stack: Set<string>) => Value,
  stack: Set<string>,
): { ok: true; values: (number | string)[] } | { ok: false; err: "ERR" | "DIV0" | "CIRC" } {
  const c0 = Math.min(a.c, b.c);
  const c1 = Math.max(a.c, b.c);
  const r0 = Math.min(a.r, b.r);
  const r1 = Math.max(a.r, b.r);
  if ((c1 - c0 + 1) * (r1 - r0 + 1) > 8000) return { ok: false, err: "ERR" };
  const values: (number | string)[] = [];
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const v = get(c, r, stack);
      if (!v.ok) return v;
      if (typeof v.v === "number") values.push(v.v);
      else if (v.v !== "" && v.v != null) values.push(v.v);
    }
  }
  return { ok: true, values };
}

export function showValue(v: Value, format: Format = "auto"): string {
  if (!v.ok) return v.err === "CIRC" ? "CIRC" : "ERR";
  if (typeof v.v === "string") return v.v;
  return formatNumber(v.v, format);
}

// Patch parsePrimary so a leading $ is a reference, not a failure.
const _parsePrimary = Parser.prototype.parsePrimary;
Parser.prototype.parsePrimary = function (this: Parser): Ast | null {
  this.skip();
  if (this.peek() === "$") {
    const word = this.readWord();
    const ref = word ? parseRef(word) : null;
    if (!ref) return null;
    this.meaningful = true;
    return this.tryRange(ref);
  }
  return _parsePrimary.call(this);
};

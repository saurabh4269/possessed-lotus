import { addr } from "./addr.ts";
import { money, percentOf } from "./format.ts";
import type { Sheet } from "./sheet.ts";

export interface SeriesPoint {
  label: string;
  value: number;
  formula: string;
}

export interface Analysis {
  mode: "budget" | "ledger" | "empty";
  income: number;
  expenses: number;
  net: number;
  balance: number | null;
  balanceLabel: string;
  incomeFormula: string;
  expenseFormula: string;
  netFormula: string;
  sentences: string[];
  series: SeriesPoint[];
  detailRows: number;
}

export interface AuditResult extends Analysis {
  originC: number;
  originR: number;
  findings: { c: number; r: number; text: string }[];
}

const HEADER = /^(item|items|category|description|desc|name|date|memo|note|type|account|details|amount|payee|debit|credit)$/i;
const TOTAL = /^(total|subtotal|sum|net|left|remainder|expenses|income|grand total|outflow|inflow)$/i;
const STOCK = /\b(checking|savings|balance|emergency fund|cash on hand)\b/i;
const INCOME = /\b(salary|wage|wages|income|paycheck|payroll|pay|revenue|bonus|dividend|stipend|freelance|refund)\b/i;
const SUB = /\b(netflix|spotify|hulu|disney|hbo|icloud|adobe|gym|membership|subscription|prime|youtube|chatgpt|openai|notion|slack|dropbox|github|audible|xbox|playstation|patreon|substack|paramount|peacock|crunchyroll|duolingo|headspace|peloton|classpass|strava)\b/i;
const DEBT = /\b(loan|mortgage|car payment|credit card|student)\b/i;
const HOUSING = /\b(rent|rental|lease|hoa|mortgage)\b/i;
const MISC = /misc|miscellaneous|other|sundries|various/i;
const MONTH = /^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i;

interface Occ {
  label: string;
  key: string;
  amount: number;
  r: number;
  c: number;
  kind: "income" | "expense" | "stock";
  category: "subscription" | "debt" | "housing" | "misc" | "other";
}

interface Group {
  label: string;
  key: string;
  count: number;
  total: number;
  flow: number;
  kind: Occ["kind"];
  category: Occ["category"];
  cells: { c: number; r: number }[];
  each: number[];
}

export function analyze(sheet: Sheet): Analysis {
  const blank: Analysis = {
    mode: "empty",
    income: 0,
    expenses: 0,
    net: 0,
    balance: null,
    balanceLabel: "",
    incomeFormula: "0",
    expenseFormula: "0",
    netFormula: "0",
    sentences: [],
    series: [],
    detailRows: 0,
  };
  const bounds = sheet.userBounds();
  if (!bounds) return blank;

  const labelCol = pickLabelColumn(sheet, bounds.c1, bounds.r1);
  const amounts = pickAmounts(sheet, bounds.c1, bounds.r1, labelCol);
  const dateCol = pickDateColumn(sheet, bounds.c1, bounds.r1, labelCol);
  const rows = collect(sheet, bounds.r1, labelCol, amounts, dateCol);
  if (rows.length < 3) return blank;

  const ledger = isLedger(rows, dateCol >= 0);
  const signed = ledger || (rows.filter((o) => o.amount < 0).length >= 2 && rows.some((o) => o.amount > 0));
  for (const row of rows) {
    row.kind = classifyKind(row.label, row.amount, signed);
    row.category = classifyCat(row.label);
    if (row.kind !== "expense") row.category = "other";
  }

  const groups = groupOf(rows);
  const incomeCells = rows.filter((o) => o.kind === "income");
  const expenseCells = rows.filter((o) => o.kind === "expense");
  const stock = rows.filter((o) => o.kind === "stock");
  const income = sum(incomeCells.map((o) => (signed ? o.amount : Math.abs(o.amount))));
  const expenses = sum(expenseCells.map((o) => Math.abs(o.amount)));
  const net = signed ? sum(rows.filter((o) => o.kind !== "stock").map((o) => o.amount)) : income - expenses;
  const balanceRow = stock.find((o) => /checking/i.test(o.label)) ?? stock[0];
  const balance = balanceRow ? Math.abs(balanceRow.amount) : null;

  const incomeExpr = sumExpr(incomeCells.map((o) => ({ c: o.c, r: o.r })));
  const expenseInner = sumExpr(expenseCells.map((o) => ({ c: o.c, r: o.r })));
  const incomeFormula = formulaOf(incomeExpr);
  const expenseFormula = signed ? absOf(expenseInner) : formulaOf(expenseInner);
  const allFlow = rows.filter((o) => o.kind !== "stock");
  const netFormula = signed ? formulaOf(sumExpr(allFlow.map((o) => ({ c: o.c, r: o.r })))) : "";

  const expenseGroups = groups.filter((g) => g.kind === "expense").sort((a, b) => b.flow - a.flow);
  const sentences = narrate({
    income,
    expenses,
    net,
    balance,
    balanceLabel: balanceRow?.label ?? "",
    expenseGroups,
    groups,
    rows,
    signed,
  });

  const series: SeriesPoint[] = expenseGroups.slice(0, 8).map((g) => {
    const inner = sumExpr(g.cells);
    return {
      label: g.label,
      value: g.flow,
      formula: signed ? `${absOf(inner).replace(/^\+/, "")}/$EXP` : `${inner}/$EXP`,
    };
  });

  return {
    mode: ledger ? "ledger" : "budget",
    income,
    expenses,
    net,
    balance,
    balanceLabel: balanceRow?.label ?? "",
    incomeFormula,
    expenseFormula,
    netFormula,
    sentences,
    series,
    detailRows: rows.length,
  };
}

export function runAudit(sheet: Sheet): AuditResult {
  sheet.evaluate();
  const analysis = analyze(sheet);
  sheet.clearAuditor();
  const written = writeAudit(sheet, analysis);
  sheet.evaluate();
  return { ...analysis, ...written };
}

export function installTotals(sheet: Sheet, analysis: Analysis): boolean {
  if (analysis.mode === "empty" || analysis.detailRows < 3) return false;
  if (sheet.formulaCount() > 0) return false;
  const bounds = sheet.userBounds();
  if (!bounds) return false;
  const c = bounds.c1 + 1;
  const c2 = c + 1;
  if (c2 > 25) return false;
  if (columnUsed(sheet, c) || columnUsed(sheet, c2)) return false;
  const r = bounds.r0;
  sheet.beginUndo();
  if (analysis.mode === "ledger" && analysis.netFormula) {
    sheet.setRaw(c, r, "Net");
    sheet.setRaw(c2, r, analysis.netFormula);
    const stored = sheet.stored(c2, r);
    if (stored) stored.format = "fixed";
  } else {
    sheet.setRaw(c, r, "Income");
    sheet.setRaw(c2, r, analysis.incomeFormula);
    sheet.setRaw(c, r + 1, "Expenses");
    sheet.setRaw(c2, r + 1, analysis.expenseFormula);
    sheet.setRaw(c, r + 2, "Left");
    sheet.setRaw(c2, r + 2, `+${addr(c2, r)}-${addr(c2, r + 1)}`);
    for (const rr of [r, r + 1, r + 2]) {
      const stored = sheet.stored(c2, rr);
      if (stored) stored.format = "fixed";
    }
  }
  sheet.endUndo();
  sheet.setWidth(c, 12);
  sheet.setWidth(c2, 14);
  return true;
}

function writeAudit(sheet: Sheet, analysis: Analysis): Pick<AuditResult, "originC" | "originR" | "findings"> {
  const bounds = sheet.userBounds();
  const originC = Math.max(26, (bounds?.c1 ?? 0) + 2);
  const originR = 0;
  const findings: { c: number; r: number; text: string }[] = [];
  if (analysis.mode === "empty") return { originC, originR, findings };

  const c0 = originC;
  const c1 = originC + 1;
  sheet.setWidth(c0, 54);
  sheet.setWidth(c1, 12);

  let r = 0;
  const label = (text: string) => {
    r = skipUser(sheet, c0, r);
    sheet.setRaw(c0, r, text, "auditor", false);
    const at = r;
    r += 1;
    return at;
  };
  const pair = (name: string, formula: string, format: "fixed" | "percent") => {
    r = Math.max(skipUser(sheet, c0, r), skipUser(sheet, c1, r));
    sheet.setRaw(c0, r, name, "auditor", false);
    sheet.setRaw(c1, r, formula, "auditor", false);
    const stored = sheet.stored(c1, r);
    if (stored) stored.format = format;
    const at = r;
    r += 1;
    return at;
  };

  label("AUDIT");
  label("figures added during calculation");
  r += 1;
  const incomeAt = pair("Income", analysis.incomeFormula, "fixed");
  const expenseAt = pair("Expenses", analysis.expenseFormula, "fixed");
  pair("Left", `+${addr(c1, incomeAt)}-${addr(c1, expenseAt)}`, "fixed");
  r += 1;
  label("NOTES");
  for (const sentence of analysis.sentences) {
    for (const line of wrap(sentence, 62)) {
      const at = label(line);
      findings.push({ c: c0, r: at, text: line });
    }
  }

  if (analysis.series.length && analysis.expenses > 0) {
    r += 1;
    label("SHARE OF OUTFLOW");
    for (const point of analysis.series) {
      const pct = analysis.expenses ? point.value / analysis.expenses : 0;
      const share = (percentOf(point.value, analysis.expenses) || "0%").padStart(6, " ");
      label(pad(point.label, 14) + " " + bar(pct) + share);
    }
  }

  return { originC, originR, findings };
}

function skipUser(sheet: Sheet, c: number, r: number): number {
  while (sheet.stored(c, r)?.owner === "user") r += 1;
  return r;
}

function narrate(input: {
  income: number;
  expenses: number;
  net: number;
  balance: number | null;
  balanceLabel: string;
  expenseGroups: Group[];
  groups: Group[];
  rows: Occ[];
  signed: boolean;
}): string[] {
  const ranked: { s: string; n: number }[] = [];
  const { income, expenses, net, balance, expenseGroups } = input;
  const push = (s: string, n: number) => {
    if (s && !ranked.some((item) => item.s === s)) ranked.push({ s, n });
  };

  if (net < -0.005) {
    push(`Left is ${money(net)}. No line says what gets skipped.`, 100);
    if (balance != null && input.balanceLabel) {
      const name = cleanLabel(input.balanceLabel);
      if (balance + 1e-6 < Math.abs(net)) push(`${name} holds ${money(balance)}. It does not cover the gap.`, 95);
      else push(`${name} holds ${money(balance)}. That covers ${months(balance, Math.abs(net))} months of the gap.`, 95);
    }
  }

  for (const g of input.groups) {
    if (g.kind !== "expense" || g.count < 2) continue;
    const same = g.each.every((n) => Math.abs(Math.abs(n) - Math.abs(g.each[0])) < 0.009);
    if (same) push(`${cleanLabel(g.label)} is charged ${g.count} times at ${money(Math.abs(g.each[0]))}.`, 80);
    else push(`${cleanLabel(g.label)} is charged ${g.count} times, totaling ${money(g.flow)}.`, 78);
  }

  for (let i = 0; i < expenseGroups.length; i++) {
    for (let j = i + 1; j < expenseGroups.length; j++) {
      const a = expenseGroups[i];
      const b = expenseGroups[j];
      if (a.count !== 1 || b.count !== 1) continue;
      if (Math.abs(a.flow - b.flow) > 0.009) continue;
      if (!similar(a.key, b.key)) continue;
      push(`${cleanLabel(a.label)} and ${cleanLabel(b.label)} are both ${money(a.flow)}.`, 70);
    }
  }

  const smallestSub = expenseGroups
    .filter((g) => g.category === "subscription")
    .sort((a, b) => a.flow - b.flow)[0];
  if (smallestSub && smallestSub.flow < 5) {
    push(`${cleanLabel(smallestSub.label)} is ${money(smallestSub.flow)}, the smallest amount here.`, 75);
  }

  const subs = expenseGroups.filter((g) => g.category === "subscription");
  const subTotal = sum(subs.map((g) => g.flow));
  if (subs.length >= 2) {
    push(`${subs.length} subscriptions total ${money(subTotal)}. None shows an end.`, 60);
    if (net > 0) push(`Subscriptions are ${money(subTotal)} of the ${money(net)} left.`, 55);
  }

  const housing = expenseGroups.find((g) => g.category === "housing");
  if (housing && income > 0 && housing.flow / income >= 0.3) {
    push(`${cleanLabel(housing.label)} is ${money(housing.flow)}, which is ${percentOf(housing.flow, income)} of income.`, 40);
  }

  const debt = expenseGroups.find((g) => g.category === "debt");
  if (debt && debt.flow > 0) {
    push(`${cleanLabel(debt.label)} is ${money(debt.flow)}. The principal is absent.`, 35);
  }

  const misc = expenseGroups.find((g) => g.category === "misc");
  if (misc && expenseGroups.indexOf(misc) < 3) {
    push(`${cleanLabel(misc.label)} is ${money(misc.flow)} and has no lines under it.`, 20);
  }

  const small = input.rows.filter((o) => o.kind === "expense" && Math.abs(o.amount) > 0 && Math.abs(o.amount) < 8);
  const smallKeys = new Set(small.map((o) => o.key));
  const already = input.groups.some((g) => g.count >= 3 && smallKeys.has(g.key) && g.each.every((n) => Math.abs(n) < 8));
  if (!already && small.length >= 3 && new Set(small.map((o) => o.key)).size >= 2) {
    push(`${small.length} charges under ${money(8)} total ${money(sum(small.map((o) => Math.abs(o.amount))))}.`, 30);
  }

  if (income === 0 && expenses > 0) push(`No income is labeled. Outflow is still ${money(expenses)}.`, 85);

  const top = expenseGroups[0];
  if (top && expenses > 0 && expenseGroups.length >= 3 && top.flow / expenses >= 0.45 && top.category !== "housing") {
    push(`${cleanLabel(top.label)} is ${percentOf(top.flow, expenses)} of everything going out.`, 25);
  }

  if (!ranked.length && (income > 0 || expenses > 0)) push(`Left is ${money(net)}.`, 1);
  return ranked
    .sort((a, b) => b.n - a.n)
    .slice(0, 8)
    .map((item) => item.s);
}

function collect(
  sheet: Sheet,
  maxR: number,
  labelCol: number,
  amounts: { cols: number[]; debit: number; credit: number; series: boolean },
  dateCol: number,
): Occ[] {
  const rows: Occ[] = [];
  for (let r = 0; r <= maxR; r++) {
    const label = textAt(sheet, labelCol, r).trim();
    if (!label || HEADER.test(label) || TOTAL.test(label)) continue;
    let amount: number | null = null;
    let col = amounts.cols[0] ?? -1;
    if (amounts.debit >= 0 && amounts.credit >= 0) {
      const d = inputNumber(sheet, amounts.debit, r) ?? 0;
      const cr = inputNumber(sheet, amounts.credit, r) ?? 0;
      if (d === 0 && cr === 0) continue;
      amount = cr - Math.abs(d);
      col = cr ? amounts.credit : amounts.debit;
    } else if (amounts.series && amounts.cols.length) {
      col = amounts.cols[amounts.cols.length - 1];
      amount = inputNumber(sheet, col, r);
    } else if (col >= 0) {
      amount = inputNumber(sheet, col, r);
    }
    if (amount == null || col < 0) continue;
    rows.push({
      label,
      key: norm(label),
      amount,
      r,
      c: col,
      kind: "expense",
      category: "other",
    });
    if (dateCol >= 0) {
      const d = textAt(sheet, dateCol, r);
      if (d && !looksDate(d) && rows.length) {
        /* date column is optional; a missing date does not drop the row */
      }
    }
  }
  return rows;
}

function isLedger(rows: Occ[], hasDate: boolean): boolean {
  const keys = rows.map((r) => r.key);
  const dups = keys.length - new Set(keys).size;
  return hasDate || (rows.length >= 4 && dups >= 2);
}

function classifyKind(label: string, amount: number, signed: boolean): Occ["kind"] {
  if (!signed && STOCK.test(label)) return "stock";
  if (!signed && INCOME.test(label)) return "income";
  if (signed && amount > 0) return "income";
  if (signed && amount < 0) return "expense";
  return "expense";
}

function classifyCat(label: string): Occ["category"] {
  if (SUB.test(label)) return "subscription";
  if (DEBT.test(label)) return "debt";
  if (HOUSING.test(label)) return "housing";
  if (MISC.test(label)) return "misc";
  return "other";
}

function groupOf(rows: Occ[]): Group[] {
  const map = new Map<string, Group>();
  for (const row of rows) {
    const id = row.kind + ":" + row.key;
    let g = map.get(id);
    if (!g) {
      g = {
        label: row.label,
        key: row.key,
        count: 0,
        total: 0,
        flow: 0,
        kind: row.kind,
        category: row.category,
        cells: [],
        each: [],
      };
      map.set(id, g);
    }
    g.count += 1;
    g.total += row.amount;
    g.each.push(row.amount);
    g.cells.push({ c: row.c, r: row.r });
  }
  for (const g of map.values()) g.flow = Math.abs(g.total);
  return [...map.values()];
}

function pickLabelColumn(sheet: Sheet, maxC: number, maxR: number): number {
  let best = 0;
  let bestScore = -Infinity;
  for (let c = 0; c <= maxC; c++) {
    const header = columnHeader(sheet, c).toLowerCase();
    let texts = 0;
    let dates = 0;
    for (let r = 0; r <= maxR; r++) {
      const t = textAt(sheet, c, r);
      if (!t) continue;
      if (looksDate(t)) dates++;
      else texts++;
    }
    let score = texts;
    if (/description|item|category|name|payee|memo|label|merchant/.test(header)) score += 20;
    if (header === "date" || (dates >= 3 && dates > texts)) score -= 40;
    if (/amount|debit|credit|total|price|cost/.test(header)) score -= 15;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

function pickDateColumn(sheet: Sheet, maxC: number, maxR: number, labelCol: number): number {
  let best = -1;
  let bestScore = 2;
  for (let c = 0; c <= maxC; c++) {
    if (c === labelCol) continue;
    const header = columnHeader(sheet, c).toLowerCase();
    let dates = 0;
    for (let r = 0; r <= maxR; r++) if (looksDate(textAt(sheet, c, r))) dates++;
    const score = dates + (header === "date" ? 5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

function pickAmounts(
  sheet: Sheet,
  maxC: number,
  maxR: number,
  labelCol: number,
): { cols: number[]; debit: number; credit: number; series: boolean } {
  let debit = -1;
  let credit = -1;
  const scored: { c: number; nums: number; header: string }[] = [];
  for (let c = 0; c <= maxC; c++) {
    if (c === labelCol) continue;
    const header = columnHeader(sheet, c).toLowerCase();
    if (/debit|withdrawal/.test(header)) debit = c;
    if (/^credit$|deposit/.test(header)) credit = c;
    let nums = 0;
    for (let r = 0; r <= maxR; r++) if (inputNumber(sheet, c, r) != null) nums++;
    if (nums) scored.push({ c, nums, header });
  }
  const preferred = scored.filter((s) => /amount|actual|spent|cost|charge|payment|value|price|budget|debit|credit/.test(s.header));
  const cols = (preferred.length ? preferred : scored).sort((a, b) => b.nums - a.nums).map((s) => s.c);
  const monthHits = cols.filter((c) => MONTH.test(columnHeader(sheet, c).trim()));
  const series = monthHits.length >= 2;
  return {
    cols: series ? monthHits : cols.slice(0, 1),
    debit,
    credit,
    series,
  };
}

function columnHeader(sheet: Sheet, c: number): string {
  for (let r = 0; r < 6; r++) {
    const t = textAt(sheet, c, r);
    if (t) return t.trim();
  }
  return "";
}

function textAt(sheet: Sheet, c: number, r: number): string {
  const cell = sheet.stored(c, r);
  if (!cell || cell.owner !== "user" || cell.kind !== "label") return "";
  return String(cell.literal ?? "");
}

function inputNumber(sheet: Sheet, c: number, r: number): number | null {
  const cell = sheet.stored(c, r);
  if (!cell || cell.owner !== "user" || cell.kind !== "number") return null;
  return typeof cell.literal === "number" ? cell.literal : null;
}

function columnUsed(sheet: Sheet, c: number): boolean {
  for (const [k, cell] of sheet.cells) {
    if (cell.owner !== "user" || cell.kind === "empty") continue;
    const col = Number(k.split(",")[0]);
    if (col === c) return true;
  }
  return false;
}

function looksDate(value: string): boolean {
  const t = value.trim();
  if (!t) return false;
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(t)) return true;
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(t)) return true;
  return false;
}

function norm(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function similar(a: string, b: string): boolean {
  if (!a || !b || a === b || a.length < 4 || b.length < 4) return false;
  if (a.includes(b) || b.includes(a)) return true;
  const n = Math.min(5, a.length, b.length);
  return a.slice(0, n) === b.slice(0, n);
}

function cleanLabel(label: string): string {
  const t = label.trim();
  return t.length > 28 ? t.slice(0, 28) : t;
}

function sum(nums: number[]): number {
  return nums.reduce((a, b) => a + b, 0);
}

function months(balance: number, gap: number): string {
  if (gap <= 0) return "0";
  const n = Math.round((balance / gap) * 10) / 10;
  return String(n);
}

function sumExpr(cells: { c: number; r: number }[]): string {
  if (!cells.length) return "0";
  const byCol = new Map<number, number[]>();
  for (const cell of cells) {
    const list = byCol.get(cell.c) ?? [];
    list.push(cell.r);
    byCol.set(cell.c, list);
  }
  const parts: string[] = [];
  for (const [c, rows] of [...byCol.entries()].sort((a, b) => a[0] - b[0])) {
    const rs = [...new Set(rows)].sort((a, b) => a - b);
    let i = 0;
    while (i < rs.length) {
      let j = i;
      while (j + 1 < rs.length && rs[j + 1] === rs[j] + 1) j++;
      parts.push(rs[i] === rs[j] ? addr(c, rs[i]) : `${addr(c, rs[i])}..${addr(c, rs[j])}`);
      i = j + 1;
    }
  }
  if (parts.length === 1 && !parts[0].includes("..")) return parts[0];
  return `@SUM(${parts.join(",")})`;
}

function formulaOf(expr: string): string {
  if (expr.startsWith("@") || expr === "0") return expr === "0" ? "0" : expr;
  return "+" + expr;
}

function absOf(expr: string): string {
  if (expr === "0") return "0";
  return `@ABS(${expr})`;
}

function pad(text: string, width: number): string {
  const t = text.length > width ? text.slice(0, width) : text;
  return t + " ".repeat(width - t.length);
}

function bar(frac: number): string {
  const n = Math.max(0, Math.min(24, Math.round(Math.max(0, frac) * 24)));
  return "#".repeat(n) + ".".repeat(24 - n);
}

function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? cur + " " + word : word;
    if (next.length > width && cur) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

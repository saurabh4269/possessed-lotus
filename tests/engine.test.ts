import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addr } from "../src/addr.ts";
import { analyze, installTotals, runAudit } from "../src/auditor.ts";
import { parseTable, toCSV } from "../src/csv.ts";
import { formatNumber } from "../src/format.ts";
import { interpret, parseFormula, serialize, shiftAst } from "../src/formula.ts";
import { HOUSEHOLD_CSV, LEDGER_CSV, TIGHT_CSV } from "../src/samples.ts";
import { Sheet } from "../src/sheet.ts";

function near(actual: number, expected: number, slop = 0.02) {
  assert.ok(Math.abs(actual - expected) < slop, `expected ${expected}, got ${actual}`);
}

describe("formulas", () => {
  it("evaluates arithmetic, ranges, and both formula dialects", () => {
    const sheet = new Sheet();
    sheet.setRaw(0, 0, "10");
    sheet.setRaw(0, 1, "20");
    sheet.setRaw(0, 2, "30");
    sheet.setRaw(1, 0, "@SUM(A1..A3)");
    sheet.setRaw(1, 1, "=SUM(A1:A3)");
    sheet.setRaw(1, 2, "+A1*2+5");
    sheet.setRaw(1, 3, "@IF(A2>A1,A2,A1)");
    sheet.setRaw(1, 4, "@ROUND(10/3,2)");
    sheet.setRaw(1, 5, "A1/0");
    sheet.evaluate();
    near(sheet.valueAt(1, 0).value as number, 60);
    near(sheet.valueAt(1, 1).value as number, 60);
    near(sheet.valueAt(1, 2).value as number, 25);
    near(sheet.valueAt(1, 3).value as number, 20);
    near(sheet.valueAt(1, 4).value as number, 3.33);
    assert.equal(sheet.valueAt(1, 5).error, "DIV0");
    assert.equal(sheet.view(1, 5).text, "ERR");
  });

  it("flags circular references and ignores text inside sums", () => {
    const sheet = new Sheet();
    sheet.setRaw(0, 0, "+B1");
    sheet.setRaw(1, 0, "+A1");
    sheet.setRaw(2, 0, "hello");
    sheet.setRaw(2, 1, "5");
    sheet.setRaw(3, 0, "@SUM(C1..C2)");
    sheet.setRaw(3, 1, "@AVERAGE(C1..C2)");
    sheet.evaluate();
    assert.equal(sheet.valueAt(0, 0).error, "CIRC");
    assert.equal(sheet.view(0, 0).text, "CIRC");
    near(sheet.valueAt(3, 0).value as number, 5);
    near(sheet.valueAt(3, 1).value as number, 5);
  });

  it("shifts relative references and keeps absolute ones", () => {
    const ast = parseFormula("+A1+$B$2+C3");
    assert.ok(ast);
    const moved = serialize(shiftAst(ast, 1, 2));
    assert.match(moved, /B3/);
    assert.match(moved, /\$B\$2/);
    assert.match(moved, /D5/);
  });

  it("treats percents and accounting negatives as numbers", () => {
    assert.equal(interpret("15%").kind, "number");
    assert.equal(interpret("15%").literal, 0.15);
    assert.equal(interpret("(1,234.50)").literal, -1234.5);
    assert.equal(formatNumber(627.049999999, "auto"), "627.05");
    assert.equal(formatNumber(4200, "auto"), "4200");
  });
});

describe("csv", () => {
  it("parses quotes, commas, and semicolons", () => {
    const rows = parseTable('Item,Amount\n"Adobe, Cloud","54.99"\n');
    assert.deepEqual(rows[1], ["Adobe, Cloud", "54.99"]);
    const semi = parseTable("Item;Amount\nRent;1680\n");
    assert.equal(semi[1][0], "Rent");
    assert.equal(semi[1][1], "1680");
    const again = parseTable(toCSV(rows));
    assert.equal(again[1][0], "Adobe, Cloud");
  });
});

describe("auditor", () => {
  it("reads the household budget and writes off-screen about those figures", () => {
    const sheet = new Sheet();
    sheet.loadTable(parseTable(HOUSEHOLD_CSV), true);
    sheet.evaluate();
    const analysis = analyze(sheet);
    near(analysis.income, 4200);
    near(analysis.expenses, 3572.95);
    near(analysis.net, 627.05);
    assert.ok(analysis.sentences.some((s) => s.includes("iCloud") && s.includes("0.99")));
    assert.ok(analysis.sentences.some((s) => s.includes("Adobe") && s.includes("54.99")));
    assert.ok(analysis.sentences.some((s) => /subscription/i.test(s)));
    assert.equal(installTotals(sheet, analysis), true);
    const audit = runAudit(sheet);
    assert.ok(audit.originC >= 26);
    assert.equal(addr(audit.originC, 0), "AA1");
    const auditLabel = [...sheet.cells.values()].find((cell) => cell.owner === "auditor" && cell.raw === "AUDIT");
    assert.ok(auditLabel);
    const userInAudit = [...sheet.cells.entries()].filter(([k, cell]) => {
      const c = Number(k.split(",")[0]);
      return c >= 26 && cell.owner === "user";
    });
    assert.equal(userInAudit.length, 0);
    const left = [...sheet.cells.entries()].find(([, cell]) => cell.owner === "auditor" && cell.raw.startsWith("+") && cell.raw.includes("-"));
    assert.ok(left);
    const [key] = left;
    const [c, r] = key.split(",").map(Number);
    near(sheet.valueAt(c, r).value as number, 627.05);
    const chart = [...sheet.cells.values()].some((cell) => cell.owner === "auditor" && cell.raw.includes("####"));
    assert.ok(chart);
    const visible = sheet.valueAt(3, 2);
    near(visible.value as number, 627.05);
  });

  it("does not overwrite a cell the user already took", () => {
    const sheet = new Sheet();
    sheet.loadTable(parseTable(HOUSEHOLD_CSV), true);
    sheet.setRaw(26, 0, "keep me");
    runAudit(sheet);
    assert.equal(sheet.stored(26, 0)?.raw, "keep me");
    assert.equal(sheet.stored(26, 0)?.owner, "user");
    assert.ok([...sheet.cells.values()].some((cell) => cell.owner === "auditor" && cell.raw === "AUDIT"));
  });

  it("treats a tight month as money that does not last", () => {
    const sheet = new Sheet();
    sheet.loadTable(parseTable(TIGHT_CSV), true);
    sheet.evaluate();
    const analysis = analyze(sheet);
    assert.ok(analysis.net < 0);
    near(analysis.balance ?? 0, 640);
    const joined = analysis.sentences.join(" ");
    assert.match(joined, /640\.00/);
    assert.match(joined, /does not cover/);
    assert.match(joined, /Car payment/);
  });

  it("groups a bank ledger and notices a repeated charge", () => {
    const sheet = new Sheet();
    sheet.loadTable(parseTable(LEDGER_CSV), true);
    sheet.evaluate();
    const analysis = analyze(sheet);
    assert.equal(analysis.mode, "ledger");
    const joined = analysis.sentences.join(" ");
    assert.match(joined, /Netflix is charged 2 times at 15\.99/);
    assert.match(joined, /Coffee is charged 3 times/);
    assert.match(joined, /iCloud/);
    const net = analysis.net;
    assert.ok(net > 0);
  });

  it("reads separate debit and credit columns", () => {
    const csv = "Date,Description,Debit,Credit\n2026-03-01,Paycheck,,2400\n2026-03-02,Rent,1400,\n2026-03-03,Netflix,15.99,\n2026-03-04,Spotify,11.99,\n";
    const sheet = new Sheet();
    sheet.loadTable(parseTable(csv), true);
    sheet.evaluate();
    const analysis = analyze(sheet);
    near(analysis.income, 2400);
    near(analysis.expenses, 1427.98);
    assert.ok(analysis.net < 1000);
  });
});

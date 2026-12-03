---
inclusion: always
---

# Structure

- `src/formula.ts` parses and evaluates formulas.
- `src/sheet.ts` stores cells, formats, undo, CSV load, and copy.
- `src/csv.ts` reads and writes delimited text.
- `src/auditor.ts` classifies the user's rows and writes the margin.
- `src/samples.ts` holds the household, tight-month, and ledger sheets.
- `src/app.ts` and `src/style.css` are the screen.
- `tests/engine.test.ts` covers formulas, CSV, and the auditor.
- `public/samples/` repeats the sample CSV files for dropping onto the sheet.

User cells and auditor cells share one grid. Auditor cells use `owner: "auditor"` and are cleared before each pass. A user cell in that region is left alone.

The margin starts at column AA, or two columns past the user's range when that is farther right. Visible totals (Income, Expenses, Left, or Net) are written only when the sheet has no user formulas yet and the columns beside the data are empty.

Keep `.kiro/` in git. Do not delete `LICENSE`.

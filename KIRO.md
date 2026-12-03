# How Kiro was used

Possessed Lotus was built from Kiro specs, steering, and hooks in `.kiro/`. Those files are the project contract. They are committed on purpose and are not gitignored.

## Specs

Two feature specs, each with requirements, design, and tasks:

- `.kiro/specs/worksheet/` covers entry, formulas, CSV, the slash menu, and the phosphor screen.
- `.kiro/specs/auditor/` covers reading the user's rows, writing past column Z, and leaving user cells alone.

Requirements are written as WHEN / THE SYSTEM SHALL so each one maps to a test or a visible behavior. The tasks in both `tasks.md` files are checked because the engine tests and the screen implement them. The household total of 627.05, the tight month's uncovered gap, and the ledger's repeated Netflix charge are the acceptance checks.

## Steering

- `product.md` keeps the app a worksheet first and keeps the unease in the numbers.
- `tech.md` fixes the stack: Vite, TypeScript, no backend, no third-party grid, no Lotus binaries.
- `structure.md` names the modules and the rule that auditor cells are a separate owner.
- `auditor-voice.md` loads when `src/auditor.ts` is the file in play. It requires every sentence to cite a figure from the sheet.

`AGENTS.md` is included as always-on steering for tools that read that file.

## Hooks

- `typecheck.json` runs `npx tsc --noEmit` after a TypeScript save.
- `auditor-voice.json` asks the agent to re-read the voice rules after `auditor.ts` changes.
- `test-on-stop.json` runs `npm test` at the end of a turn.
- `protect-license.json` runs `protect-license.mjs` before a write, delete, or shell tool. If the call would remove `LICENSE` or `.kiro`, the script denies it.

## What was not used

No Kiro power, MCP server, or agent crew was added. 123elf was not used: it is a port of Lotus 1-2-3 binaries. l123 is MIT and was not copied; this sheet has its own evaluator so the margin and the grid stay one program. Handsontable, Jspreadsheet, TuiCss, 98.css, and the CRT shaders in the reference list were not imported.

## Category

Resurrection and Costume Contest. The working sheet is the revival. The phosphor screen is the costume. The part that matters is the margin that talks about the budget on screen.

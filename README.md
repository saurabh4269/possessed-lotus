# Possessed Lotus

A phosphor worksheet. Type a budget, paste or drop a CSV, and the formulas calculate. The sheet also keeps notes past column Z about the figures you entered: a gap the balance does not cover, a charge that appears twice, a subscription small enough to leave in the total.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:5173/

`npm test` checks the formula engine, the CSV parser, and the auditor. `npm run build` typechecks and writes `dist/`.

## Use

The household sheet is already loaded. The cursor sits on Left, and the panel shows the formula. The line under the mode is a cell from past column Z.

- Type to replace a cell. Formulas start with `+`, `@`, or `=`.
- `@SUM(A1..A10)`, `@AVG`, `@MIN`, `@MAX`, `@COUNT`, `@ROUND(n,2)`, `@IF(test,a,b)`. `A1:A10` is the same range. A leading `'` forces a label.
- `/` opens the menu. F2 edits. F5 goes to an address. End, then an arrow, jumps to the next filled cell.
- Drop a CSV, paste one at A1, or use `/File Import`. Samples are under `public/samples/`. `/File Export` downloads CSV.
- `/Graph` draws the amounts. The same chart is written into the sheet.

## License

MIT. See [LICENSE](LICENSE).

IBM Plex Mono is loaded from `@fontsource/ibm-plex-mono` and remains under the SIL Open Font License, Version 1.1. Copyright 2017 IBM Corp. It is not part of the MIT grant.

This project does not include Lotus 1-2-3 code, binaries, or artwork. The formula engine and the screen are original.

## Kiro

Specs, steering, and hooks are in `.kiro/`. How they were used is in [KIRO.md](KIRO.md).

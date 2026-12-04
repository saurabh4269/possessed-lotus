# Possessed Lotus

A phosphor worksheet. Type a budget, paste or drop a CSV, and the formulas calculate. The sheet also keeps notes past column Z about the figures you entered: a gap the balance does not cover, a charge that appears twice, a subscription small enough to leave in the total.

## How Kiro built this

```mermaid
flowchart LR
  subgraph STEER["Steering .kiro/steering"]
    S1["product.md<br/>always"]
    S2["tech.md<br/>always"]
    S3["structure.md<br/>always"]
    S4["auditor-voice.md<br/>fileMatch src/auditor.ts"]
    S5["AGENTS.md<br/>always-on for other tools"]
  end
  subgraph SPECS["Specs .kiro/specs"]
    W1["worksheet/<br/>requirements.md"] --> W2["worksheet/<br/>design.md"] --> W3["worksheet/<br/>tasks.md"]
    A1["auditor/<br/>requirements.md"] --> A2["auditor/<br/>design.md"] --> A3["auditor/<br/>tasks.md"]
  end
  subgraph CODE["Code"]
    C1["src/formula.ts<br/>src/sheet.ts<br/>src/csv.ts<br/>src/app.ts"]
    C2["src/auditor.ts"]
    C3["tests/engine.test.ts"]
  end
  subgraph HOOKS["Hooks .kiro/hooks"]
    H1["typecheck.json<br/>PostFileSave *.ts<br/>npx tsc --noEmit"]
    H2["auditor-voice.json<br/>PostFileSave auditor.ts<br/>agent re-checks voice"]
    H3["test-on-stop.json<br/>Stop<br/>npm test"]
    H4["protect-license.json<br/>PreToolUse<br/>protect-license.mjs"]
  end
  S1 --> SPECS
  S2 --> SPECS
  S3 --> SPECS
  W3 --> C1
  A3 --> C2
  S4 --> C2
  C1 --> H1
  C2 --> H1
  C2 --> H2
  H3 --> C3
  H4 -->|"denies deleting LICENSE or .kiro"| CODE
```

- Specs: [`.kiro/specs/worksheet/`](.kiro/specs/worksheet/) and [`.kiro/specs/auditor/`](.kiro/specs/auditor/), each with requirements, design, and checked tasks.
- Steering: [`.kiro/steering/`](.kiro/steering/), where [`auditor-voice.md`](.kiro/steering/auditor-voice.md) loads only when `src/auditor.ts` is in play.
- Hooks: [`.kiro/hooks/`](.kiro/hooks/): typecheck on save, voice check on `auditor.ts`, `npm test` on Stop, and a PreToolUse guard for `LICENSE` and `.kiro`.
- How it was used: [KIRO.md](KIRO.md).

## Architecture

```mermaid
flowchart TD
  subgraph BROWSER["Browser, Vite + TypeScript, no backend"]
    MAIN["src/main.ts<br/>entry, IBM Plex Mono, style.css"] --> APP["src/app.ts<br/>phosphor screen, slash menu, graph,<br/>keys, drop and paste"]
    APP --> SHEET["src/sheet.ts<br/>Sheet: sparse cells, formats, undo, copy"]
    SHEET --> FORMULA["src/formula.ts<br/>parse and evaluate, cycle stack"]
    APP --> CSV["src/csv.ts<br/>parseTable, toCSV"]
    APP --> AUD["src/auditor.ts<br/>analyze, runAudit, installTotals"]
    AUD -->|"writes owner: auditor cells past column Z"| SHEET
    APP --> SAMPLES["src/samples.ts<br/>household, tight-month, ledger"]
    SHEET --> ADDR["src/addr.ts and src/format.ts"]
    FORMULA --> ADDR
  end
  USER["User: typing, CSV drop or paste"] --> APP
  FILES["public/samples/*.csv"] -.->|"dropped onto the sheet"| APP
  APP <-->|"save and restore"| LS[("localStorage")]
  APP -->|"/File Export"| DL["CSV download"]
```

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

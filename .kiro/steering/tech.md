---
inclusion: always
---

# Stack

The app is a Vite + TypeScript page with no backend. The formula engine, CSV parser, auditor, and screen are local modules. Persistence is `localStorage`. There is no API key and no hosted service.

Formulas accept Lotus syntax (`@SUM(A1..A10)`, `+A1-B1`) and a leading `=`. Ranges accept `..` and `:`. Evaluation is recursive with a cycle stack. Empty cells count as zero in arithmetic and are skipped by `@SUM`, `@COUNT`, and `@AVERAGE`.

Do not import Handsontable, Jspreadsheet, 123elf, or l123. 123elf wraps Lotus 1-2-3 binaries and is not usable here. l123 is MIT, and this sheet still keeps its own engine so the auditor and the grid stay one program. Do not copy Lotus fonts, logos, or disk images.

IBM Plex Mono is loaded from `@fontsource/ibm-plex-mono` and stays under the SIL Open Font License. It is not covered by this repo's MIT license.

Run `npm test` for the engine and `npm run dev` for the screen. Do not add a deploy config.

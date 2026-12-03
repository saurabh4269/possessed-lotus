# Design: Worksheet

## Architecture

The page is one Vite app. `Sheet` is a sparse map of cells. `interpret` classifies raw text. `evalAst` walks the formula with a stack of addresses so a loop becomes `CIRC`. The screen renders only the visible rows and columns.

```mermaid
flowchart LR
  input[Typing, paste, or CSV] --> sheet[Sheet]
  sheet --> eval[Evaluate formulas]
  eval --> audit[Auditor]
  audit --> sheet
  sheet --> screen[Phosphor screen]
```

## Formula language

Precedence is exponent, then multiply and divide, then add and subtract, then concatenation, then comparison. Comparisons return 1 or 0. `@IF` evaluates only the chosen branch. `@SUM` and `@AVERAGE` skip text and blanks. A direct reference to a blank cell is zero. Copying a range rewrites the AST by the column and row delta.

## Screen

The bezel and the green text are the costume. The control panel shows the address, the raw entry, the value, and the mode. The menu is the Lotus slash menu: Worksheet, Range, Copy, Move, File, Graph, System, Quit. Graph draws an ASCII bar chart of the amounts the auditor already grouped. Keys are listened for on the document so a click on the bezel does not swallow them.

## Data

Samples live in `src/samples.ts` and are repeated under `public/samples/` for a file drop. Export writes the raw cells, not a second invented format. Undo stores the previous cell for user edits and does not record auditor writes.

## Testing

`tests/engine.test.ts` loads the samples through the same CSV parser as the screen and checks totals, errors, and shifted references.

# Implementation Plan: Worksheet

- [x] 1. Parse and evaluate formulas
  - Accept `+`, `@`, and `=`, both range separators, and the core function set
  - Show `ERR` and `CIRC`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_

- [x] 2. Store a sparse sheet
  - Formats, undo, copy with relative adjustment, and CSV load
  - _Requirements: 2.1, 2.2, 2.3, 2.5, 3.5, 3.6_

- [x] 3. Draw the phosphor screen
  - Boot, panel, grid, slash menu, graph, help, drop, and paste
  - Open the household sample on the Left total
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.7_

- [x] 4. Cover the engine with tests
  - Arithmetic, ranges, cycles, CSV quotes, and the sample totals
  - _Requirements: 1.2, 2.3_

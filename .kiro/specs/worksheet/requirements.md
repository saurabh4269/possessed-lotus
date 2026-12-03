# Requirements: Worksheet

## Introduction

Possessed Lotus opens as a phosphor worksheet. The person can enter a budget, paste or drop a CSV, and calculate with formulas before noticing that the sheet has written past column Z.

## Requirements

### Requirement 1: Enter values and formulas

**User Story:** As a person keeping a budget, I want to type labels, numbers, and formulas, so that the sheet calculates the totals I asked for.

#### Acceptance Criteria

1. WHEN a cell starts with `+`, `@`, or `=`, THE SYSTEM SHALL evaluate it as a formula.
2. WHEN a formula uses `@SUM`, `@AVG` or `@AVERAGE`, `@MIN`, `@MAX`, `@COUNT`, `@ROUND`, or `@IF`, THE SYSTEM SHALL return the numeric or text result.
3. WHEN a range is written `A1..A10` or `A1:A10`, THE SYSTEM SHALL treat both as the same inclusive range.
4. WHEN a formula divides by zero, THE SYSTEM SHALL show `ERR`.
5. WHEN a formula refers to itself through other cells, THE SYSTEM SHALL show `CIRC`.
6. WHEN a value is typed as `15%` or `(1,234.50)`, THE SYSTEM SHALL store the corresponding number.
7. WHEN a leading apostrophe is typed, THE SYSTEM SHALL store the rest as a label.

### Requirement 2: Bring in a CSV

**User Story:** As a person with a budget in a file, I want to drop, paste, or import it, so that I do not retype it.

#### Acceptance Criteria

1. WHEN a CSV file is dropped or imported, THE SYSTEM SHALL replace the sheet with that table.
2. WHEN a multi-row paste starts at A1, THE SYSTEM SHALL load it as the sheet.
3. WHEN a CSV uses commas, semicolons, or tabs, and quotes contain commas, THE SYSTEM SHALL preserve the cells.
4. WHEN the imported sheet has no formulas and empty columns beside the data, THE SYSTEM SHALL add Income, Expenses, and Left, or a signed Net, as formulas.
5. WHEN File Export is used, THE SYSTEM SHALL download CSV that keeps labels and formula text.

### Requirement 3: Operate the sheet

**User Story:** As a person at the keyboard, I want the usual sheet controls, so that I can move, edit, copy, and format without a manual.

#### Acceptance Criteria

1. WHEN an arrow, Enter, or Tab is pressed, THE SYSTEM SHALL move the cursor.
2. WHEN `/` is pressed, THE SYSTEM SHALL open the menu.
3. WHEN F2 is pressed, THE SYSTEM SHALL edit the current cell, and F5 SHALL ask for an address.
4. WHEN End and then an arrow is pressed, THE SYSTEM SHALL jump to the next filled cell in that direction.
5. WHEN a selection is copied to another cell, THE SYSTEM SHALL adjust relative references and keep absolute ones.
6. WHEN the worksheet is reloaded after an edit, THE SYSTEM SHALL restore the user's cells from local storage.
7. WHEN the screen first loads and nothing has been saved, THE SYSTEM SHALL open the household sample with the Left total selected.

# Design: Auditor

## Pass

`runAudit` evaluates user formulas, classifies rows, clears auditor-owned cells, writes the margin, and evaluates again so the margin formulas resolve.

Classification picks a label column by text that is not a date, and an amount column by header or by how many typed numbers it holds. Rows labeled Total, Income, Expenses, or Left are not detail lines. Words such as paycheck mark income. Checking and savings are a balance, not a bill, unless the sheet is a signed ledger.

Debit and credit columns become `credit - debit`. A date column, or repeated descriptions, marks a ledger. In a ledger the net is the sum of the signed amounts.

## What gets written

Column AA holds labels, notes, and the bar chart. The next column holds Income, Expenses, and Left as formulas such as `+B2` and `@SUM(B3..B14)`. Notes are at most eight sentences, ordered by how directly they describe a problem in the figures. Each sentence is regenerated from the current values, so an edit changes the words and the totals together.

The bar chart is text: a 14-character label, a 24-character bar of `#` and `.`, and the percent. It is rewritten on every pass from the same totals.

## Voice

Sentences name a label and a number from the sheet. They do not describe a haunting. The only framing lines are `AUDIT` and `figures added during calculation`.

## Tests

The household sample must mention iCloud's 0.99 and the repeated Adobe amount, and the Left formula in the margin must equal 627.05. The tight month must mention the 640 balance and that it does not cover the gap. The ledger must mention Netflix charged twice. A user cell at AA1 must survive the pass.

---
inclusion: fileMatch
fileMatchPattern: "src/auditor.ts"
---

# Auditor voice

Every sentence names a figure that is on the sheet: an amount, a count, a percent, or a label the user typed. If a sentence would still make sense on a different budget, rewrite it.

Prefer the specific case in this order: the month does not cover itself, a balance that loses to the gap, the same charge twice, two labels that are the same amount, a very small subscription, the subscription total, rent against income, a debt whose principal is missing.

Use the dry voice of a ledger. Do not say ghost, spirit, haunted, demon, blood, curse, or scream. The header may say `AUDIT` and `figures added during calculation`. That is the only frame. The notes are about the numbers.

Do not overwrite `owner: "user"`. Do not invent income or expenses that the classifier did not find. Format money with two decimals.

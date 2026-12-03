# Requirements: Auditor

## Introduction

After the sheet calculates, it writes an audit beside the user's work. The notes quote the user's labels and amounts. They are ordinary cells, including formulas that point back at the budget.

## Requirements

### Requirement 1: Read the sheet the user actually entered

**User Story:** As a person who pasted a budget, I want the margin to describe my rows, so that the note changes when the numbers change.

#### Acceptance Criteria

1. WHEN the sheet has at least three detail rows, THE SYSTEM SHALL classify income, expenses, and a cash balance from the labels and signs.
2. WHEN amounts are negative and positive, as in a bank export, THE SYSTEM SHALL treat positive amounts as income and negative amounts as outflow.
3. WHEN separate Debit and Credit columns exist, THE SYSTEM SHALL combine them into one signed amount per row.
4. WHEN the same expense label appears more than once, or two labels are nearly the same amount, THE SYSTEM SHALL say so with those amounts.
5. WHEN a subscription is under 5, or several subscriptions have no end, THE SYSTEM SHALL name them and the total.
6. WHEN expenses exceed income, THE SYSTEM SHALL state the gap, and WHEN a checking or savings balance is present, THE SYSTEM SHALL say whether it covers the gap.
7. WHEN the user edits a source number, THE SYSTEM SHALL recalculate the audit formulas and rewrite the sentences from the new values.

### Requirement 2: Stay off the page the user is typing on

**User Story:** As a person editing a budget, I want my cells left alone, so that the notes do not destroy what I typed.

#### Acceptance Criteria

1. WHEN the audit is written, THE SYSTEM SHALL start at column AA or two columns past the user range, whichever is farther right.
2. WHEN a cell in that region is owned by the user, THE SYSTEM SHALL skip it.
3. WHEN the audit rewrites, THE SYSTEM SHALL remove only cells it owns.
4. THE SYSTEM SHALL show the latest note and its address on the panel, and selecting that address SHALL move the cursor there.
5. WHEN there are enough expenses, THE SYSTEM SHALL draw a share-of-outflow bar chart in the audit columns from those amounts.

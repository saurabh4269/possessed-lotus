export const HOUSEHOLD_CSV = `Item,Amount
Paycheck,4200
Rent,1680
Groceries,540
Netflix,15.99
Spotify,11.99
iCloud,0.99
Gym,49
Adobe,54.99
Adobe Cloud,54.99
Dining,380
Insurance,210
Student loan,310
Misc,265
`;

export const TIGHT_CSV = `Item,Amount
Paycheck,2800
Rent,1750
Groceries,620
Car payment,410
Insurance,180
Netflix,15.99
Hulu,17.99
Spotify,11.99
Gym,55
Dining,340
Phone,90
Student loan,280
Checking,640
`;

export const LEDGER_CSV = `Date,Description,Amount
2026-03-01,Paycheck,2400
2026-03-03,Rent,-1400
2026-03-04,Netflix,-15.99
2026-03-04,Netflix,-15.99
2026-03-06,Coffee,-4.75
2026-03-07,Coffee,-5.10
2026-03-08,Coffee,-4.50
2026-03-11,Groceries,-86.20
2026-03-15,Paycheck,2400
2026-03-18,Spotify,-11.99
2026-03-20,Groceries,-74.10
2026-03-22,Dining,-62.00
2026-03-25,iCloud,-0.99
2026-03-28,Gym,-42.00
`;

export const SAMPLES = [
  { id: "household", name: "HOUSEHOLD.WK1", title: "Household", csv: HOUSEHOLD_CSV },
  { id: "tight", name: "TIGHT.WK1", title: "Tight month", csv: TIGHT_CSV },
  { id: "ledger", name: "LEDGER.WK1", title: "Ledger", csv: LEDGER_CSV },
] as const;

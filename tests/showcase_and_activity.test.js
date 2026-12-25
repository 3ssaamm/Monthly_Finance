const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { extractRecentTransactions } = require("../src/Config");
const E = require("../showcase/engine");

let count = 0;
function check(fn) {
  fn();
  count++;
}

// 1. Personal PWA backend helper: extractRecentTransactions
const sampleRows = [
  ["1", "2026-11-29", "2026-11", "Expense", "Food", 150, "Cash", "Old month coffee", ""],
  ["2", "2026-12-02", "2026-12", "Income", "Salary / Income", 22000, "Bank / InstaPay", "December salary", "Payroll"],
  ["3", "2026-12-05", "2026-12", "Expense", "Food", 85.5, "Cash", "Lunch", ""],
  ["4", "2026-12-05", "2026-12", "Expense", "Transportation", 45, "Cash", "Metro", "Second entry same day"],
  ["5", "", "2026-12", "Expense", "Food", 99, "Cash", "Empty date row", ""],
  ["6", "2026-12-06", "2026-12", "Expense", "Personal", 0, "Cash", "Zero amount row", ""],
  ["7", "2026-12-08", "2026-12", "CC Cash Advance", "Transfer", 1200, "Bank / InstaPay", "Advance", "Note"]
];

const recentDec = extractRecentTransactions(sampleRows, "2026-12", 10);
check(() => assert.strictEqual(recentDec.length, 4));
check(() => assert.strictEqual(recentDec[0].date, "2026-12-08"));
check(() => assert.strictEqual(recentDec[0].type, "CC Cash Advance"));
check(() => assert.strictEqual(recentDec[1].details, "Metro")); // newer row index on same date first
check(() => assert.strictEqual(recentDec[2].details, "Lunch"));
check(() => assert.strictEqual(recentDec[3].details, "December salary"));

const limited = extractRecentTransactions(sampleRows, "2026-12", 2);
check(() => assert.strictEqual(limited.length, 2));
check(() => assert.strictEqual(limited[0].details, "Advance"));

// Date object fallback & missing monthKey fallback
const objRows = [
  ["1", new Date(Date.UTC(2026, 11, 10, 12, 0, 0)), "", "Expense", "Food", 100.25, "Cash", "Date object tx", ""]
];
const recentObj = extractRecentTransactions(objRows, "2026-12", 5);
check(() => assert.strictEqual(recentObj.length, 1));
check(() => assert.strictEqual(recentObj[0].date, "2026-12-10"));
check(() => assert.strictEqual(recentObj[0].amount, 100.25));

// 2. Showcase engine: math parser (no eval)
check(() => assert.strictEqual(E.evalSimpleMathExpr("48+24.50"), 72.5));
check(() => assert.strictEqual(E.evalSimpleMathExpr("=120*1.1"), 132));
check(() => assert.strictEqual(E.evalSimpleMathExpr("$1,250.45"), 1250.45));
check(() => assert.strictEqual(E.evalSimpleMathExpr("-(40+15)"), -55));
check(() => assert.ok(Number.isNaN(E.evalSimpleMathExpr("alert(1)"))));
check(() => assert.ok(Number.isNaN(E.evalSimpleMathExpr("10/0"))));

// 3. Showcase engine: double-entry wallet balance & CC Cash Advance zero-spend invariant
const w = E.computeWalletBalances({
  bankAnchor: 1000,
  cashAnchor: 200,
  transactions: [
    { type: "Income", wallet: "Checking", amount: 3000 },
    { type: "Expense", wallet: "Checking", amount: 500 },
    { type: "Expense", wallet: "Shared Card", amount: 300 },
    { type: "Cash Withdrawal", wallet: "Checking", amount: 150 },
    { type: "CC Cash Advance", wallet: "Checking", amount: 400 },
    { type: "CC Bill Payment", wallet: "Checking", amount: 250 }
  ],
  loans: [
    { direction: "Lent / Paid for Them", wallet: "Checking", amount: 100 },
    { direction: "Repaid to Me", wallet: "Cash", amount: 50 }
  ],
  investments: [
    { action: "Deposit", wallet: "Checking", amount: 200 },
    { action: "Withdrawal", wallet: "Checking", amount: 50 }
  ]
});
// Checking: 1000 + 3000 - 500 - 150 + 400 - 250 - 100 - 200 + 50 = 3250
// Cash: 200 + 150 + 50 = 400
check(() => assert.strictEqual(w.expectedBank, 3250));
check(() => assert.strictEqual(w.expectedCash, 400));

const advSum = E.computeMonthlySummary([
  { date: "2026-12-18", monthKey: "2026-12", type: "CC Cash Advance", category: "Transfer", wallet: "Checking", amount: 400 }
], "2026-12");
check(() => assert.strictEqual(advSum.totalIncome, 0));
check(() => assert.strictEqual(advSum.totalSpend, 0));
check(() => assert.deepStrictEqual(advSum.spentByCategory, {}));

// 4. Anchor reconciliation yields exact $0 variance
const newAnchor = E.computeCalibratedAnchor(1000, 3250, 3235.75);
check(() => assert.strictEqual(newAnchor, 985.75));
check(() => assert.strictEqual(E.round2(newAnchor + (3250 - 1000)), 3235.75));

// 5. Savings Circle early payout Net Worth conservation invariant
const baseState = E.createDefaultDemoState();
function calcNetWorth(s) {
  const wb = E.computeWalletBalances({
    bankAnchor: s.bankAnchor,
    cashAnchor: s.cashAnchor,
    transactions: s.transactions,
    loans: s.loans,
    investments: s.investments
  });
  const pf = E.computePortfolioSummary(s.assets, s.investments);
  const ls = E.computeLoanSummary(s.loans);
  const sum = E.computeMonthlySummary(s.transactions, s.activeMonthKey);
  const card = E.computeEffectiveCardDue({
    activeMonthKey: s.activeMonthKey,
    cardActiveCycleMonth: s.card.activeCycleMonth,
    cardPaymentStatus: s.card.paymentStatus,
    cardActiveShareDue: s.card.activeShareDue,
    cardNextForecast: s.card.nextForecast,
    ccPaidThisMonth: sum.ccBillPaid,
    forceForecast: s.card.forceForecast
  });
  return E.round2(wb.expectedBank + wb.expectedCash + pf.totalMarketValue + ls.totalOwed - card.amountDue);
}
const nwBefore = calcNetWorth(baseState);
const afterPayout = JSON.parse(JSON.stringify(baseState));
afterPayout.investments.push({
  id: "inv-test",
  date: "2026-12-18",
  asset: "Savings Circle",
  action: "Withdrawal",
  amount: 2000,
  wallet: "Checking",
  notes: "Early turn"
});
const nwAfter = calcNetWorth(afterPayout);
const circleAfter = E.computePortfolioSummary(afterPayout.assets, afterPayout.investments).rows.find(r => r.isSavingsCircle);
check(() => assert.strictEqual(nwAfter, nwBefore));
check(() => assert.strictEqual(circleAfter.marketValue, -1250)); // 750 paid in - 2000 received
check(() => assert.strictEqual(circleAfter.status, "Remaining to Pay"));

// 6. Card forecast fallback & recurring bill matching
const fc = E.computeEffectiveCardDue({
  activeMonthKey: "2026-12",
  cardActiveCycleMonth: "2026-11",
  cardPaymentStatus: "Pending",
  cardActiveShareDue: 780,
  cardNextForecast: 925.5,
  ccPaidThisMonth: 125.5,
  forceForecast: true
});
check(() => assert.strictEqual(fc.isForecast, true));
check(() => assert.strictEqual(fc.amountDue, 800));

const rec = E.computeRecurringStatuses(baseState.recurring, baseState.transactions, "2026-12", 18);
const rentBill = rec.find(r => r.keyword === "rent");
const streamBill = rec.find(r => r.keyword === "stream");
check(() => assert.strictEqual(rentBill.status, "Paid"));
check(() => assert.strictEqual(streamBill.status, "Upcoming"));

// 7. Default demo state sanity & yearly rollup
const rollup = E.computeYearlyRollup(baseState.archiveMonths, baseState.transactions);
check(() => assert.strictEqual(rollup.months.length, 6)); // Jul..Dec 2026
check(() => assert.ok(rollup.totals.totalIncome > rollup.totals.totalExpenses));

// 8. Budget pace evaluation
const bStats = E.evaluateBudgetStatuses(
  [{ category: "Dining", budget: 500, warnPct: 0.8 }],
  { Dining: 420 },
  0.5,
  0.15
);
check(() => assert.strictEqual(bStats[0].status, "Near Limit"));
check(() => assert.strictEqual(bStats[0].shouldWarn80, true));

// 9. Strict PII & template audit on showcase/
const showcaseDir = path.resolve(__dirname, "..", "showcase");
const files = fs.readdirSync(showcaseDir);
const forbidden = [
  "muhammad.essam811",
  "midoessam704",
  "1fW72r2bv",
  "1MLFFa0",
  "Abdo",
  "Mido",
  "Thndr",
  "Gam3eya",
  "NBE Credit",
  "InstaPay",
  "Vodafone",
  "16584.16",
  "23066",
  "<?"
];
check(() => assert.ok(files.includes("index.html")));
check(() => assert.ok(files.includes("engine.js")));
check(() => assert.ok(files.includes("app.js")));
check(() => assert.ok(files.includes("styles.css")));

for (const file of files) {
  const body = fs.readFileSync(path.join(showcaseDir, file), "utf8");
  for (const term of forbidden) {
    check(() => assert.strictEqual(
      body.toLowerCase().indexOf(term.toLowerCase()),
      -1,
      `Forbidden personal term "${term}" leaked in showcase/${file}`
    ));
  }
}

console.log(`${count} assertions passed (recentTransactions, showcase engine, invariants & PII audit).`);

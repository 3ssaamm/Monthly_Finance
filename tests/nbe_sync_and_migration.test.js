const assert = require("assert");
const { categorizeDescription, formatMonthYear, formatHumanDate } = require("../src/Config");
const { parseNbeActiveBillGrid, buildMidoNbeSyncRows } = require("../src/SyncNBE");
const { normalizeLegacyExpenseRow, normalizeLegacyAbdoRow } = require("../src/Migration");

// 1. Auto-categorization
assert.strictEqual(categorizeDescription("BUFFALO BURGER ALEX"), "Food");
assert.strictEqual(categorizeDescription("FAWRY*CAVALLI CAFE"), "Entertainment");
assert.strictEqual(categorizeDescription("AMAZON EG PRIME"), "Entertainment");
assert.strictEqual(categorizeDescription("GYM MEMBERSHIP"), "Personal");
assert.strictEqual(categorizeDescription("WE-FBB-Pre Giza"), "Family");
assert.strictEqual(categorizeDescription("UBER DOWNTOWN"), "Transportation");

// 2. Legacy expense row normalization (negative -> Reimbursement, Credit tag -> NBE Credit Card)
const reimb = normalizeLegacyExpenseRow(["18", "Entertainment", "=-(800+230)", "2026-11-15", "Gehad & Basmala"], "2026-11", 18);
assert.strictEqual(reimb.type, "Reimbursement");
assert.strictEqual(reimb.amount, 1030);
assert.strictEqual(reimb.sourceId, "MIG-2026-11-018");

const ccExp = normalizeLegacyExpenseRow(["29", "Entertainment", "2929", "2026-10-27", "Out Credit"], "2026-10", 29);
assert.strictEqual(ccExp.type, "Expense");
assert.strictEqual(ccExp.wallet, "NBE Credit Card");

// 3. Abdo ledger normalization & skipping unlabeled CC scratchpad rows
assert.strictEqual(normalizeLegacyAbdoRow(["1", 20168.64, "Credit", "", ""], 1).direction, "Lent / Paid for Them");
assert.strictEqual(normalizeLegacyAbdoRow(["2", 2500, "Debit", "2026-09-28", "Rest"], 2).direction, "Repaid to Me");
assert.strictEqual(normalizeLegacyAbdoRow(["14", 7000, "", "", "Paid for Credit Card"], 14), null);

// 4. NBE Active Bill parsing & 2026-11 sync cutover guard
const activeGrid = [
  ["Statement Date:", "2026-10-31", "Bank Closing Bill:", "32,618.95"],
  ["Payment Due Date:", "November 27, 2026", "Family Shares Total:", "32,619.44"],
  ["Active Billing Cycle:", "November 2026", "", "", "", "", "Payment Status:", "Pending Payment"],
  ["1", "Abdo", "—", "1,110.86", "—", "—", "—", "1,110.86"],
  ["6", "Mido", "6,945.89", "1,484.61", "—", "307.93", "9.27", "8,729.16"]
];
const forecastGrid = [
  [], [], [],
  ["Family Member", "November 2026\n(Active)", "December 2026\n(Forecast)"],
  ["Mido", "8,729.16", "8,339.77"]
];
const parsed = parseNbeActiveBillGrid(activeGrid, forecastGrid);
assert.strictEqual(parsed.midoShareDue, 8729.16);
assert.strictEqual(parsed.midoNextForecast, 8339.77);
assert.strictEqual(parsed.familyPendingShares, 1110.86);

const dateObjGrid = [
  ["Statement Date:", new Date(Date.UTC(2026, 9, 31, 12, 0, 0)), "Bank Closing Bill:", 32618.95],
  ["Payment Due Date:", new Date(Date.UTC(2026, 10, 27, 12, 0, 0)), "Family Shares Total:", 32619.44],
  ["Active Billing Cycle:", new Date(Date.UTC(2026, 10, 1, 12, 0, 0)), "", "", "", "", "Payment Status:", "⏳ Pending Payment"]
];
const parsedDateObjs = parseNbeActiveBillGrid(dateObjGrid, []);
assert.strictEqual(parsedDateObjs.activeCycle, "November 2026");
assert.strictEqual(parsedDateObjs.paymentDueDate, "Nov 27, 2026");
assert.strictEqual(parsedDateObjs.statementDate, "2026-10-31");
assert.strictEqual(formatMonthYear("November 2026"), "November 2026");
assert.strictEqual(formatMonthYear("Sun Nov 01 2026 00:00:00 GMT+0200 (Eastern European Standard Time)"), "November 2026");
assert.strictEqual(formatHumanDate("Fri Nov 27 2026 00:00:00 GMT+0200 (Eastern European Standard Time)"), "Nov 27, 2026");

const synced = buildMidoNbeSyncRows({
  txRows: [
    ["#", "Date", "Desc", "Payer", "Amount", "", "_Row_ID"],
    ["1", "2026-10-15", "Old Oct Coffee", "Mido", 50, "", "T-00100"], // Before 2026-11 -> skipped!
    ["2", "2026-11-12", "Buffalo Burger", "Mido", 450, "", "T-00350"],
    ["3", "2026-11-13", "Already Synced", "Mido", 100, "", "T-00351"],
    ["4", "2026-11-14", "Mai Uber", "Mai", 90, "", "T-00352"]
  ],
  instRows: [],
  existingSourceIds: new Set(["NBE-TX-T-00351"]),
  syncStartMonth: "2026-11",
  activeCycleMonthKey: "2026-11"
});
assert.strictEqual(synced.length, 1);
assert.strictEqual(synced[0].sourceId, "NBE-TX-T-00350");
assert.strictEqual(synced[0].category, "Food");
assert.strictEqual(synced[0].wallet, "NBE Credit Card");

// 5. Regression test: Date object / serial NBE Sync Start Month still syncs current-month items
const syncedWithDateStart = buildMidoNbeSyncRows({
  txRows: [
    ["#", "Date", "Desc", "Payer", "Amount", "", "_Row_ID"],
    ["376", "Thursday, November 26, 2026", "Amazon (coffee)", "Mido", 206.99, "", "T-00378"]
  ],
  instRows: [],
  existingSourceIds: new Set(),
  syncStartMonth: new Date(Date.UTC(2026, 10, 1, 12, 0, 0)),
  activeCycleMonthKey: "2026-11"
});
assert.strictEqual(syncedWithDateStart.length, 1);
assert.strictEqual(syncedWithDateStart[0].sourceId, "NBE-TX-T-00378");
assert.strictEqual(syncedWithDateStart[0].category, "Food");
assert.strictEqual(syncedWithDateStart[0].amount, 206.99);
assert.strictEqual(syncedWithDateStart[0].wallet, "NBE Credit Card");

const syncedWithSerialStart = buildMidoNbeSyncRows({
  txRows: [
    ["#", "Date", "Desc", "Payer", "Amount", "", "_Row_ID"],
    ["376", "Thursday, November 26, 2026", "Amazon (coffee)", "Mido", 206.99, "", "T-00378"],
    ["377", "Thursday, December 24, 2026", "Cash Advance to Bank", "Mido", 3000, "", "T-00379"]
  ],
  instRows: [],
  existingSourceIds: new Set(),
  syncStartMonth: 46327,
  activeCycleMonthKey: "2026-12"
});
assert.strictEqual(syncedWithSerialStart.length, 1);
assert.strictEqual(syncedWithSerialStart[0].sourceId, "NBE-TX-T-00378");

console.log("30 assertions passed (NBE sync & migration).");

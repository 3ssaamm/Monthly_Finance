/**
 * Formula-First Workbook Builder & Formatter for Personal Financials.
 * Builds all 8 sheets idempotently without wiping existing user ledger rows.
 */

function getOrCreateSheet_(ss, name) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  return sh;
}

function buildAllSheets(optSs) {
  const ss = optSs || SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetLocale("en_US");
  ss.setSpreadsheetTimeZone(PF_CONFIG.TIMEZONE);

  const archive = getOrCreateSheet_(ss, PF_CONFIG.SHEETS.ARCHIVE);
  const nbeCache = getOrCreateSheet_(ss, PF_CONFIG.SHEETS.NBE_CACHE);
  const budgets = getOrCreateSheet_(ss, PF_CONFIG.SHEETS.BUDGETS);
  const tx = getOrCreateSheet_(ss, PF_CONFIG.SHEETS.TRANSACTIONS);
  const loans = getOrCreateSheet_(ss, PF_CONFIG.SHEETS.LOANS);
  const inv = getOrCreateSheet_(ss, PF_CONFIG.SHEETS.INVESTMENTS);
  const dash = getOrCreateSheet_(ss, PF_CONFIG.SHEETS.DASHBOARD);
  const yearly = getOrCreateSheet_(ss, PF_CONFIG.SHEETS.YEARLY);

  setupArchiveSheet_(archive);
  setupNbeCacheSheet_(nbeCache);
  setupBudgetsSheet_(budgets);
  setupTransactionsSheet_(tx);
  setupLoansSheet_(loans);
  setupInvestmentsSheet_(inv);
  setupDashboardSheet_(dash);
  setupYearlySheet_(yearly);

  const defaultSheet = ss.getSheetByName("Sheet1");
  if (defaultSheet && ss.getSheets().length > 1) {
    ss.deleteSheet(defaultSheet);
  }

  // Order visible tabs cleanly, then hide system sheets
  const order = [
    PF_CONFIG.SHEETS.DASHBOARD,
    PF_CONFIG.SHEETS.TRANSACTIONS,
    PF_CONFIG.SHEETS.LOANS,
    PF_CONFIG.SHEETS.INVESTMENTS,
    PF_CONFIG.SHEETS.BUDGETS,
    PF_CONFIG.SHEETS.YEARLY,
    PF_CONFIG.SHEETS.NBE_CACHE,
    PF_CONFIG.SHEETS.ARCHIVE
  ];
  order.forEach((name, idx) => {
    const s = ss.getSheetByName(name);
    if (s) {
      ss.setActiveSheet(s);
      ss.moveActiveSheet(idx + 1);
    }
  });
  nbeCache.hideSheet();
  archive.hideSheet();
  ss.setActiveSheet(dash);
  return ss;
}

function setupArchiveSheet_(sheet) {
  if (sheet.getLastRow() >= 4) return;
  sheet.clear();
  sheet.getRange("A1:B4").setValues([
    ["Anchor Key", "Amount (EGP)"],
    ["Opening Bank Balance (Pre-Ledger Anchor)", 0],
    ["Opening Cash Balance (Pre-Ledger Anchor)", 0],
    ["Last Updated", Utilities.formatDate(new Date(), PF_CONFIG.TIMEZONE, "yyyy-MM-dd HH:mm")]
  ]);
  sheet.getRange("A1:B1").setFontWeight("bold").setBackground(PF_CONFIG.COLORS.HEADER);
  sheet.getRange("B2:B3").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);

  sheet.getRange("A6:H6").setValues([
    ["MonthKey", "Year", "Month", "Income", "Savings", "Debt", "Expenses", "Notes"]
  ]).setFontWeight("bold").setBackground(PF_CONFIG.COLORS.HEADER);
}

function setupNbeCacheSheet_(sheet) {
  if (sheet.getLastRow() >= 10) return;
  sheet.clear();
  sheet.getRange("A1:B10").setValues([
    ["Metric", "Value"],
    ["Active Billing Cycle", "—"],
    ["Statement Date", "—"],
    ["Payment Due Date", "—"],
    ["Payment Status", "—"],
    ["Bank Closing Bill", 0],
    ["Mido Active Share Due", 0],
    ["Mido Next Month Forecast", 0],
    ["Family Shares Excl Mido", 0],
    ["Last Synced At", "Never"]
  ]);
  sheet.getRange("A1:B1").setFontWeight("bold").setBackground(PF_CONFIG.COLORS.HEADER);
  sheet.getRange("B6:B9").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
}

function setupBudgetsSheet_(sheet) {
  if (sheet.getLastRow() >= 23) return;
  sheet.clear();
  const C = PF_CONFIG.COLORS;

  sheet.getRange("A1:I1").merge()
    .setValue("🎯 Personal Financials — Category Budgets, Recurring Bills & Auto-Rules")
    .setFontWeight("bold").setFontSize(13).setBackground(C.PRIMARY).setFontColor("#ffffff");
  sheet.getRange("A2:I2").merge()
    .setValue("Edit yellow cells to customize monthly category caps, 80% warning thresholds, and automatic NBE categorization rules.")
    .setFontStyle("italic").setFontSize(9).setFontColor(C.TEXT_MUTED);

  sheet.getRange("A3:E3").merge().setValue("📊 Monthly Category Budgets & Alert Thresholds")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY_LIGHT);
  sheet.getRange("G3:I3").merge().setValue("⚙️ General Settings & Alert Target")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY_LIGHT);

  sheet.getRange("A4:E4").setValues([["Category", "Monthly Budget (EGP)", "Warning %", "Email Alerts", "Notes"]])
    .setFontWeight("bold").setBackground(C.HEADER);
  sheet.getRange("G4:I4").setValues([["Setting", "Value", "Description"]])
    .setFontWeight("bold").setBackground(C.HEADER);

  const bRows = PF_CONFIG.DEFAULT_BUDGETS.map(b => [b.category, b.budget, b.warnPct, b.emailAlert, b.notes]);
  sheet.getRange(5, 1, bRows.length, 5).setValues(bRows);
  sheet.getRange(5, 2, bRows.length, 1).setNumberFormat(PF_CONFIG.CURRENCY_FORMAT).setBackground(C.INPUT_BG);
  sheet.getRange(5, 3, bRows.length, 1).setNumberFormat("0%").setBackground(C.INPUT_BG);
  sheet.getRange(5, 4, bRows.length, 1).insertCheckboxes();
  sheet.getRange("A13:E13").setValues([["TOTAL MONTHLY BUDGET", "=SUM(B5:B12)", "", "", ""]])
    .setFontWeight("bold").setBackground(C.SUBHEADER);
  sheet.getRange("B13").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);

  const sRows = [
    ["Alert Email", PF_CONFIG.ALERT_EMAIL, "Destination for 80% / 100% budget alerts"],
    ["Target Monthly Savings (EGP)", 5000, "Monthly savings goal on Dashboard"],
    ["NBE Sync Start Month", PF_CONFIG.NBE_SYNC_START_MONTH, "Earliest month to auto-sync Mido card items"],
    ["NBE Credit Card Sheet ID", PF_CONFIG.NBE_CREDIT_ID, "Connected NBE Credit Card V2 spreadsheet"],
    ["Fast-Pace Margin %", 0.15, "Pace alert when % spent exceeds month % + margin"]
  ];
  sheet.getRange(5, 7, sRows.length, 3).setValues(sRows);
  sheet.getRange("H5:H9").setBackground(C.INPUT_BG);
  sheet.getRange("H6").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("H9").setNumberFormat("0%");

  sheet.getRange("A15:E15").merge().setValue("🔁 Monthly Recurring Fixed Bills")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY_LIGHT);
  sheet.getRange("G15:I15").merge().setValue("🏷️ Auto-Category Keyword Rules (NBE Sync)")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY_LIGHT);

  sheet.getRange("A16:E16").setValues([["Bill Name", "Category", "Expected (EGP)", "Due Day", "Match Keyword"]])
    .setFontWeight("bold").setBackground(C.HEADER);
  sheet.getRange("G16:I16").setValues([["Keywords (| separated)", "Assigned Category", "Priority"]])
    .setFontWeight("bold").setBackground(C.HEADER);

  const recRows = PF_CONFIG.DEFAULT_RECURRING.map(r => [r.name, r.category, r.expected, r.dueDay, r.keyword]);
  sheet.getRange(17, 1, recRows.length, 5).setValues(recRows);
  sheet.getRange(17, 3, recRows.length, 1).setNumberFormat(PF_CONFIG.CURRENCY_FORMAT).setBackground(C.INPUT_BG);

  const ruleRows = PF_CONFIG.DEFAULT_CATEGORY_RULES.map(r => [r.keywords, r.category, r.priority]);
  sheet.getRange(17, 7, ruleRows.length, 3).setValues(ruleRows);

  sheet.setFrozenRows(4);
  [175, 150, 95, 90, 260, 24, 240, 265, 230].forEach((w, i) => sheet.setColumnWidth(i + 1, w));
}

function setupTransactionsSheet_(sheet) {
  const C = PF_CONFIG.COLORS;
  if (sheet.getLastRow() < 1 || String(sheet.getRange("B1").getValue()) !== "Date") {
    sheet.clear();
    sheet.getRange("A1:J1").setValues([
      ["#", "Date", "Month", "Type", "Category", "Amount (EGP)", "Wallet", "Details", "Notes", "_Source_ID"]
    ]).setFontWeight("bold").setBackground(C.PRIMARY).setFontColor("#ffffff");
  }

  const maxRows = Math.max(200, sheet.getMaxRows());
  const formulas = [];
  for (let r = 2; r <= Math.min(maxRows, 500); r++) {
    formulas.push([`=IF(B${r}="","",ROW()-1)`]);
  }
  // Only populate helper formulas in empty rows if sheet is newly initialized
  if (sheet.getLastRow() <= 1) {
    const monthFormulas = [];
    for (let r = 2; r <= 200; r++) {
      monthFormulas.push([`=IF(B${r}="","",TEXT(B${r},"yyyy-mm"))`]);
    }
    sheet.getRange(2, 1, formulas.slice(0, 199).length, 1).setFormulas(formulas.slice(0, 199));
    sheet.getRange(2, 3, monthFormulas.length, 1).setFormulas(monthFormulas);
  }

  const typeRule = SpreadsheetApp.newDataValidation().requireValueInList(PF_CONFIG.TX_TYPES, true).setAllowInvalid(false).build();
  const catRule = SpreadsheetApp.newDataValidation().requireValueInList(PF_CONFIG.TX_CATEGORIES, true).setAllowInvalid(true).build();
  const walletRule = SpreadsheetApp.newDataValidation().requireValueInList(PF_CONFIG.WALLETS, true).setAllowInvalid(false).build();
  const dateRule = SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(true).build();
  sheet.getRange("B2:B1000").setDataValidation(dateRule);
  sheet.getRange("D2:D1000").setDataValidation(typeRule);
  sheet.getRange("E2:E1000").setDataValidation(catRule);
  sheet.getRange("G2:G1000").setDataValidation(walletRule);

  sheet.getRange("B2:B1000").setNumberFormat("yyyy-mm-dd");
  sheet.getRange("F2:F1000").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("J1:J1000").setFontColor(C.TEXT_MUTED).setFontSize(8);
  sheet.setFrozenRows(1);
  [45, 105, 85, 125, 125, 125, 135, 230, 220, 145].forEach((w, i) => sheet.setColumnWidth(i + 1, w));
}

function setupLoansSheet_(sheet) {
  if (sheet.getLastRow() >= 16) return;
  sheet.clear();
  const C = PF_CONFIG.COLORS;

  sheet.getRange("A1:H1").merge()
    .setValue("🤝 Loans & People — Personal Receivables & Split-Bill Tracker")
    .setFontWeight("bold").setFontSize(13).setBackground(C.PRIMARY).setFontColor("#ffffff");
  sheet.getRange("A2:H2").merge()
    .setValue("Every loan given from Bank or Cash reduces your liquid balance automatically while keeping Net Worth intact. Any new person added below appears in the Summary automatically.")
    .setFontStyle("italic").setFontSize(9).setFontColor(C.TEXT_MUTED);

  sheet.getRange("A3:F3").merge().setValue("📋 Summary Matrix — Net Owed to Me")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY_LIGHT);
  sheet.getRange("A4:F4").setValues([["Person", "Total Lent (+)", "Total Repaid (-)", "Net Owed to Me (EGP)", "Last Activity", "Status"]])
    .setFontWeight("bold").setBackground(C.HEADER);

  sheet.getRange("A5").setFormula('=IFERROR(SORT(UNIQUE(FILTER($C$17:$C$1000,$C$17:$C$1000<>""))),"")');
  for (let r = 5; r <= 12; r++) {
    sheet.getRange(r, 2, 1, 5).setFormulas([[
      `=IF(A${r}="","",SUMIFS($E$17:$E$1000,$C$17:$C$1000,A${r},$D$17:$D$1000,"Lent / Paid for Them"))`,
      `=IF(A${r}="","",SUMIFS($E$17:$E$1000,$C$17:$C$1000,A${r},$D$17:$D$1000,"Repaid to Me"))`,
      `=IF(A${r}="","",B${r}-C${r})`,
      `=IF(A${r}="","",IFERROR(MAXIFS($B$17:$B$1000,$C$17:$C$1000,A${r}),""))`,
      `=IF(A${r}="","",IF(D${r}>0.01,"⏳ Owed to Me",IF(D${r}<-0.01,"🔄 I Owe Them","✅ Settled")))`
    ]]);
  }
  sheet.getRange("B5:D13").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("E5:E12").setNumberFormat("yyyy-mm-dd");
  sheet.getRange("A13:F13").setValues([[
    "TOTAL OWED TO ME", "=SUM(B5:B12)", "=SUM(C5:C12)", "=SUM(D5:D12)", "", '=IF(D13>0.01,"🟢 Active Receivables","✅ All Settled")'
  ]]).setFontWeight("bold").setBackground(C.SUBHEADER);

  sheet.getRange("A15:H15").merge().setValue("📝 Loan & Repayment Ledger")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY_LIGHT);
  sheet.getRange("A16:H16").setValues([["#", "Date", "Person", "Direction", "Amount (EGP)", "Wallet", "Notes", "_Loan_ID"]])
    .setFontWeight("bold").setBackground(C.HEADER);

  const personRule = SpreadsheetApp.newDataValidation().requireValueInRange(sheet.getRange("A5:A12"), true).setAllowInvalid(true).build();
  const dirRule = SpreadsheetApp.newDataValidation().requireValueInList(PF_CONFIG.LOAN_DIRECTIONS, true).setAllowInvalid(false).build();
  const walRule = SpreadsheetApp.newDataValidation().requireValueInList(PF_CONFIG.LOAN_WALLETS, true).setAllowInvalid(false).build();
  const loanDateRule = SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(true).build();
  sheet.getRange("B17:B500").setDataValidation(loanDateRule);
  sheet.getRange("C17:C500").setDataValidation(personRule);
  sheet.getRange("D17:D500").setDataValidation(dirRule);
  sheet.getRange("F17:F500").setDataValidation(walRule);
  sheet.getRange("B17:B1000").setNumberFormat("yyyy-mm-dd");
  sheet.getRange("E17:E1000").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("H16:H1000").setFontColor(C.TEXT_MUTED).setFontSize(8);

  sheet.setFrozenRows(16);
  [135, 110, 125, 170, 130, 145, 250, 155].forEach((w, i) => sheet.setColumnWidth(i + 1, w));
}

function setupInvestmentsSheet_(sheet) {
  if (sheet.getLastRow() >= 12) return;
  sheet.clear();
  const C = PF_CONFIG.COLORS;

  sheet.getRange("A1:G1").merge()
    .setValue("📈 Personal Investments — USD, Thndr & Gam3eya")
    .setFontWeight("bold").setFontSize(13).setBackground(C.PRIMARY).setFontColor("#ffffff");
  sheet.getRange("A2:G2").merge()
    .setValue("Track your personal USD, Thndr & Gam3eya (جمعية) positions. Deposits/Withdrawals from Bank or Cash update Expected Bank/Cash automatically; Gam3eya balance auto-calculates.")
    .setFontStyle("italic").setFontSize(9).setFontColor(C.TEXT_MUTED);

  sheet.getRange("A3:F3").merge().setValue("💼 Personal Investment Portfolio")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY_LIGHT);

  sheet.getRange("A4:F4").setValues([["Asset", "Units / USD", "Net Principal (EGP)", "Market Value (EGP)", "Total Profit (EGP)", "ROI %"]])
    .setFontWeight("bold").setBackground(C.HEADER);

  const mkRow = (r, name, units, marketVal) => [
    name,
    units,
    `=MAX(0,SUMIFS($E$13:$E$1000,$C$13:$C$1000,A${r},$D$13:$D$1000,"Deposit")-SUMIFS($E$13:$E$1000,$C$13:$C$1000,A${r},$D$13:$D$1000,"Withdrawal"))`,
    marketVal,
    `=D${r}+SUMIFS($E$13:$E$1000,$C$13:$C$1000,A${r},$D$13:$D$1000,"Withdrawal")-SUMIFS($E$13:$E$1000,$C$13:$C$1000,A${r},$D$13:$D$1000,"Deposit")`,
    `=IF(SUMIFS($E$13:$E$1000,$C$13:$C$1000,A${r},$D$13:$D$1000,"Deposit")>0,E${r}/SUMIFS($E$13:$E$1000,$C$13:$C$1000,A${r},$D$13:$D$1000,"Deposit"),0)`
  ];

  const gam3eyaBalFormula = '=SUMIFS($E$13:$E$1000,$C$13:$C$1000,A8,$D$13:$D$1000,"Deposit")-SUMIFS($E$13:$E$1000,$C$13:$C$1000,A8,$D$13:$D$1000,"Withdrawal")';
  sheet.getRange("A5:F9").setValues([
    mkRow(5, "USD Cash", 100, '=B5*GOOGLEFINANCE("CURRENCY:USDEGP")'),
    mkRow(6, "Thndr Cloud", "", 0),
    mkRow(7, "Thndr FI Funds", "", 23066),
    mkRow(8, "Gam3eya", "", gam3eyaBalFormula),
    ["TOTAL PERSONAL", "", "=SUM(C5:C8)", "=SUM(D5:D8)", "=SUM(E5:E8)", "=IF(C9>0,E9/C9,0)"]
  ]);
  sheet.getRange("B5").setNumberFormat(PF_CONFIG.USD_FORMAT).setBackground(C.INPUT_BG);
  sheet.getRange("D6:D7").setBackground(C.INPUT_BG);
  sheet.getRange("C5:E9").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("F5:F9").setNumberFormat("0.0%");
  sheet.getRange("A9:F9").setFontWeight("bold").setBackground(C.SUBHEADER);

  sheet.getRange("A11:G11").merge().setValue("📥 Personal Investment Transactions")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY_LIGHT);
  sheet.getRange("A12:G12").setValues([["#", "Date", "Asset", "Action", "Amount (EGP)", "Wallet", "Notes"]])
    .setFontWeight("bold").setBackground(C.HEADER);

  const numFormulas = [];
  for (let r = 13; r <= 500; r++) {
    numFormulas.push([`=IF(B${r}="","",ROW()-12)`]);
  }
  sheet.getRange(13, 1, numFormulas.length, 1).setFormulas(numFormulas);

  const dateRule = SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(true).build();
  const assetRule = SpreadsheetApp.newDataValidation().requireValueInRange(sheet.getRange("A5:A8"), true).setAllowInvalid(true).build();
  const actRule = SpreadsheetApp.newDataValidation().requireValueInList(PF_CONFIG.INV_ACTIONS, true).setAllowInvalid(false).build();
  const walRule = SpreadsheetApp.newDataValidation().requireValueInList(PF_CONFIG.INV_WALLETS, true).setAllowInvalid(false).build();
  sheet.getRange("B13:B500").setDataValidation(dateRule).setNumberFormat("yyyy-mm-dd");
  sheet.getRange("C13:C500").setDataValidation(assetRule);
  sheet.getRange("D13:D500").setDataValidation(actRule);
  sheet.getRange("E13:E500").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("F13:F500").setDataValidation(walRule);

  sheet.setFrozenRows(12);
  [75, 115, 145, 135, 135, 150, 240].forEach((w, i) => sheet.setColumnWidth(i + 1, w));
}

function setupDashboardSheet_(sheet) {
  const C = PF_CONFIG.COLORS;
  sheet.clear();
  sheet.setHiddenGridlines(false);

  sheet.getRange("A1:N1").merge()
    .setValue("💰 Personal Financials — Live Monthly Command Center")
    .setFontWeight("bold").setFontSize(14).setBackground(C.PRIMARY).setFontColor("#ffffff");
  sheet.getRange("A2:N2").merge()
    .setValue("Select Year & Month below. All budgets, pace warnings, Bank/Cash tie-outs, NBE Credit Card dues, and Net Worth update automatically via formulas.")
    .setFontStyle("italic").setFontSize(9).setFontColor(C.TEXT_MUTED);

  // Row 3 Controls
  sheet.getRange("A3:N3").setBackground(C.PRIMARY_LIGHT).setFontSize(10);
  sheet.getRange("A3").setValue("Active Year:").setFontWeight("bold");
  sheet.getRange("B3").setValue(2026).setFontWeight("bold").setBackground(C.INPUT_BG).setHorizontalAlignment("center");
  sheet.getRange("C3").setValue("Active Month:").setFontWeight("bold");
  sheet.getRange("D3").setValue("November").setFontWeight("bold").setBackground(C.INPUT_BG).setHorizontalAlignment("center");
  sheet.getRange("F3").setValue("MonthKey:").setFontWeight("bold");
  sheet.getRange("G3").setFormula('=B3&"-"&TEXT(MONTH(DATEVALUE(D3&" 1, "&B3)),"00")').setFontWeight("bold").setHorizontalAlignment("center");
  sheet.getRange("I3").setValue("Month Progress:").setFontWeight("bold");
  sheet.getRange("K3").setFormula('=IF(TEXT(TODAY(),"yyyy-mm")=G3,DAY(TODAY())/DAY(EOMONTH(DATE(B3,MONTH(DATEVALUE(D3&" 1, "&B3)),1),0)),IF(DATE(B3,MONTH(DATEVALUE(D3&" 1, "&B3)),1)<TODAY(),1,0))')
    .setNumberFormat("0.0%").setFontWeight("bold");
  sheet.getRange("L3").setValue("Target Savings:").setFontWeight("bold");
  sheet.getRange("M3").setFormula("='Budgets & Recurring'!H6").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT).setFontWeight("bold");

  const yearRule = SpreadsheetApp.newDataValidation().requireValueInList(["2024", "2025", "2026", "2027"], true).build();
  const monthRule = SpreadsheetApp.newDataValidation().requireValueInList(PF_CONFIG.MONTH_NAMES, true).build();
  sheet.getRange("B3").setDataValidation(yearRule);
  sheet.getRange("D3").setDataValidation(monthRule);

  // Executive KPI Banner (Rows 5-6)
  sheet.getRange("A5:B5").merge().setValue("Monthly Income");
  sheet.getRange("C5:D5").merge().setValue("Total Monthly Spend");
  sheet.getRange("E5:F5").merge().setValue("Monthly Net Saved");
  sheet.getRange("G5:H5").merge().setValue("Safe-to-Spend / Day");
  sheet.getRange("I5:K5").merge().setValue("Liquid Bank & Cash");
  sheet.getRange("L5:N5").merge().setValue("Personal Net Worth");
  sheet.getRange("A5:N5").setFontWeight("bold").setFontSize(9).setBackground(C.PRIMARY_LIGHT).setFontColor(C.PRIMARY_DARK).setHorizontalAlignment("center").setVerticalAlignment("middle");

  sheet.getRange("A6:B6").merge().setFormula('=SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"Income")');
  sheet.getRange("C6:D6").merge().setFormula('=SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"Expense")-SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"Reimbursement")');
  sheet.getRange("E6:F6").merge().setFormula("=A6-C6");
  sheet.getRange("G6:H6").merge().setFormula('=IF($K$3>=1,0,MAX(0,(C18-C6))/MAX(1,DAY(EOMONTH(DATE(B3,MONTH(DATEVALUE(D3&" 1, "&B3)),1),0))-IF(TEXT(TODAY(),"yyyy-mm")=G3,DAY(TODAY()),0)))');
  sheet.getRange("I6:K6").merge().setFormula("=K10+K11");
  sheet.getRange("L6:N6").merge().setFormula("=I6+'Investments'!D9+'Loans & People'!D13-J20");
  sheet.getRange("A6:N6").setFontWeight("bold").setFontSize(12).setNumberFormat(PF_CONFIG.CURRENCY_FORMAT).setHorizontalAlignment("center").setVerticalAlignment("middle").setBackground("#ffffff");
  sheet.getRange("A5:N6").setBorder(true, true, true, true, true, true, C.BORDER, SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange("A5:N6").setBorder(true, true, true, true, null, null, C.PRIMARY, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  // Left Panel: Category Budget vs Actual (Rows 8-18, Cols A-G)
  sheet.getRange("A8:G8").merge().setValue("📊 Category Spending vs. Budget & Alert Status")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY).setFontColor("#ffffff").setVerticalAlignment("middle");
  sheet.getRange("A9:G9").setValues([["Category", "Actual (EGP)", "Budget (EGP)", "Remaining", "% Used", "Progress", "Alert / Pace"]])
    .setFontWeight("bold").setFontSize(9).setBackground(C.PRIMARY_LIGHT).setFontColor(C.PRIMARY_DARK).setVerticalAlignment("middle");

  for (let i = 0; i < 8; i++) {
    const r = 10 + i;
    const br = 5 + i;
    sheet.getRange(r, 1, 1, 7).setFormulas([[
      `='Budgets & Recurring'!A${br}`,
      `=SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"Expense",Transactions!$E$2:$E,A${r})-SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"Reimbursement",Transactions!$E$2:$E,A${r})`,
      `='Budgets & Recurring'!B${br}`,
      `=C${r}-B${r}`,
      `=IF(C${r}>0,B${r}/C${r},0)`,
      `=IF(C${r}<=0,"",SPARKLINE(MIN(E${r},1),{"charttype","bar";"max",1;"color1",IF(E${r}>=1,"#d93025",IF(E${r}>='Budgets & Recurring'!C${br},"#f9ab00","#1b5e20"))}))`,
      `=IF(C${r}<=0,"—",IF(E${r}>=1,"🚨 OVER BUDGET",IF(E${r}>='Budgets & Recurring'!C${br},"⚠️ Near Limit",IF(AND($K$3>0,$K$3<1,E${r}>$K$3+'Budgets & Recurring'!$H$9),"🔥 Fast Pace","✅ On Track"))))`
    ]]).setBackground(i % 2 === 1 ? C.ROW_ALT : "#ffffff").setVerticalAlignment("middle");
  }
  sheet.getRange("A18:G18").setValues([[
    "TOTAL", "=SUM(B10:B17)", "=SUM(C10:C17)", "=SUM(D10:D17)", "=IF(C18>0,B18/C18,0)", "", '=IF(E18>=1,"🚨 Over Total Budget",IF(E18>=0.8,"⚠️ Near Total Cap","✅ Healthy"))'
  ]]).setFontWeight("bold").setBackground(C.SUBHEADER).setVerticalAlignment("middle");
  sheet.getRange("B10:D18").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("E10:E18").setNumberFormat("0.0%");
  sheet.getRange("A8:G18").setBorder(true, true, true, true, true, true, C.BORDER, SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange("A8:G18").setBorder(true, true, true, true, null, null, C.PRIMARY, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  // Left Lower Panel: Recurring Bills Checklist (Rows 20-28, Cols A-G)
  sheet.getRange("A20:G20").merge().setValue("🔁 Monthly Recurring Fixed Bills Checklist")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY).setFontColor("#ffffff").setVerticalAlignment("middle");
  sheet.getRange("A21:G21").setValues([["Bill Name", "Category", "Expected (EGP)", "Paid This Month", "Due Day", "Match Keyword", "Status"]])
    .setFontWeight("bold").setFontSize(9).setBackground(C.PRIMARY_LIGHT).setFontColor(C.PRIMARY_DARK).setVerticalAlignment("middle");
  for (let i = 0; i < 7; i++) {
    const r = 22 + i;
    const rr = 17 + i;
    sheet.getRange(r, 1, 1, 7).setFormulas([[
      `='Budgets & Recurring'!A${rr}`,
      `='Budgets & Recurring'!B${rr}`,
      `='Budgets & Recurring'!C${rr}`,
      `=SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"Expense",Transactions!$H$2:$H,"*"&F${r}&"*")`,
      `='Budgets & Recurring'!D${rr}`,
      `='Budgets & Recurring'!E${rr}`,
      `=IF(D${r}>=C${r}*0.5,"✅ Paid",IF(AND($K$3>0,DAY(TODAY())>E${r}),"⏰ Due / Check","⏳ Upcoming"))`
    ]]).setBackground(i % 2 === 1 ? C.ROW_ALT : "#ffffff").setVerticalAlignment("middle");
  }
  sheet.getRange("C22:D28").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("A20:G28").setBorder(true, true, true, true, true, true, C.BORDER, SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange("A20:G28").setBorder(true, true, true, true, null, null, C.PRIMARY, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  // Right Top Panel: Live Bank & Cash Reconciliation (Rows 8-12, Cols I-N)
  sheet.getRange("I8:N8").merge().setValue("🏦 Live Bank & Cash Wallet Reconciliation")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY).setFontColor("#ffffff").setVerticalAlignment("middle");
  sheet.getRange("I9:N9").setValues([["Wallet", "Opening Anchor", "Expected (EGP)", "Actual (Yellow)", "Variance", "Recon Status"]])
    .setFontWeight("bold").setFontSize(9).setBackground(C.PRIMARY_LIGHT).setFontColor(C.PRIMARY_DARK).setVerticalAlignment("middle");

  const bankExpectedFormula =
    "='_Archive_Store'!B2" +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Income",Transactions!$G$2:$G,"Bank / InstaPay")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Reimbursement",Transactions!$G$2:$G,"Bank / InstaPay")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"CC Cash Advance",Transactions!$G$2:$G,"Bank / InstaPay")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Bank Deposit")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Expense",Transactions!$G$2:$G,"Bank / InstaPay")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"CC Bill Payment",Transactions!$G$2:$G,"Bank / InstaPay")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Cash Withdrawal")' +
    '+SUMIFS(\'Loans & People\'!$E$17:$E,\'Loans & People\'!$D$17:$D,"Repaid to Me",\'Loans & People\'!$F$17:$F,"Bank / InstaPay")' +
    '-SUMIFS(\'Loans & People\'!$E$17:$E,\'Loans & People\'!$D$17:$D,"Lent / Paid for Them",\'Loans & People\'!$F$17:$F,"Bank / InstaPay")' +
    '+SUMIFS(\'Investments\'!$E$13:$E,\'Investments\'!$D$13:$D,"Withdrawal",\'Investments\'!$F$13:$F,"Bank / InstaPay")' +
    '-SUMIFS(\'Investments\'!$E$13:$E,\'Investments\'!$D$13:$D,"Deposit",\'Investments\'!$F$13:$F,"Bank / InstaPay")';

  const cashExpectedFormula =
    "='_Archive_Store'!B3" +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Income",Transactions!$G$2:$G,"Cash")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Reimbursement",Transactions!$G$2:$G,"Cash")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"CC Cash Advance",Transactions!$G$2:$G,"Cash")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Cash Withdrawal")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Expense",Transactions!$G$2:$G,"Cash")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"CC Bill Payment",Transactions!$G$2:$G,"Cash")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Bank Deposit")' +
    '+SUMIFS(\'Loans & People\'!$E$17:$E,\'Loans & People\'!$D$17:$D,"Repaid to Me",\'Loans & People\'!$F$17:$F,"Cash")' +
    '-SUMIFS(\'Loans & People\'!$E$17:$E,\'Loans & People\'!$D$17:$D,"Lent / Paid for Them",\'Loans & People\'!$F$17:$F,"Cash")' +
    '+SUMIFS(\'Investments\'!$E$13:$E,\'Investments\'!$D$13:$D,"Withdrawal",\'Investments\'!$F$13:$F,"Cash")' +
    '-SUMIFS(\'Investments\'!$E$13:$E,\'Investments\'!$D$13:$D,"Deposit",\'Investments\'!$F$13:$F,"Cash")';

  sheet.getRange("I10:N11").setValues([
    ["Bank / InstaPay", "='_Archive_Store'!B2", bankExpectedFormula, 16584.16, "=L10-K10", '=IF(ABS(M10)<0.05,"✅ Balanced","⚠️ Diff")'],
    ["Cash on Hand", "='_Archive_Store'!B3", cashExpectedFormula, 120.00, "=L11-K11", '=IF(ABS(M11)<0.05,"✅ Balanced","⚠️ Diff")']
  ]).setVerticalAlignment("middle");
  sheet.getRange("I10:N10").setBackground("#ffffff");
  sheet.getRange("I11:N11").setBackground(C.ROW_ALT);
  sheet.getRange("I12:N12").setValues([
    ["TOTAL LIQUID", "=SUM(J10:J11)", "=SUM(K10:K11)", "=SUM(L10:L11)", "=SUM(M10:M11)", '=IF(ABS(M12)<0.05,"✅ All Tied Out","⚠️ Check Diff")']
  ]).setFontWeight("bold").setBackground(C.SUBHEADER).setVerticalAlignment("middle");
  sheet.getRange("L10:L11").setBackground(C.INPUT_BG);
  sheet.getRange("J10:M12").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("I8:N12").setBorder(true, true, true, true, true, true, C.BORDER, SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange("I8:N12").setBorder(true, true, true, true, null, null, C.PRIMARY, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  // Spend by Wallet Breakdown (Rows 14-15, Cols I-N)
  sheet.getRange("I14:N14").setValues([["Month Spend by Wallet:", "Bank / InstaPay", "Cash", "NBE Credit Card", "Loan Receivables", "Personal Invest."]])
    .setFontWeight("bold").setFontSize(9).setBackground(C.PRIMARY_LIGHT).setFontColor(C.PRIMARY_DARK).setVerticalAlignment("middle");
  sheet.getRange("I15:N15").setFormulas([[
    "=$G$3",
    '=SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"Expense",Transactions!$G$2:$G,"Bank / InstaPay")',
    '=SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"Expense",Transactions!$G$2:$G,"Cash")',
    '=SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"Expense",Transactions!$G$2:$G,"NBE Credit Card")',
    "='Loans & People'!D13",
    "='Investments'!D9"
  ]]).setBackground("#ffffff").setFontWeight("bold").setVerticalAlignment("middle");
  sheet.getRange("J15:N15").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("I14:N15").setBorder(true, true, true, true, true, true, C.BORDER, SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange("I14:N15").setBorder(true, true, true, true, null, null, C.PRIMARY, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  // Right Lower Card 1: Live NBE Credit Card V2 (Rows 17-22, Cols I-N)
  sheet.getRange("I17:N31").breakApart().setBackground(null).setBorder(false, false, false, false, false, false);

  sheet.getRange("I17:N17").merge().setValue("💳 Live NBE Credit Card V2")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY).setFontColor("#ffffff").setVerticalAlignment("middle");
  sheet.getRange("I18:K18").setValues([["Card Metric", "Value", "Date / Status"]]);
  sheet.getRange("L18:N18").merge().setValue("Breakdown & Notes");
  sheet.getRange("I18:N18").setFontWeight("bold").setFontSize(9).setBackground(C.PRIMARY_LIGHT).setFontColor(C.PRIMARY_DARK).setVerticalAlignment("middle");

  const nbeCycleMonthFormula = 'IF(ISNUMBER(\'_NBE_Cache\'!B2),TEXT(\'_NBE_Cache\'!B2,"yyyy-mm"),IFERROR(TEXT(DATEVALUE(\'_NBE_Cache\'!B2),"yyyy-mm"),""))';
  const isForecastModeFormula = `AND(${nbeCycleMonthFormula}<>"",${nbeCycleMonthFormula}<$G$3,'_NBE_Cache'!B8>0)`;
  const cardRows = [
    ["Active Billing Cycle", "='_NBE_Cache'!B2", `=IF(${isForecastModeFormula},"🔮 Forecast Mode",IF(J20<=0.01,"✅ Mido Paid",'_NBE_Cache'!B5))`, '="Statement: "&TEXT(\'_NBE_Cache\'!B3,"yyyy-mm-dd")&"  •  Synced: "&TEXT(\'_NBE_Cache\'!B10,"mmm d, hh:mm")'],
    ["Mido Share Due Now", `=IF(${isForecastModeFormula},MAX(0,'_NBE_Cache'!B8-SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"CC Bill Payment")),IF(ISNUMBER(SEARCH("Paid",'_NBE_Cache'!B5)),0,MAX(0,'_NBE_Cache'!B7-SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"CC Bill Payment"))))`, `=IF(${isForecastModeFormula},"Est. (Due ~25th)",'_NBE_Cache'!B4)`, `=IF(${isForecastModeFormula},"🔮 Statement pending — showing "&D3&" forecast (EGP "&TEXT('_NBE_Cache'!B8,"#,##0.00")&")",IF(J20<=0.01,"✅ Settled (original share EGP "&TEXT('_NBE_Cache'!B7,"#,##0.00")&")","⏳ Remaining of EGP "&TEXT('_NBE_Cache'!B7,"#,##0.00")&" share"))`],
    ["Mido Next Cycle Forecast", "='_NBE_Cache'!B8", "Next Cycle Est.", "Estimated Mido purchases + installments next month"],
    ["Full Bank Closing Bill", "='_NBE_Cache'!B6", '="Family: EGP "&TEXT(\'_NBE_Cache\'!B9,"#,##0.00")', '="Full NBE statement (Mido "&TEXT(IF(J22>0,\'_NBE_Cache\'!B7/J22,0),"0.0%")&"  •  Family "&TEXT(IF(J22>0,\'_NBE_Cache\'!B9/J22,0),"0.0%")&")"']
  ];
  for (let i = 0; i < cardRows.length; i++) {
    const r = 19 + i;
    sheet.getRange(r, 9, 1, 3).setValues([[cardRows[i][0], cardRows[i][1], cardRows[i][2]]]);
    sheet.getRange(r, 12, 1, 3).merge().setValue(cardRows[i][3]);
  }
  sheet.getRange("I19:N22").setBackground("#ffffff").setVerticalAlignment("middle");
  sheet.getRange("I21:N21").setBackground(C.ROW_ALT);
  sheet.getRange("I20:N20").setBackground("#f1f8f4");
  sheet.getRange("I20:J20").setFontWeight("bold");
  sheet.getRange("J20:J22").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("J19:K22").setHorizontalAlignment("center");
  sheet.getRange("L19:N22").setFontColor(C.TEXT_MUTED).setFontStyle("italic").setFontSize(9);
  sheet.getRange("I17:N22").setBorder(true, true, true, true, true, true, C.BORDER, SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange("I17:N22").setBorder(true, true, true, true, null, null, C.PRIMARY, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  // Row 23 left blank on right side as clean visual spacer between Card 1 and Card 2

  // Right Lower Card 2: Personal Investments & Receivables (Rows 24-32, Cols I-N)
  sheet.getRange("I24:N24").merge().setValue("📈 Personal Investments & Receivables")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY).setFontColor("#ffffff");
  sheet.getRange("I25:N25").setValues([["Asset / Person", "Principal / Lent", "Current Value", "Profit / Repaid", "Return %", "Status"]])
    .setFontWeight("bold").setFontSize(9).setBackground(C.PRIMARY_LIGHT).setFontColor(C.PRIMARY_DARK);

  const wealthRows = [
    ["USD Cash ($100)", "=Investments!C5", "=Investments!D5", "=Investments!E5", "=Investments!F5", '=IF(K26>0,"💵 Active","✅ Closed")'],
    ["Thndr Cloud", "=Investments!C6", "=Investments!D6", "=Investments!E6", "=Investments!F6", '=IF(K27>0,"📈 Active","✅ Closed")'],
    ["Thndr FI Funds", "=Investments!C7", "=Investments!D7", "=Investments!E7", "=Investments!F7", '=IF(K28>0,"📈 Active","✅ Closed")'],
    ["Gam3eya (جمعية)", "=Investments!C8", "=Investments!D8", "=Investments!E8", "=Investments!F8", '=IF(K29>0.01,"🤝 Saving",IF(K29<-0.01,"⏳ Paying Back","✅ Settled"))'],
    ["Abdo (Loan Receivable)", "='Loans & People'!B5", "='Loans & People'!D5", "='Loans & People'!C5", "=IF(J30>0,L30/J30,0)", "='Loans & People'!F5"],
    ["Dad & Others (Loans)", "='Loans & People'!B13-'Loans & People'!B5", "='Loans & People'!D13-'Loans & People'!D5", "='Loans & People'!C13-'Loans & People'!C5", "=IF(J31>0,L31/J31,0)", '=IF(K31>0.01,"⏳ Owed to Me","✅ Settled")'],
    ["TOTAL WEALTH ASSETS", "=SUM(J26:J31)", "=SUM(K26:K31)", "=Investments!E9", "=IF(Investments!C9>0,Investments!E9/Investments!C9,0)", '=IF(K32>0,"🟢 Growing","—")']
  ];
  sheet.getRange("I26:N32").setValues(wealthRows).setVerticalAlignment("middle");
  sheet.getRange("I26:N31").setBackground("#ffffff");
  sheet.getRange("I27:N27").setBackground(C.ROW_ALT);
  sheet.getRange("I29:N29").setBackground(C.ROW_ALT);
  sheet.getRange("I31:N31").setBackground(C.ROW_ALT);
  sheet.getRange("I32:N32").setFontWeight("bold").setBackground(C.SUBHEADER);
  sheet.getRange("K26:K32").setFontWeight("bold");
  sheet.getRange("J26:L32").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("M26:M32").setNumberFormat("0.0%");
  sheet.getRange("N26:N32").setHorizontalAlignment("center");
  sheet.getRange("I24:N32").setBorder(true, true, true, true, true, true, C.BORDER, SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange("I24:N32").setBorder(true, true, true, true, null, null, C.PRIMARY, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  sheet.setFrozenRows(3);
  [165, 110, 115, 110, 75, 115, 135, 22, 185, 125, 145, 130, 115, 135].forEach((w, i) => sheet.setColumnWidth(i + 1, w));

  // Conditional formatting for Alert/Pace, Recon & Snapshot badges
  const rules = [];
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("OVER BUDGET").setBackground(C.ALERT_BG).setFontColor(C.ALERT_FG).setBold(true).setRanges([sheet.getRange("G10:G18")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Near Limit").setBackground(C.WARN_BG).setFontColor(C.WARN_FG).setBold(true).setRanges([sheet.getRange("G10:G18")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Fast Pace").setBackground(C.WARN_BG).setFontColor(C.WARN_FG).setBold(true).setRanges([sheet.getRange("G10:G18")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("On Track").setBackground(C.OK_BG).setFontColor(C.OK_FG).setRanges([sheet.getRange("G10:G18")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Balanced").setBackground(C.OK_BG).setFontColor(C.OK_FG).setBold(true).setRanges([sheet.getRange("N10:N12")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Tied Out").setBackground(C.OK_BG).setFontColor(C.OK_FG).setBold(true).setRanges([sheet.getRange("N10:N12")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Diff").setBackground(C.ALERT_BG).setFontColor(C.ALERT_FG).setBold(true).setRanges([sheet.getRange("N10:N12")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Paid").setBackground(C.OK_BG).setFontColor(C.OK_FG).setBold(true).setRanges([sheet.getRange("K19"), sheet.getRange("G22:G28")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Due").setBackground(C.WARN_BG).setFontColor(C.WARN_FG).setBold(true).setRanges([sheet.getRange("G22:G28")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Upcoming").setBackground(C.HEADER).setFontColor(C.TEXT_MUTED).setRanges([sheet.getRange("G22:G28")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Pending").setBackground(C.WARN_BG).setFontColor(C.WARN_FG).setBold(true).setRanges([sheet.getRange("K19")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Active").setBackground(C.OK_BG).setFontColor(C.OK_FG).setBold(true).setRanges([sheet.getRange("N26:N32")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Saving").setBackground(C.OK_BG).setFontColor(C.OK_FG).setBold(true).setRanges([sheet.getRange("N26:N32")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Settled").setBackground(C.OK_BG).setFontColor(C.OK_FG).setBold(true).setRanges([sheet.getRange("N26:N32")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Closed").setBackground(C.SUBHEADER).setFontColor(C.TEXT_MUTED).setRanges([sheet.getRange("N26:N32")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Growing").setBackground(C.OK_BG).setFontColor(C.OK_FG).setBold(true).setRanges([sheet.getRange("N26:N32")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Paying Back").setBackground(C.WARN_BG).setFontColor(C.WARN_FG).setBold(true).setRanges([sheet.getRange("N26:N32")]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextContains("Owed").setBackground(C.WARN_BG).setFontColor(C.WARN_FG).setBold(true).setRanges([sheet.getRange("N26:N32")]).build());
  sheet.setConditionalFormatRules(rules);
}

function setupYearlySheet_(sheet) {
  const C = PF_CONFIG.COLORS;
  sheet.clear();

  sheet.getRange("A1:N1").merge()
    .setValue("📅 Yearly Summary & Visual Analytics (2024–2027)")
    .setFontWeight("bold").setFontSize(13).setBackground(C.PRIMARY).setFontColor("#ffffff");
  sheet.getRange("A2:N2").merge()
    .setValue("Historical totals (Jun 2024–Mar 2026) from _Archive_Store seamlessly combined with live formula rollups (Apr 2026+) from Transactions.")
    .setFontStyle("italic").setFontSize(9).setFontColor(C.TEXT_MUTED);

  sheet.getRange("A3:G3").merge().setValue("📆 Monthly Historical & Live Ledger Rollup")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY_LIGHT);
  sheet.getRange("I3:N3").merge().setValue("📊 Annual Totals Summary")
    .setFontWeight("bold").setFontSize(10).setBackground(C.PRIMARY_LIGHT);

  sheet.getRange("A4:G4").setValues([["MonthKey", "Year", "Month", "Income (EGP)", "Expenses (EGP)", "Net Cash Flow", "Cumulative Flow"]])
    .setFontWeight("bold").setBackground(C.HEADER);
  sheet.getRange("I4:N4").setValues([["Year", "Total Income", "Total Expenses", "Net Cash Flow", "Savings Rate %", "Archive Savings"]])
    .setFontWeight("bold").setBackground(C.HEADER);

  const timeline = [];
  for (let y = 2024; y <= 2027; y++) {
    const startM = y === 2024 ? 6 : 1;
    for (let m = startM; m <= 12; m++) {
      const mKey = `${y}-${String(m).padStart(2, "0")}`;
      const r = 5 + timeline.length;
      const isArchive = mKey <= "2026-03";
      const incFormula = isArchive
        ? `=IFERROR(INDEX('_Archive_Store'!$D$7:$D$28,MATCH(A${r},'_Archive_Store'!$A$7:$A$28,0)),0)`
        : `=SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,A${r},Transactions!$D$2:$D,"Income")`;
      const expFormula = isArchive
        ? `=IFERROR(INDEX('_Archive_Store'!$G$7:$G$28,MATCH(A${r},'_Archive_Store'!$A$7:$A$28,0)),0)`
        : `=SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,A${r},Transactions!$D$2:$D,"Expense")-SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,A${r},Transactions!$D$2:$D,"Reimbursement")`;
      const cumFormula = timeline.length === 0 ? `=F${r}` : `=G${r - 1}+F${r}`;
      timeline.push([mKey, y, PF_CONFIG.MONTH_NAMES[m - 1], incFormula, expFormula, `=D${r}-E${r}`, cumFormula]);
    }
  }
  sheet.getRange(5, 1, timeline.length, 7).setValues(timeline);
  sheet.getRange(5, 4, timeline.length, 4).setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);

  const years = [2024, 2025, 2026, 2027];
  const lastTimelineRow = 4 + timeline.length;
  const annualRows = years.map((y, idx) => {
    const r = 5 + idx;
    return [
      y,
      `=SUMIFS($D$5:$D$${lastTimelineRow},$B$5:$B$${lastTimelineRow},I${r})`,
      `=SUMIFS($E$5:$E$${lastTimelineRow},$B$5:$B$${lastTimelineRow},I${r})`,
      `=J${r}-K${r}`,
      `=IF(J${r}>0,L${r}/J${r},0)`,
      `=IF(I${r}<=2026,SUMIFS('_Archive_Store'!$E$7:$E$28,'_Archive_Store'!$B$7:$B$28,I${r}),0)`
    ];
  });
  sheet.getRange(5, 9, annualRows.length, 6).setValues(annualRows);
  sheet.getRange("J5:L8").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("N5:N8").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  sheet.getRange("M5:M8").setNumberFormat("0.0%");

  sheet.setFrozenRows(4);
  [85, 60, 95, 120, 120, 120, 125, 22, 65, 115, 115, 115, 95, 115].forEach((w, i) => sheet.setColumnWidth(i + 1, w));

  // Charts (placed cleanly in I11, I25, I39)
  sheet.getCharts().forEach(c => sheet.removeChart(c));
  const c1 = sheet.newChart()
    .setChartType(Charts.ChartType.COLUMN)
    .addRange(sheet.getRange("C24:E35"))
    .setPosition(11, 9, 0, 0)
    .setOption("title", "2026 Monthly Income vs. Expenses (EGP)")
    .setOption("colors", ["#1b5e20", "#d93025"])
    .setOption("width", 620)
    .setOption("height", 260)
    .build();
  const dash = sheet.getParent().getSheetByName(PF_CONFIG.SHEETS.DASHBOARD);
  const c2 = sheet.newChart()
    .setChartType(Charts.ChartType.BAR)
    .addRange(dash.getRange("A9:C17"))
    .setPosition(25, 9, 0, 0)
    .setOption("title", "Active Month: Actual vs. Budget by Category")
    .setOption("colors", ["#1967d2", "#dadce0"])
    .setOption("width", 620)
    .setOption("height", 260)
    .build();
  const c3 = sheet.newChart()
    .setChartType(Charts.ChartType.AREA)
    .addRange(sheet.getRange(`A4:A${lastTimelineRow}`))
    .addRange(sheet.getRange(`G4:G${lastTimelineRow}`))
    .setPosition(39, 9, 0, 0)
    .setOption("title", "Cumulative Cash Flow Growth (2024–2026)")
    .setOption("colors", ["#1b5e20"])
    .setOption("width", 620)
    .setOption("height", 260)
    .build();
  sheet.insertChart(c1);
  sheet.insertChart(c2);
  sheet.insertChart(c3);
}

function filterTransactionsToActiveMonth_(optSs, showAll) {
  const ss = optSs || getMasterSpreadsheet_();
  const txSheet = ss.getSheetByName(PF_CONFIG.SHEETS.TRANSACTIONS);
  if (!txSheet) return { activeMonthKey: "", hiddenCount: 0 };

  const dash = ss.getSheetByName(PF_CONFIG.SHEETS.DASHBOARD);
  const currentMonthKey = Utilities.formatDate(new Date(), PF_CONFIG.TIMEZONE, "yyyy-MM");
  const activeMonthKey = (dash ? String(dash.getRange("G3").getDisplayValue() || "").trim() : "") || currentMonthKey;

  const maxRows = txSheet.getMaxRows();
  if (maxRows > 1) {
    txSheet.showRows(2, maxRows - 1);
  }
  if (showAll === true) {
    return { activeMonthKey, hiddenCount: 0 };
  }

  const lastRow = txSheet.getLastRow();
  if (lastRow < 2) return { activeMonthKey, hiddenCount: 0 };

  const vals = txSheet.getRange(2, 2, lastRow - 1, 2).getDisplayValues();
  let hiddenCount = 0;
  let runStart = -1;
  let runLen = 0;

  for (let i = 0; i < vals.length; i++) {
    const dateVal = String(vals[i][0] || "").trim();
    const mKey = String(vals[i][1] || "").trim();
    const shouldHide = Boolean(dateVal && mKey && mKey !== activeMonthKey);
    const sheetRow = 2 + i;

    if (shouldHide) {
      if (runStart === -1) {
        runStart = sheetRow;
        runLen = 1;
      } else {
        runLen++;
      }
      hiddenCount++;
    } else if (runStart !== -1) {
      txSheet.hideRows(runStart, runLen);
      runStart = -1;
      runLen = 0;
    }
  }
  if (runStart !== -1) {
    txSheet.hideRows(runStart, runLen);
  }

  return { activeMonthKey, hiddenCount };
}

function ensureCurrentMonthOnDashboard_(optSs) {
  const ss = optSs || getMasterSpreadsheet_();
  const dash = ss.getSheetByName(PF_CONFIG.SHEETS.DASHBOARD);
  const now = new Date();
  const currentMonthKey = Utilities.formatDate(now, PF_CONFIG.TIMEZONE, "yyyy-MM");
  const currentYear = parseInt(currentMonthKey.slice(0, 4), 10);
  const currentMonthIdx = parseInt(currentMonthKey.slice(5, 7), 10) - 1;
  const currentMonthName = PF_CONFIG.MONTH_NAMES[currentMonthIdx];

  let props = null;
  let lastAutoMonth = "";
  try {
    if (typeof PropertiesService !== "undefined" && PropertiesService.getScriptProperties) {
      props = PropertiesService.getScriptProperties();
      lastAutoMonth = props.getProperty("PF_LAST_AUTO_MONTH") || "";
    }
  } catch (_) {}

  if (shouldAutoRollDashboardMonth(lastAutoMonth, currentMonthKey)) {
    if (dash) {
      dash.getRange("B3").setValue(currentYear);
      dash.getRange("D3").setValue(currentMonthName);
      SpreadsheetApp.flush();
    }
    if (props) {
      try { props.setProperty("PF_LAST_AUTO_MONTH", currentMonthKey); } catch (_) {}
    }
    try { filterTransactionsToActiveMonth_(ss, false); } catch (_) {}
    return { rolled: true, monthKey: currentMonthKey };
  }

  return { rolled: false, monthKey: currentMonthKey };
}

function ensureDashboardCardForecastFormula_(optSs) {
  const ss = optSs || getMasterSpreadsheet_();
  const dash = ss.getSheetByName(PF_CONFIG.SHEETS.DASHBOARD);
  if (!dash) return false;
  const curJ20 = String(dash.getRange("J20").getFormula() || "");
  if (curJ20.indexOf("'_NBE_Cache'!B8") !== -1) return false;

  const nbeCycleMonthFormula = 'IF(ISNUMBER(\'_NBE_Cache\'!B2),TEXT(\'_NBE_Cache\'!B2,"yyyy-mm"),IFERROR(TEXT(DATEVALUE(\'_NBE_Cache\'!B2),"yyyy-mm"),""))';
  const isForecastModeFormula = `AND(${nbeCycleMonthFormula}<>"",${nbeCycleMonthFormula}<$G$3,'_NBE_Cache'!B8>0)`;

  dash.getRange("K19").setFormula(`=IF(${isForecastModeFormula},"🔮 Forecast Mode",IF(J20<=0.01,"✅ Mido Paid",'_NBE_Cache'!B5))`);
  dash.getRange("J20").setFormula(`=IF(${isForecastModeFormula},MAX(0,'_NBE_Cache'!B8-SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"CC Bill Payment")),IF(ISNUMBER(SEARCH("Paid",'_NBE_Cache'!B5)),0,MAX(0,'_NBE_Cache'!B7-SUMIFS(Transactions!$F$2:$F,Transactions!$C$2:$C,$G$3,Transactions!$D$2:$D,"CC Bill Payment"))))`);
  dash.getRange("K20").setFormula(`=IF(${isForecastModeFormula},"Est. (Due ~25th)",'_NBE_Cache'!B4)`);
  dash.getRange("L20").setFormula(`=IF(${isForecastModeFormula},"🔮 Statement pending — showing "&D3&" forecast (EGP "&TEXT('_NBE_Cache'!B8,"#,##0.00")&")",IF(J20<=0.01,"✅ Settled (original share EGP "&TEXT('_NBE_Cache'!B7,"#,##0.00")&")","⏳ Remaining of EGP "&TEXT('_NBE_Cache'!B7,"#,##0.00")&" share"))`);
  SpreadsheetApp.flush();
  return true;
}

function ensureGam3eyaAsset_(optSs) {
  const ss = optSs || getMasterSpreadsheet_();
  const invSheet = ss.getSheetByName(PF_CONFIG.SHEETS.INVESTMENTS);
  if (!invSheet) return false;
  if (String(invSheet.getRange("A8").getValue() || "").trim() === "Gam3eya") return false;

  const C = PF_CONFIG.COLORS;
  const gam3eyaBalFormula = '=SUMIFS($E$13:$E$1000,$C$13:$C$1000,A8,$D$13:$D$1000,"Deposit")-SUMIFS($E$13:$E$1000,$C$13:$C$1000,A8,$D$13:$D$1000,"Withdrawal")';

  invSheet.getRange("A8:F9").setValues([
    [
      "Gam3eya",
      "",
      '=MAX(0,SUMIFS($E$13:$E$1000,$C$13:$C$1000,A8,$D$13:$D$1000,"Deposit")-SUMIFS($E$13:$E$1000,$C$13:$C$1000,A8,$D$13:$D$1000,"Withdrawal"))',
      gam3eyaBalFormula,
      '=D8+SUMIFS($E$13:$E$1000,$C$13:$C$1000,A8,$D$13:$D$1000,"Withdrawal")-SUMIFS($E$13:$E$1000,$C$13:$C$1000,A8,$D$13:$D$1000,"Deposit")',
      '=IF(SUMIFS($E$13:$E$1000,$C$13:$C$1000,A8,$D$13:$D$1000,"Deposit")>0,E8/SUMIFS($E$13:$E$1000,$C$13:$C$1000,A8,$D$13:$D$1000,"Deposit"),0)'
    ],
    ["TOTAL PERSONAL", "", "=SUM(C5:C8)", "=SUM(D5:D8)", "=SUM(E5:E8)", "=IF(C9>0,E9/C9,0)"]
  ]);
  invSheet.getRange("A8:F8").setBackground("#ffffff").setFontWeight("normal");
  invSheet.getRange("A9:F9").setBackground(C.SUBHEADER).setFontWeight("bold");
  invSheet.getRange("C8:E9").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
  invSheet.getRange("F8:F9").setNumberFormat("0.0%");

  const assetRule = SpreadsheetApp.newDataValidation().requireValueInRange(invSheet.getRange("A5:A8"), true).setAllowInvalid(true).build();
  invSheet.getRange("C13:C500").setDataValidation(assetRule);

  const dash = ss.getSheetByName(PF_CONFIG.SHEETS.DASHBOARD);
  if (dash) {
    dash.getRange("L6").setFormula("=I6+'Investments'!D9+'Loans & People'!D13-J20");
    dash.getRange("N15").setFormula("='Investments'!D9");

    const wealthRows = [
      ["USD Cash ($100)", "=Investments!C5", "=Investments!D5", "=Investments!E5", "=Investments!F5", '=IF(K26>0,"💵 Active","✅ Closed")'],
      ["Thndr Cloud", "=Investments!C6", "=Investments!D6", "=Investments!E6", "=Investments!F6", '=IF(K27>0,"📈 Active","✅ Closed")'],
      ["Thndr FI Funds", "=Investments!C7", "=Investments!D7", "=Investments!E7", "=Investments!F7", '=IF(K28>0,"📈 Active","✅ Closed")'],
      ["Gam3eya (جمعية)", "=Investments!C8", "=Investments!D8", "=Investments!E8", "=Investments!F8", '=IF(K29>0.01,"🤝 Saving",IF(K29<-0.01,"⏳ Paying Back","✅ Settled"))'],
      ["Abdo (Loan Receivable)", "='Loans & People'!B5", "='Loans & People'!D5", "='Loans & People'!C5", "=IF(J30>0,L30/J30,0)", "='Loans & People'!F5"],
      ["Dad & Others (Loans)", "='Loans & People'!B13-'Loans & People'!B5", "='Loans & People'!D13-'Loans & People'!D5", "='Loans & People'!C13-'Loans & People'!C5", "=IF(J31>0,L31/J31,0)", '=IF(K31>0.01,"⏳ Owed to Me","✅ Settled")'],
      ["TOTAL WEALTH ASSETS", "=SUM(J26:J31)", "=SUM(K26:K31)", "=Investments!E9", "=IF(Investments!C9>0,Investments!E9/Investments!C9,0)", '=IF(K32>0,"🟢 Growing","—")']
    ];
    dash.getRange("I26:N32").setValues(wealthRows).setVerticalAlignment("middle");
    dash.getRange("I26:N31").setBackground("#ffffff").setFontWeight("normal");
    dash.getRange("I27:N27").setBackground(C.ROW_ALT);
    dash.getRange("I29:N29").setBackground(C.ROW_ALT);
    dash.getRange("I31:N31").setBackground(C.ROW_ALT);
    dash.getRange("I32:N32").setBackground(C.SUBHEADER).setFontWeight("bold");
    dash.getRange("K26:K32").setFontWeight("bold");
    dash.getRange("J26:L32").setNumberFormat(PF_CONFIG.CURRENCY_FORMAT);
    dash.getRange("M26:M32").setNumberFormat("0.0%");
    dash.getRange("N26:N32").setHorizontalAlignment("center");
    dash.getRange("I24:N32").setBorder(true, true, true, true, true, true, C.BORDER, SpreadsheetApp.BorderStyle.SOLID);
    dash.getRange("I24:N32").setBorder(true, true, true, true, null, null, C.PRIMARY, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

    const existingRules = dash.getConditionalFormatRules() || [];
    existingRules.push(
      SpreadsheetApp.newConditionalFormatRule().whenTextContains("Saving").setBackground(C.OK_BG).setFontColor(C.OK_FG).setBold(true).setRanges([dash.getRange("N26:N32")]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextContains("Paying Back").setBackground(C.WARN_BG).setFontColor(C.WARN_FG).setBold(true).setRanges([dash.getRange("N26:N32")]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextContains("Settled").setBackground(C.OK_BG).setFontColor(C.OK_FG).setBold(true).setRanges([dash.getRange("N26:N32")]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextContains("Growing").setBackground(C.OK_BG).setFontColor(C.OK_FG).setBold(true).setRanges([dash.getRange("N26:N32")]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextContains("Owed").setBackground(C.WARN_BG).setFontColor(C.WARN_FG).setBold(true).setRanges([dash.getRange("N26:N32")]).build()
    );
    dash.setConditionalFormatRules(existingRules);
  }

  SpreadsheetApp.flush();
  return true;
}

function ensureCcCashAdvanceSupport_(optSs) {
  const ss = optSs || getMasterSpreadsheet_();
  const dash = ss.getSheetByName(PF_CONFIG.SHEETS.DASHBOARD);
  const txSheet = ss.getSheetByName(PF_CONFIG.SHEETS.TRANSACTIONS);
  if (!dash) return false;
  const curK10 = String(dash.getRange("K10").getFormula() || "");
  if (curK10.indexOf("CC Cash Advance") !== -1) return false;

  const bankExpectedFormula =
    "='_Archive_Store'!B2" +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Income",Transactions!$G$2:$G,"Bank / InstaPay")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Reimbursement",Transactions!$G$2:$G,"Bank / InstaPay")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"CC Cash Advance",Transactions!$G$2:$G,"Bank / InstaPay")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Bank Deposit")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Expense",Transactions!$G$2:$G,"Bank / InstaPay")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"CC Bill Payment",Transactions!$G$2:$G,"Bank / InstaPay")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Cash Withdrawal")' +
    '+SUMIFS(\'Loans & People\'!$E$17:$E,\'Loans & People\'!$D$17:$D,"Repaid to Me",\'Loans & People\'!$F$17:$F,"Bank / InstaPay")' +
    '-SUMIFS(\'Loans & People\'!$E$17:$E,\'Loans & People\'!$D$17:$D,"Lent / Paid for Them",\'Loans & People\'!$F$17:$F,"Bank / InstaPay")' +
    '+SUMIFS(\'Investments\'!$E$13:$E,\'Investments\'!$D$13:$D,"Withdrawal",\'Investments\'!$F$13:$F,"Bank / InstaPay")' +
    '-SUMIFS(\'Investments\'!$E$13:$E,\'Investments\'!$D$13:$D,"Deposit",\'Investments\'!$F$13:$F,"Bank / InstaPay")';

  const cashExpectedFormula =
    "='_Archive_Store'!B3" +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Income",Transactions!$G$2:$G,"Cash")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Reimbursement",Transactions!$G$2:$G,"Cash")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"CC Cash Advance",Transactions!$G$2:$G,"Cash")' +
    '+SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Cash Withdrawal")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Expense",Transactions!$G$2:$G,"Cash")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"CC Bill Payment",Transactions!$G$2:$G,"Cash")' +
    '-SUMIFS(Transactions!$F$2:$F,Transactions!$D$2:$D,"Bank Deposit")' +
    '+SUMIFS(\'Loans & People\'!$E$17:$E,\'Loans & People\'!$D$17:$D,"Repaid to Me",\'Loans & People\'!$F$17:$F,"Cash")' +
    '-SUMIFS(\'Loans & People\'!$E$17:$E,\'Loans & People\'!$D$17:$D,"Lent / Paid for Them",\'Loans & People\'!$F$17:$F,"Cash")' +
    '+SUMIFS(\'Investments\'!$E$13:$E,\'Investments\'!$D$13:$D,"Withdrawal",\'Investments\'!$F$13:$F,"Cash")' +
    '-SUMIFS(\'Investments\'!$E$13:$E,\'Investments\'!$D$13:$D,"Deposit",\'Investments\'!$F$13:$F,"Cash")';

  dash.getRange("K10").setFormula(bankExpectedFormula);
  dash.getRange("K11").setFormula(cashExpectedFormula);
  if (txSheet) {
    const typeRule = SpreadsheetApp.newDataValidation().requireValueInList(PF_CONFIG.TX_TYPES, true).setAllowInvalid(false).build();
    txSheet.getRange("D2:D1000").setDataValidation(typeRule);
  }
  SpreadsheetApp.flush();
  return true;
}

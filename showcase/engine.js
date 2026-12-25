/**
 * PocketLedger Financial Engine (UMD: browser global & Node CommonJS).
 * Pure, zero-dependency accounting, math parsing, reconciliation, forecasting, and rollup logic.
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.PocketLedgerEngine = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const CATEGORIES = [
    "Dining & Groceries",
    "Transit",
    "Housing & Utilities",
    "Learning",
    "Personal",
    "Leisure",
    "Gifts",
    "Giving"
  ];

  const TX_TYPES = [
    "Expense",
    "Income",
    "Reimbursement",
    "Cash Withdrawal",
    "Bank Deposit",
    "CC Bill Payment",
    "CC Cash Advance"
  ];

  const WALLETS = ["Checking", "Cash", "Shared Card"];
  const LOAN_DIRECTIONS = ["Lent / Paid for Them", "Repaid to Me"];
  const LOAN_WALLETS = ["Checking", "Cash", "Shared Card", "Opening Balance"];
  const INV_WALLETS = ["Checking", "Cash", "Opening Principal"];
  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function round2(n) {
    return Math.round(Number(n || 0) * 100) / 100;
  }

  /**
   * Safe recursive-descent arithmetic expression parser (zero eval).
   * Accepts values like "48+24.50", "=120*1.1", "$1,250.00", "-(40+15)".
   */
  function evalSimpleMathExpr(raw) {
    if (typeof raw === "number") return isFinite(raw) ? round2(raw) : NaN;
    const s = String(raw === null || raw === undefined ? "" : raw)
      .replace(/USD|\$|€|£|,/gi, "")
      .replace(/[\u00A0\s]+/g, "")
      .trim();
    if (!s) return NaN;

    const expr = s.startsWith("=") ? s.slice(1) : s;
    if (!/^[0-9+\-*/().]+$/.test(expr)) return NaN;

    const tokens = expr.match(/(\d+(?:\.\d+)?|\+|\-|\*|\/|\(|\))/g);
    if (!tokens || tokens.join("") !== expr) return NaN;

    let pos = 0;
    function peek() { return tokens[pos]; }
    function consume() { return tokens[pos++]; }

    function parseExpression() {
      let val = parseTerm();
      while (peek() === "+" || peek() === "-") {
        const op = consume();
        const rhs = parseTerm();
        val = op === "+" ? val + rhs : val - rhs;
      }
      return val;
    }

    function parseTerm() {
      let val = parseFactor();
      while (peek() === "*" || peek() === "/") {
        const op = consume();
        const rhs = parseFactor();
        if (op === "/") {
          if (rhs === 0) throw new Error("Division by zero");
          val = val / rhs;
        } else {
          val = val * rhs;
        }
      }
      return val;
    }

    function parseFactor() {
      const tok = peek();
      if (tok === "+") { consume(); return parseFactor(); }
      if (tok === "-") { consume(); return -parseFactor(); }
      if (tok === "(") {
        consume();
        const val = parseExpression();
        if (consume() !== ")") throw new Error("Mismatched parentheses");
        return val;
      }
      const num = Number(consume());
      if (!isFinite(num)) throw new Error("Invalid number");
      return num;
    }

    try {
      const out = parseExpression();
      if (pos !== tokens.length || !isFinite(out)) return NaN;
      return round2(out);
    } catch (_) {
      return NaN;
    }
  }

  function toMonthKey(dateStr) {
    const s = String(dateStr || "").trim();
    const m = s.match(/^(\d{4})-(\d{2})/);
    return m ? `${m[1]}-${m[2]}` : "";
  }

  function formatMonthLabel(monthKey) {
    const m = String(monthKey || "").match(/^(\d{4})-(\d{2})$/);
    if (!m) return String(monthKey || "");
    const idx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
    return `${MONTH_NAMES[idx]} ${m[1]}`;
  }

  function formatShortMonth(monthKey) {
    const m = String(monthKey || "").match(/^(\d{4})-(\d{2})$/);
    if (!m) return String(monthKey || "");
    const idx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
    return `${SHORT_MONTHS[idx]} '${m[1].slice(2)}`;
  }

  function normalizePersonName(name) {
    const raw = String(name || "").replace(/[\u00A0\s]+/g, " ").trim();
    if (!raw) return "";
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }

  function normalizeTransactionPayload(payload) {
    const p = payload || {};
    const rawType = String(p.type || "Expense").trim();
    const type = TX_TYPES.indexOf(rawType) !== -1 ? rawType : "Expense";
    const rawCat = String(p.category || "").trim();
    const rawWallet = String(p.wallet || "").trim();
    const rawDetails = String(p.details || "").trim();

    if (type === "Cash Withdrawal") {
      return {
        type,
        category: "Transfer",
        wallet: "Checking",
        details: rawDetails || "ATM Cash Withdrawal",
        affectsBudget: false
      };
    }
    if (type === "Bank Deposit") {
      return {
        type,
        category: "Transfer",
        wallet: "Cash",
        details: rawDetails || "Cash Deposit to Checking",
        affectsBudget: false
      };
    }
    if (type === "CC Bill Payment") {
      return {
        type,
        category: "Transfer",
        wallet: rawWallet === "Cash" ? "Cash" : "Checking",
        details: rawDetails || "Shared Card Statement Payment",
        affectsBudget: false
      };
    }
    if (type === "CC Cash Advance") {
      return {
        type,
        category: "Transfer",
        wallet: rawWallet === "Cash" ? "Cash" : "Checking",
        details: rawDetails || "Shared Card Cash Advance",
        affectsBudget: false
      };
    }
    if (type === "Income") {
      return {
        type,
        category: "Salary / Income",
        wallet: rawWallet === "Cash" ? "Cash" : "Checking",
        details: rawDetails || "Income",
        affectsBudget: false
      };
    }
    return {
      type,
      category: rawCat || "Personal",
      wallet: WALLETS.indexOf(rawWallet) !== -1 ? rawWallet : "Checking",
      details: rawDetails || rawCat || "Expense",
      affectsBudget: true
    };
  }

  function computeWalletBalances(params) {
    const p = params || {};
    const bankAnchor = Number(p.bankAnchor || 0);
    const cashAnchor = Number(p.cashAnchor || 0);
    const transactions = p.transactions || [];
    const loans = p.loans || [];
    const investments = p.investments || [];

    let bankDelta = 0;
    let cashDelta = 0;

    transactions.forEach(tx => {
      const amt = Number(tx.amount || 0);
      if (!isFinite(amt) || amt === 0) return;
      const type = String(tx.type || "").trim();
      const wallet = String(tx.wallet || "").trim();

      if (type === "Income" || type === "Reimbursement" || type === "CC Cash Advance") {
        if (wallet === "Checking") bankDelta += amt;
        else if (wallet === "Cash") cashDelta += amt;
      } else if (type === "Expense" || type === "CC Bill Payment") {
        if (wallet === "Checking") bankDelta -= amt;
        else if (wallet === "Cash") cashDelta -= amt;
      } else if (type === "Cash Withdrawal") {
        bankDelta -= amt;
        cashDelta += amt;
      } else if (type === "Bank Deposit") {
        cashDelta -= amt;
        bankDelta += amt;
      }
    });

    loans.forEach(loan => {
      const amt = Number(loan.amount || 0);
      if (!isFinite(amt) || amt === 0) return;
      const dir = String(loan.direction || "").trim();
      const wallet = String(loan.wallet || "").trim();
      const sign = dir === "Repaid to Me" ? 1 : (dir === "Lent / Paid for Them" ? -1 : 0);
      if (wallet === "Checking") bankDelta += sign * amt;
      else if (wallet === "Cash") cashDelta += sign * amt;
    });

    investments.forEach(inv => {
      const amt = Number(inv.amount || 0);
      if (!isFinite(amt) || amt === 0) return;
      const action = String(inv.action || "").trim();
      const wallet = String(inv.wallet || "").trim();
      const sign = action === "Withdrawal" ? 1 : (action === "Deposit" ? -1 : 0);
      if (wallet === "Checking") bankDelta += sign * amt;
      else if (wallet === "Cash") cashDelta += sign * amt;
    });

    return {
      expectedBank: round2(bankAnchor + bankDelta),
      expectedCash: round2(cashAnchor + cashDelta),
      bankDelta: round2(bankDelta),
      cashDelta: round2(cashDelta)
    };
  }

  function computeCalibratedAnchor(currentAnchor, currentExpected, targetActual) {
    const diff = Number(targetActual || 0) - Number(currentExpected || 0);
    return round2(Number(currentAnchor || 0) + diff);
  }

  function computeRemainingCardDue(baseDue, ccPaymentsThisMonth, paymentStatus) {
    if (/paid/i.test(String(paymentStatus || ""))) return 0;
    const due = Number(baseDue || 0) - Number(ccPaymentsThisMonth || 0);
    return Math.max(0, round2(due));
  }

  function computeEffectiveCardDue(params) {
    const p = params || {};
    const activeMonthKey = String(p.activeMonthKey || "").trim();
    const cycleMonthKey = String(p.cardActiveCycleMonth || "").trim();
    const paymentStatus = String(p.cardPaymentStatus || "Pending").trim();
    const activeShareDue = Number(p.cardActiveShareDue || 0);
    const nextForecast = Number(p.cardNextForecast || 0);
    const ccPaidThisMonth = Number(p.ccPaidThisMonth || 0);
    const dueDate = String(p.cardDueDate || "").trim();
    const forceForecast = p.forceForecast === true;

    const useForecast = (forceForecast && nextForecast > 0) ||
      Boolean(cycleMonthKey && activeMonthKey && cycleMonthKey < activeMonthKey && nextForecast > 0);

    if (useForecast) {
      const m = activeMonthKey.match(/^(\d{4})-(\d{2})$/);
      const y = m ? m[1] : "2026";
      const mIdx = m ? Math.max(0, Math.min(11, parseInt(m[2], 10) - 1)) : 11;
      return {
        amountDue: Math.max(0, round2(nextForecast - ccPaidThisMonth)),
        isForecast: true,
        displayCycle: `${MONTH_NAMES[mIdx]} ${y} (Forecast)`,
        dueDate: `${SHORT_MONTHS[mIdx]} 25, ${y} (Est.)`,
        baseAmount: round2(nextForecast)
      };
    }

    return {
      amountDue: computeRemainingCardDue(activeShareDue, ccPaidThisMonth, paymentStatus),
      isForecast: false,
      displayCycle: formatMonthLabel(cycleMonthKey || activeMonthKey),
      dueDate: dueDate || "25th of month",
      baseAmount: round2(activeShareDue)
    };
  }

  function computeMonthlySummary(transactions, targetMonthKey) {
    let totalIncome = 0;
    let totalSpend = 0;
    let ccBillPaid = 0;
    const spentByCategory = {};
    const spendByWallet = { Checking: 0, Cash: 0, "Shared Card": 0 };
    const target = String(targetMonthKey || "").trim();

    (transactions || []).forEach(tx => {
      if (!tx) return;
      const mKey = String(tx.monthKey || "").trim() || toMonthKey(tx.date);
      if (target && mKey !== target) return;
      const type = String(tx.type || "").trim();
      const cat = String(tx.category || "").trim();
      const wallet = String(tx.wallet || "").trim();
      const amt = Number(tx.amount || 0);
      if (!isFinite(amt)) return;

      if (type === "Income") {
        totalIncome += amt;
      } else if (type === "Expense") {
        totalSpend += amt;
        if (cat) spentByCategory[cat] = round2((spentByCategory[cat] || 0) + amt);
        if (Object.prototype.hasOwnProperty.call(spendByWallet, wallet)) {
          spendByWallet[wallet] = round2(spendByWallet[wallet] + amt);
        }
      } else if (type === "Reimbursement") {
        totalSpend -= amt;
        if (cat) spentByCategory[cat] = round2((spentByCategory[cat] || 0) - amt);
        if (Object.prototype.hasOwnProperty.call(spendByWallet, wallet)) {
          spendByWallet[wallet] = round2(spendByWallet[wallet] - amt);
        }
      } else if (type === "CC Bill Payment") {
        ccBillPaid += amt;
      }
    });

    return {
      totalIncome: round2(totalIncome),
      totalSpend: round2(totalSpend),
      netSaved: round2(totalIncome - totalSpend),
      ccBillPaid: round2(ccBillPaid),
      spentByCategory,
      spendByWallet
    };
  }

  function evaluateBudgetStatuses(budgets, spentByCategory, monthProgress, fastPaceMargin) {
    const progress = typeof monthProgress === "number" && isFinite(monthProgress) ? monthProgress : 0.5;
    const margin = typeof fastPaceMargin === "number" && isFinite(fastPaceMargin) ? fastPaceMargin : 0.15;

    return (budgets || []).map(b => {
      const category = String(b.category || "").trim();
      const budget = Number(b.budget || 0);
      const warnPct = Number(b.warnPct || 0.8);
      const spent = round2((spentByCategory && spentByCategory[category]) || 0);
      const remaining = round2(budget - spent);
      const pct = budget > 0 ? spent / budget : 0;

      let status = "On Track";
      let severity = "ok";
      if (budget <= 0) {
        status = "Unbudgeted";
        severity = "none";
      } else if (pct >= 1) {
        status = "Over Budget";
        severity = "over";
      } else if (pct >= warnPct) {
        status = "Near Limit";
        severity = "warn";
      } else if (progress > 0 && progress < 1 && pct > progress + margin) {
        status = "Fast Pace";
        severity = "pace";
      }

      return {
        category,
        budget,
        warnPct,
        spent,
        remaining,
        pct,
        status,
        severity,
        shouldWarn80: budget > 0 && pct >= warnPct && pct < 1,
        shouldWarn100: budget > 0 && pct >= 1
      };
    });
  }

  function computeRecurringStatuses(recurringBills, transactions, monthKey, currentDay) {
    const day = typeof currentDay === "number" && isFinite(currentDay) ? currentDay : 18;
    const target = String(monthKey || "").trim();
    const monthExpenses = (transactions || []).filter(tx => {
      const mk = String(tx.monthKey || "").trim() || toMonthKey(tx.date);
      return mk === target && tx.type === "Expense";
    });

    return (recurringBills || []).map(bill => {
      const kw = String(bill.keyword || "").trim().toLowerCase();
      const paid = monthExpenses.reduce((sum, tx) => {
        const text = `${tx.details || ""} ${tx.notes || ""}`.toLowerCase();
        return kw && text.indexOf(kw) !== -1 ? sum + Number(tx.amount || 0) : sum;
      }, 0);
      const expected = Number(bill.expected || 0);
      let status = "Upcoming";
      let severity = "upcoming";
      if (paid >= expected * 0.5 && expected > 0) {
        status = "Paid";
        severity = "ok";
      } else if (day > Number(bill.dueDay || 31)) {
        status = "Check Due";
        severity = "warn";
      }
      return {
        name: bill.name,
        category: bill.category,
        expected: round2(expected),
        paid: round2(paid),
        dueDay: Number(bill.dueDay || 1),
        keyword: bill.keyword,
        status,
        severity
      };
    });
  }

  function computeLoanSummary(loans) {
    const map = {};
    (loans || []).forEach(l => {
      const person = normalizePersonName(l.person);
      if (!person) return;
      if (!map[person]) {
        map[person] = { person, lent: 0, repaid: 0, lastDate: "" };
      }
      const amt = Number(l.amount || 0);
      if (!isFinite(amt)) return;
      if (l.direction === "Lent / Paid for Them") map[person].lent += amt;
      else if (l.direction === "Repaid to Me") map[person].repaid += amt;
      if (l.date && (!map[person].lastDate || l.date > map[person].lastDate)) {
        map[person].lastDate = l.date;
      }
    });

    const rows = Object.keys(map)
      .sort()
      .map(name => {
        const item = map[name];
        const netOwed = round2(item.lent - item.repaid);
        let status = "Settled";
        if (netOwed > 0.01) status = "Owed to Me";
        else if (netOwed < -0.01) status = "I Owe Them";
        return {
          person: name,
          lent: round2(item.lent),
          repaid: round2(item.repaid),
          netOwed,
          lastDate: item.lastDate,
          status
        };
      });

    const totalLent = round2(rows.reduce((s, r) => s + r.lent, 0));
    const totalRepaid = round2(rows.reduce((s, r) => s + r.repaid, 0));
    const totalOwed = round2(rows.reduce((s, r) => s + r.netOwed, 0));
    return { rows, totalLent, totalRepaid, totalOwed };
  }

  function computePortfolioSummary(assetsConfig, investments) {
    const rows = (assetsConfig || []).map(cfg => {
      const name = cfg.name;
      let deposits = 0;
      let withdrawals = 0;
      (investments || []).forEach(inv => {
        if (inv.asset !== name) return;
        const amt = Number(inv.amount || 0);
        if (!isFinite(amt)) return;
        if (inv.action === "Deposit") deposits += amt;
        else if (inv.action === "Withdrawal") withdrawals += amt;
      });
      const isCircle = Boolean(cfg.isSavingsCircle);
      const netPrincipal = Math.max(0, round2(deposits - withdrawals));
      const marketValue = isCircle
        ? round2(deposits - withdrawals)
        : round2(cfg.marketValue);
      const profit = round2(marketValue + withdrawals - deposits);
      const roi = !isCircle && deposits > 0 ? profit / deposits : 0;

      let status = "Active";
      if (isCircle) {
        if (marketValue > 0.01) status = "Saving";
        else if (marketValue < -0.01) status = "Remaining to Pay";
        else status = "Settled";
      } else if (marketValue <= 0.01) {
        status = "Closed";
      }

      return {
        asset: name,
        kind: cfg.kind || "Asset",
        isSavingsCircle: isCircle,
        deposits: round2(deposits),
        withdrawals: round2(withdrawals),
        netPrincipal,
        marketValue,
        profit,
        roi,
        status
      };
    });

    return {
      rows,
      totalPrincipal: round2(rows.reduce((s, r) => s + r.netPrincipal, 0)),
      totalMarketValue: round2(rows.reduce((s, r) => s + r.marketValue, 0)),
      totalProfit: round2(rows.reduce((s, r) => s + r.profit, 0))
    };
  }

  function computeYearlyRollup(archiveMonths, transactions) {
    const byMonth = {};
    (archiveMonths || []).forEach(m => {
      byMonth[m.monthKey] = {
        monthKey: m.monthKey,
        label: formatShortMonth(m.monthKey),
        income: round2(m.income),
        expenses: round2(m.expenses),
        source: "archive"
      };
    });

    const liveKeys = new Set();
    (transactions || []).forEach(tx => {
      const mk = String(tx.monthKey || "").trim() || toMonthKey(tx.date);
      if (mk) liveKeys.add(mk);
    });

    Array.from(liveKeys).sort().forEach(mk => {
      const sum = computeMonthlySummary(transactions, mk);
      byMonth[mk] = {
        monthKey: mk,
        label: formatShortMonth(mk),
        income: sum.totalIncome,
        expenses: sum.totalSpend,
        source: "live"
      };
    });

    let cumulative = 0;
    const months = Object.keys(byMonth).sort().map(mk => {
      const item = byMonth[mk];
      const net = round2(item.income - item.expenses);
      cumulative = round2(cumulative + net);
      return {
        monthKey: mk,
        year: parseInt(mk.slice(0, 4), 10),
        label: item.label,
        income: item.income,
        expenses: item.expenses,
        net,
        cumulative,
        source: item.source
      };
    });

    const totalIncome = round2(months.reduce((s, m) => s + m.income, 0));
    const totalExpenses = round2(months.reduce((s, m) => s + m.expenses, 0));
    const totalNet = round2(totalIncome - totalExpenses);
    const savingsRate = totalIncome > 0 ? totalNet / totalIncome : 0;

    return {
      months,
      totals: { totalIncome, totalExpenses, totalNet, savingsRate }
    };
  }

  function createDefaultDemoState() {
    return {
      activeMonthKey: "2026-12",
      referenceDay: 18,
      monthProgress: 18 / 31,
      bankAnchor: 8250,
      cashAnchor: 340,
      actualBank: 15980.60,
      actualCash: 279.50,
      fastPaceMargin: 0.15,
      card: {
        activeCycleMonth: "2026-11",
        dueDate: "Dec 25, 2026",
        paymentStatus: "Pending",
        totalStatementBill: 1840.00,
        activeShareDue: 780.00,
        nextForecast: 925.50,
        forceForecast: true
      },
      budgets: [
        { category: "Dining & Groceries", budget: 600, warnPct: 0.8 },
        { category: "Transit", budget: 240, warnPct: 0.8 },
        { category: "Housing & Utilities", budget: 1850, warnPct: 0.8 },
        { category: "Learning", budget: 180, warnPct: 0.8 },
        { category: "Personal", budget: 480, warnPct: 0.8 },
        { category: "Leisure", budget: 320, warnPct: 0.8 },
        { category: "Gifts", budget: 150, warnPct: 0.8 },
        { category: "Giving", budget: 180, warnPct: 0.8 }
      ],
      recurring: [
        { name: "Apartment Rent Share", category: "Housing & Utilities", expected: 1500, dueDay: 1, keyword: "rent" },
        { name: "Fiber Internet", category: "Housing & Utilities", expected: 70, dueDay: 8, keyword: "fiber" },
        { name: "Electricity & Water", category: "Housing & Utilities", expected: 140, dueDay: 12, keyword: "electric" },
        { name: "Gym Membership", category: "Personal", expected: 55, dueDay: 10, keyword: "gym" },
        { name: "Cloud Storage & Apps", category: "Learning", expected: 25, dueDay: 15, keyword: "cloud" },
        { name: "Streaming Bundle", category: "Leisure", expected: 22, dueDay: 22, keyword: "stream" }
      ],
      archiveMonths: [
        { monthKey: "2026-07", income: 5200, expenses: 3780 },
        { monthKey: "2026-08", income: 5200, expenses: 4120 },
        { monthKey: "2026-09", income: 5450, expenses: 3890 }
      ],
      assets: [
        { name: "USD Reserve", kind: "Cash Reserve", marketValue: 2500, isSavingsCircle: false },
        { name: "Index ETF", kind: "Brokerage", marketValue: 11420, isSavingsCircle: false },
        { name: "Treasury Fund", kind: "Fixed Income", marketValue: 6380, isSavingsCircle: false },
        { name: "Savings Circle", kind: "Group Pool", marketValue: 0, isSavingsCircle: true }
      ],
      transactions: [
        // October 2026
        { id: "tx-101", date: "2026-10-01", monthKey: "2026-10", type: "Income", category: "Salary / Income", amount: 5400, wallet: "Checking", details: "October Payroll", notes: "Direct deposit" },
        { id: "tx-102", date: "2026-10-02", monthKey: "2026-10", type: "Expense", category: "Housing & Utilities", amount: 1500, wallet: "Checking", details: "Apartment Rent Share", notes: "Monthly transfer" },
        { id: "tx-103", date: "2026-10-09", monthKey: "2026-10", type: "Expense", category: "Dining & Groceries", amount: 468.50, wallet: "Shared Card", details: "October Groceries", notes: "Weekly markets" },
        { id: "tx-104", date: "2026-10-14", monthKey: "2026-10", type: "Expense", category: "Transit", amount: 192.00, wallet: "Checking", details: "Commuter Pass & Rides", notes: "" },
        { id: "tx-105", date: "2026-10-19", monthKey: "2026-10", type: "Expense", category: "Personal", amount: 340.00, wallet: "Shared Card", details: "Autumn Apparel & Gym", notes: "" },
        { id: "tx-106", date: "2026-10-24", monthKey: "2026-10", type: "Expense", category: "Leisure", amount: 245.00, wallet: "Checking", details: "Concert & Weekend Cafe", notes: "" },
        { id: "tx-107", date: "2026-10-27", monthKey: "2026-10", type: "CC Bill Payment", category: "Transfer", amount: 808.50, wallet: "Checking", details: "Shared Card Payment", notes: "Cleared October share" },
        { id: "tx-108", date: "2026-10-28", monthKey: "2026-10", type: "Expense", category: "Learning", amount: 120.00, wallet: "Checking", details: "Technical Books", notes: "" },

        // November 2026
        { id: "tx-201", date: "2026-11-01", monthKey: "2026-11", type: "Income", category: "Salary / Income", amount: 5400, wallet: "Checking", details: "November Payroll", notes: "Direct deposit" },
        { id: "tx-202", date: "2026-11-01", monthKey: "2026-11", type: "Expense", category: "Housing & Utilities", amount: 1500, wallet: "Checking", details: "Apartment Rent Share", notes: "" },
        { id: "tx-203", date: "2026-11-08", monthKey: "2026-11", type: "Expense", category: "Housing & Utilities", amount: 198.40, wallet: "Checking", details: "Fiber Internet & Electric", notes: "" },
        { id: "tx-204", date: "2026-11-12", monthKey: "2026-11", type: "Expense", category: "Dining & Groceries", amount: 512.30, wallet: "Shared Card", details: "Fresh Market & Dining", notes: "" },
        { id: "tx-205", date: "2026-11-15", monthKey: "2026-11", type: "Expense", category: "Transit", amount: 164.00, wallet: "Checking", details: "Metro & Fuel", notes: "" },
        { id: "tx-206", date: "2026-11-20", monthKey: "2026-11", type: "Expense", category: "Personal", amount: 267.70, wallet: "Shared Card", details: "Gym & Household Goods", notes: "" },
        { id: "tx-207", date: "2026-11-23", monthKey: "2026-11", type: "Expense", category: "Gifts", amount: 110.00, wallet: "Checking", details: "Host Gift", notes: "" },
        { id: "tx-208", date: "2026-11-26", monthKey: "2026-11", type: "Expense", category: "Leisure", amount: 295.00, wallet: "Checking", details: "Cinema & Dinner Out", notes: "" },

        // December 2026 (active month, day 18 of 31 -> 58.1% progress)
        { id: "tx-301", date: "2026-12-01", monthKey: "2026-12", type: "Income", category: "Salary / Income", amount: 5600, wallet: "Checking", details: "December Payroll", notes: "Includes Q4 stipend" },
        { id: "tx-302", date: "2026-12-01", monthKey: "2026-12", type: "Expense", category: "Housing & Utilities", amount: 1500, wallet: "Checking", details: "Apartment Rent Share", notes: "Paid via bank transfer" },
        { id: "tx-303", date: "2026-12-03", monthKey: "2026-12", type: "Cash Withdrawal", category: "Transfer", amount: 200, wallet: "Checking", details: "ATM Cash Withdrawal", notes: "Pocket cash refill" },
        { id: "tx-304", date: "2026-12-05", monthKey: "2026-12", type: "Expense", category: "Dining & Groceries", amount: 215.40, wallet: "Shared Card", details: "Corner Market Groceries", notes: "Weekly restock" },
        { id: "tx-305", date: "2026-12-07", monthKey: "2026-12", type: "Expense", category: "Transit", amount: 124.00, wallet: "Checking", details: "Monthly Rail Pass", notes: "" },
        { id: "tx-306", date: "2026-12-08", monthKey: "2026-12", type: "Expense", category: "Housing & Utilities", amount: 70.00, wallet: "Checking", details: "Fiber Internet", notes: "Autopay" },
        { id: "tx-307", date: "2026-12-10", monthKey: "2026-12", type: "Expense", category: "Personal", amount: 55.00, wallet: "Checking", details: "Gym Membership", notes: "Recurring" },
        { id: "tx-308", date: "2026-12-11", monthKey: "2026-12", type: "Expense", category: "Dining & Groceries", amount: 142.60, wallet: "Shared Card", details: "Bakery & Bistro", notes: "" },
        { id: "tx-309", date: "2026-12-12", monthKey: "2026-12", type: "Expense", category: "Housing & Utilities", amount: 128.50, wallet: "Checking", details: "Electricity & Water", notes: "Winter utility bill" },
        { id: "tx-310", date: "2026-12-13", monthKey: "2026-12", type: "Expense", category: "Personal", amount: 210.00, wallet: "Shared Card", details: "Winter Coat & Essentials", notes: "" },
        { id: "tx-311", date: "2026-12-14", monthKey: "2026-12", type: "Expense", category: "Dining & Groceries", amount: 75.50, wallet: "Cash", details: "Farmers Market Produce", notes: "Cash booth" },
        { id: "tx-312", date: "2026-12-15", monthKey: "2026-12", type: "Expense", category: "Learning", amount: 25.00, wallet: "Checking", details: "Cloud Storage & Apps", notes: "Developer suite" },
        { id: "tx-313", date: "2026-12-15", monthKey: "2026-12", type: "Expense", category: "Leisure", amount: 162.00, wallet: "Shared Card", details: "Weekend Theater & Coffee", notes: "" },
        { id: "tx-314", date: "2026-12-16", monthKey: "2026-12", type: "Reimbursement", category: "Leisure", amount: 42.00, wallet: "Checking", details: "Sam ticket split", notes: "Offset Leisure spend" },
        { id: "tx-315", date: "2026-12-17", monthKey: "2026-12", type: "Expense", category: "Gifts", amount: 96.00, wallet: "Checking", details: "Holiday Book Gift", notes: "" },
        { id: "tx-316", date: "2026-12-17", monthKey: "2026-12", type: "Expense", category: "Giving", amount: 80.00, wallet: "Checking", details: "Food Pantry Donation", notes: "" }
      ],
      loans: [
        { id: "ln-1", date: "2026-10-12", person: "Sam", direction: "Lent / Paid for Them", amount: 650, wallet: "Opening Balance", notes: "Shared travel booking" },
        { id: "ln-2", date: "2026-11-18", person: "Sam", direction: "Repaid to Me", amount: 250, wallet: "Checking", notes: "Partial repayment" },
        { id: "ln-3", date: "2026-11-29", person: "Jordan", direction: "Lent / Paid for Them", amount: 320, wallet: "Checking", notes: "Hardware cable order" },
        { id: "ln-4", date: "2026-12-06", person: "Taylor", direction: "Lent / Paid for Them", amount: 185, wallet: "Cash", notes: "Split dinner & cab" },
        { id: "ln-5", date: "2026-12-14", person: "Jordan", direction: "Repaid to Me", amount: 120, wallet: "Checking", notes: "First transfer back" }
      ],
      investments: [
        { id: "inv-1", date: "2026-09-01", asset: "USD Reserve", action: "Deposit", amount: 2500, wallet: "Opening Principal", notes: "Emergency cash buffer" },
        { id: "inv-2", date: "2026-09-01", asset: "Index ETF", action: "Deposit", amount: 10000, wallet: "Opening Principal", notes: "Global equity core" },
        { id: "inv-3", date: "2026-10-05", asset: "Index ETF", action: "Deposit", amount: 600, wallet: "Checking", notes: "Monthly allocation" },
        { id: "inv-4", date: "2026-09-01", asset: "Treasury Fund", action: "Deposit", amount: 6000, wallet: "Opening Principal", notes: "Short-duration T-bills" },
        { id: "inv-5", date: "2026-10-10", asset: "Savings Circle", action: "Deposit", amount: 250, wallet: "Checking", notes: "Cycle 1 of 8" },
        { id: "inv-6", date: "2026-11-10", asset: "Savings Circle", action: "Deposit", amount: 250, wallet: "Checking", notes: "Cycle 2 of 8" },
        { id: "inv-7", date: "2026-12-10", asset: "Savings Circle", action: "Deposit", amount: 250, wallet: "Checking", notes: "Cycle 3 of 8" }
      ]
    };
  }

  return {
    CATEGORIES,
    TX_TYPES,
    WALLETS,
    LOAN_DIRECTIONS,
    LOAN_WALLETS,
    INV_WALLETS,
    MONTH_NAMES,
    SHORT_MONTHS,
    round2,
    evalSimpleMathExpr,
    toMonthKey,
    formatMonthLabel,
    formatShortMonth,
    normalizePersonName,
    normalizeTransactionPayload,
    computeWalletBalances,
    computeCalibratedAnchor,
    computeRemainingCardDue,
    computeEffectiveCardDue,
    computeMonthlySummary,
    evaluateBudgetStatuses,
    computeRecurringStatuses,
    computeLoanSummary,
    computePortfolioSummary,
    computeYearlyRollup,
    createDefaultDemoState
  };
});

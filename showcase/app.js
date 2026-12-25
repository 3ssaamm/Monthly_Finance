(function () {
  "use strict";

  const E = window.PocketLedgerEngine;
  const STORAGE_KEY = "pl_demo_state_v1";
  const THEME_KEY = "pl_theme";

  let state = loadState();
  let selectedTxType = "Expense";
  let prevTxType = "Expense";
  let autoFilledCcVal = "";
  let selectedTxCat = "Dining & Groceries";
  let selectedTxWallet = "Checking";
  let selectedInvAsset = "Index ETF";
  let selectedInvWallet = "Checking";
  let toastTimer = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.transactions) && Array.isArray(parsed.budgets)) {
          return parsed;
        }
      }
    } catch (_) {}
    return E.createDefaultDemoState();
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
  }

  function fmt(n) {
    const num = Number(n || 0);
    const sign = num < 0 ? "-" : "";
    return `${sign}$${Math.abs(num).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function esc(v) {
    return String(v === null || v === undefined ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function defaultDateForActiveMonth() {
    const mk = state.activeMonthKey || "2026-12";
    const d = mk === "2026-12" ? "18" : "15";
    return `${mk}-${d}`;
  }

  function flashElements(ids) {
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.remove("flash");
      void el.offsetWidth;
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 1400);
    });
  }

  function showToast(msg, level, actionLabel, onAction) {
    const el = document.getElementById("toast");
    const txt = document.getElementById("toastText");
    const act = document.getElementById("toastAction");
    if (!el || !txt || !act) return;

    txt.textContent = msg;
    el.className = `toast visible ${level || "ok"}`;

    if (actionLabel && typeof onAction === "function") {
      act.textContent = actionLabel;
      act.classList.remove("hidden");
      act.onclick = () => onAction();
    } else {
      act.classList.add("hidden");
      act.onclick = null;
    }

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove("visible");
    }, 6500);
  }

  function openAlertEmailPreview(triggeredList) {
    const dialog = document.getElementById("alertEmailDialog");
    const meta = document.getElementById("emailMeta");
    const content = document.getElementById("emailContent");
    if (!dialog || !meta || !content) return;

    const list = Array.isArray(triggeredList) && triggeredList.length
      ? triggeredList
      : computeDerived().budgetStatuses.filter(b => b.shouldWarn80 || b.shouldWarn100);

    const names = list.map(b => b.category).join(", ") || "No active warnings";
    meta.innerHTML = [
      `<div><strong>To:</strong> alex.rivera@example.com</div>`,
      `<div><strong>From:</strong> PocketLedger Alerts &lt;alerts@pocketledger.local&gt;</div>`,
      `<div><strong>Subject:</strong> Budget Alert (${esc(state.activeMonthKey)}): ${esc(names)}</div>`
    ].join("");

    if (!list.length) {
      content.innerHTML = "<p style='margin:0;color:var(--muted);'>All categories are currently below their 80% alert threshold.</p>";
    } else {
      const rows = list.map(a => {
        const cls = a.severity === "over" ? "state-danger" : "state-warn";
        return `<tr>
          <td style="font-weight:600;">${esc(a.category)}</td>
          <td class="num">${fmt(a.spent)}</td>
          <td class="num">${fmt(a.budget)}</td>
          <td class="num">${fmt(a.remaining)}</td>
          <td class="${cls}" style="font-weight:600;">${(a.pct * 100).toFixed(1)}% (${esc(a.status)})</td>
        </tr>`;
      }).join("");
      content.innerHTML = `
        <p style="margin:0 0 10px;">One or more spending categories crossed your configured budget threshold for ${esc(E.formatMonthLabel(state.activeMonthKey))}:</p>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Category</th><th class="num">Spent</th><th class="num">Budget</th><th class="num">Left</th><th>Status</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <p style="margin:12px 0 0;font-size:12px;color:var(--muted);">Alert keys are stored per month, category, and tier (80% / 100%) so duplicate emails are never sent.</p>
      `;
    }

    dialog.showModal();
  }

  function computeDerived() {
    const wallet = E.computeWalletBalances({
      bankAnchor: state.bankAnchor,
      cashAnchor: state.cashAnchor,
      transactions: state.transactions,
      loans: state.loans,
      investments: state.investments
    });
    const summary = E.computeMonthlySummary(state.transactions, state.activeMonthKey);
    const monthProgress = state.activeMonthKey === "2026-12" ? state.monthProgress : 1;
    const budgetStatuses = E.evaluateBudgetStatuses(
      state.budgets,
      summary.spentByCategory,
      monthProgress,
      state.fastPaceMargin
    );
    const recurringStatuses = E.computeRecurringStatuses(
      state.recurring,
      state.transactions,
      state.activeMonthKey,
      state.activeMonthKey === "2026-12" ? state.referenceDay : 31
    );
    const loanSummary = E.computeLoanSummary(state.loans);
    const portfolio = E.computePortfolioSummary(state.assets, state.investments);
    const cardInfo = E.computeEffectiveCardDue({
      activeMonthKey: state.activeMonthKey,
      cardActiveCycleMonth: state.card.activeCycleMonth,
      cardPaymentStatus: state.card.paymentStatus,
      cardActiveShareDue: state.card.activeShareDue,
      cardNextForecast: state.card.nextForecast,
      ccPaidThisMonth: summary.ccBillPaid,
      cardDueDate: state.card.dueDate,
      forceForecast: state.card.forceForecast
    });
    const rollup = E.computeYearlyRollup(state.archiveMonths, state.transactions);

    const liquidCash = E.round2(wallet.expectedBank + wallet.expectedCash);
    const netWorth = E.round2(liquidCash + portfolio.totalMarketValue + loanSummary.totalOwed - cardInfo.amountDue);
    const totalBudget = E.round2(state.budgets.reduce((s, b) => s + Number(b.budget || 0), 0));
    const daysLeft = state.activeMonthKey === "2026-12" ? Math.max(1, 31 - state.referenceDay) : 0;
    const safePerDay = daysLeft > 0 ? Math.max(0, E.round2((totalBudget - summary.totalSpend) / daysLeft)) : 0;

    return {
      wallet,
      summary,
      monthProgress,
      budgetStatuses,
      recurringStatuses,
      loanSummary,
      portfolio,
      cardInfo,
      rollup,
      liquidCash,
      netWorth,
      totalBudget,
      daysLeft,
      safePerDay
    };
  }

  function renderChipGroup(containerId, items, activeValue, onSelect) {
    const host = document.getElementById(containerId);
    if (!host) return;
    host.innerHTML = "";
    items.forEach(item => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip" + (item === activeValue ? " active" : "");
      btn.textContent = item;
      btn.addEventListener("click", () => onSelect(item));
      host.appendChild(btn);
    });
  }

  function syncPhoneTxVisibility(d) {
    const catGroup = document.getElementById("txCategoryGroup");
    const walletGroup = document.getElementById("txWalletGroup");
    const hintEl = document.getElementById("txHint");
    const quickEl = document.getElementById("ccQuickFill");
    const amtInput = document.getElementById("txAmount");

    let wallets = E.WALLETS.slice();
    let showCat = true;
    let showWallet = true;
    let hint = "";

    if (selectedTxType === "Cash Withdrawal") {
      showCat = false;
      showWallet = false;
      hint = "Moves cash from Checking to Cash on Hand. Excluded from spending totals.";
    } else if (selectedTxType === "Bank Deposit") {
      showCat = false;
      showWallet = false;
      hint = "Moves cash from Cash on Hand to Checking. Excluded from spending totals.";
    } else if (selectedTxType === "CC Bill Payment") {
      showCat = false;
      wallets = ["Checking", "Cash"];
      if (selectedTxWallet === "Shared Card") selectedTxWallet = "Checking";
      hint = d.cardInfo.isForecast
        ? `Statement pending: forecast share due is ${fmt(d.cardInfo.amountDue)}. Pre-filled below.`
        : `Statement issued: your share due is ${fmt(d.cardInfo.amountDue)}. Pre-filled below.`;

      quickEl.innerHTML = "";
      const opts = [];
      if (d.cardInfo.amountDue > 0) {
        opts.push({
          label: `${d.cardInfo.isForecast ? "Forecast" : "My Share"} (${fmt(d.cardInfo.amountDue)})`,
          val: d.cardInfo.amountDue.toFixed(2)
        });
      }
      if (state.card.totalStatementBill > d.cardInfo.amountDue) {
        opts.push({
          label: `Full Bill (${fmt(state.card.totalStatementBill)})`,
          val: state.card.totalStatementBill.toFixed(2)
        });
      }
      if (opts.length) {
        quickEl.classList.remove("hidden");
        opts.forEach(o => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "chip";
          b.textContent = o.label;
          b.addEventListener("click", () => {
            amtInput.value = o.val;
            autoFilledCcVal = o.val;
            updateMathPreview("txAmount", "txMathPreview");
          });
          quickEl.appendChild(b);
        });
      } else {
        quickEl.classList.add("hidden");
      }

      if (prevTxType !== "CC Bill Payment" && d.cardInfo.amountDue > 0) {
        const cur = amtInput.value.trim();
        if (!cur || cur === autoFilledCcVal) {
          amtInput.value = d.cardInfo.amountDue.toFixed(2);
          autoFilledCcVal = amtInput.value;
          updateMathPreview("txAmount", "txMathPreview");
        }
      }
    } else if (selectedTxType === "CC Cash Advance") {
      showCat = false;
      wallets = ["Checking", "Cash"];
      if (selectedTxWallet === "Shared Card") selectedTxWallet = "Checking";
      hint = "Adds borrowed card cash into Checking or Cash as a Transfer (does not inflate income or spending).";
    } else if (selectedTxType === "Income") {
      showCat = false;
      wallets = ["Checking", "Cash"];
      if (selectedTxWallet === "Shared Card") selectedTxWallet = "Checking";
      hint = "Adds direct inflow to your chosen wallet (categorized as Salary / Income).";
    }

    if (selectedTxType !== "CC Bill Payment") {
      quickEl.classList.add("hidden");
      quickEl.innerHTML = "";
      if (prevTxType === "CC Bill Payment" && amtInput.value.trim() === autoFilledCcVal) {
        amtInput.value = "";
        autoFilledCcVal = "";
        updateMathPreview("txAmount", "txMathPreview");
      }
    }

    prevTxType = selectedTxType;
    catGroup.classList.toggle("hidden", !showCat);
    walletGroup.classList.toggle("hidden", !showWallet);
    hintEl.classList.toggle("hidden", !hint);
    hintEl.textContent = hint;
    return wallets;
  }

  function syncInvestVisibility() {
    const isCircle = selectedInvAsset === "Savings Circle";
    const modeEl = document.getElementById("invMode");
    const valOpt = document.getElementById("invOptValueOnly");
    const hint = document.getElementById("invCircleHint");
    const marketGroup = document.getElementById("invMarketGroup");
    const transferFields = document.getElementById("invTransferFields");

    valOpt.disabled = isCircle;
    valOpt.hidden = isCircle;
    if (isCircle && modeEl.value === "Value Only") modeEl.value = "Deposit";

    hint.classList.toggle("hidden", !isCircle);
    marketGroup.classList.toggle("hidden", isCircle);
    transferFields.classList.toggle("hidden", modeEl.value === "Value Only");
  }

  function updateMathPreview(inputId, previewId) {
    const input = document.getElementById(inputId);
    const prev = document.getElementById(previewId);
    if (!input || !prev) return;
    const raw = input.value.trim();
    if (!raw || /^[0-9.,$]+$/.test(raw)) {
      prev.textContent = "";
      return;
    }
    const parsed = E.evalSimpleMathExpr(raw);
    prev.textContent = isFinite(parsed) ? `= ${fmt(parsed)}` : "Invalid expression";
  }

  function renderPhone(d) {
    document.getElementById("phoneMonthTag").textContent = state.activeMonthKey;
    document.getElementById("phoneKpiBank").textContent = fmt(d.wallet.expectedBank);
    document.getElementById("phoneKpiCash").textContent = fmt(d.wallet.expectedCash);
    document.getElementById("phoneKpiSpend").textContent = fmt(d.summary.totalSpend);
    document.getElementById("phoneCardLabel").textContent = d.cardInfo.isForecast ? "Shared Card (Est.)" : "Shared Card Due";
    document.getElementById("phoneKpiCard").textContent = fmt(d.cardInfo.amountDue);

    const wallets = syncPhoneTxVisibility(d);
    renderChipGroup("txTypeChips", E.TX_TYPES, selectedTxType, val => {
      selectedTxType = val;
      renderAll();
    });
    renderChipGroup("txCategoryChips", E.CATEGORIES, selectedTxCat, val => {
      selectedTxCat = val;
      renderAll();
    });
    renderChipGroup("txWalletChips", wallets, selectedTxWallet, val => {
      selectedTxWallet = val;
      renderAll();
    });

    renderChipGroup("invAssetChips", state.assets.map(a => a.name), selectedInvAsset, val => {
      selectedInvAsset = val;
      syncInvestVisibility();
      renderAll();
    });
    renderChipGroup("invWalletChips", ["Checking", "Cash"], selectedInvWallet, val => {
      selectedInvWallet = val;
      renderAll();
    });
    syncInvestVisibility();

    const dl = document.getElementById("loanPeopleList");
    dl.innerHTML = d.loanSummary.rows.map(r => `<option value="${esc(r.person)}"></option>`).join("");

    document.getElementById("phoneRecBank").placeholder = `Expected: ${fmt(d.wallet.expectedBank)}`;
    document.getElementById("phoneRecCash").placeholder = `Expected: ${fmt(d.wallet.expectedCash)}`;
  }

  function renderOverview(d) {
    document.getElementById("valNetWorth").textContent = fmt(d.netWorth);
    document.getElementById("valLiquidCash").textContent = fmt(d.liquidCash);
    document.getElementById("subLiquidSplit").textContent = `Checking ${fmt(d.wallet.expectedBank)} · Cash ${fmt(d.wallet.expectedCash)}`;
    document.getElementById("valSafeDay").textContent = d.daysLeft > 0 ? fmt(d.safePerDay) : "$0.00";
    document.getElementById("subSafeDay").textContent = d.daysLeft > 0
      ? `${d.daysLeft} days remaining in month`
      : "Closed historical month";

    document.getElementById("valIncome").textContent = fmt(d.summary.totalIncome);
    document.getElementById("subMonthName").textContent = E.formatMonthLabel(state.activeMonthKey);
    document.getElementById("valSpend").textContent = fmt(d.summary.totalSpend);
    document.getElementById("subBudgetTotal").textContent = `of ${fmt(d.totalBudget)} monthly cap`;
    document.getElementById("valNetSaved").textContent = fmt(d.summary.netSaved);
    const rate = d.summary.totalIncome > 0 ? (d.summary.netSaved / d.summary.totalIncome) * 100 : 0;
    document.getElementById("subSavingsRate").textContent = `${rate.toFixed(1)}% savings rate`;

    document.getElementById("budgetProgressMeta").textContent = `Month progress: ${(d.monthProgress * 100).toFixed(1)}%`;

    const bBody = document.getElementById("budgetsTableBody");
    bBody.innerHTML = d.budgetStatuses.map(b => {
      const pct = Math.min(100, Math.round(b.pct * 100));
      const color = b.severity === "over" ? "var(--danger)" : (b.severity === "warn" || b.severity === "pace" ? "var(--warn)" : "var(--primary)");
      const cls = b.severity === "over" ? "state-danger" : (b.severity === "warn" || b.severity === "pace" ? "state-warn" : "state-ok");
      const previewBtn = (b.shouldWarn80 || b.shouldWarn100)
        ? ` <button type="button" class="btn-secondary" style="min-height:24px;padding:1px 6px;font-size:11px;margin-left:4px;" data-preview-alert="${esc(b.category)}">Email</button>`
        : "";
      return `<tr>
        <td style="font-weight:600;">${esc(b.category)}</td>
        <td class="num">${fmt(b.spent)}</td>
        <td class="num" style="color:var(--muted);">${fmt(b.budget)}</td>
        <td><div class="bar-bg" title="${(b.pct * 100).toFixed(1)}%"><div class="bar-fill" style="width:${pct}%;background:${color};"></div></div></td>
        <td><span class="state-text ${cls}">${esc(b.status)}</span>${previewBtn}</td>
      </tr>`;
    }).join("");

    const totalPct = d.totalBudget > 0 ? d.summary.totalSpend / d.totalBudget : 0;
    const footCls = totalPct >= 1 ? "state-danger" : (totalPct >= 0.8 ? "state-warn" : "state-ok");
    document.getElementById("budgetsTableFoot").innerHTML = `<tr>
      <td>Total</td>
      <td class="num">${fmt(d.summary.totalSpend)}</td>
      <td class="num">${fmt(d.totalBudget)}</td>
      <td class="tnum" style="font-size:12px;">${(totalPct * 100).toFixed(1)}%</td>
      <td><span class="state-text ${footCls}">${totalPct >= 1 ? "Over Cap" : (totalPct >= 0.8 ? "Near Cap" : "Healthy")}</span></td>
    </tr>`;

    bBody.querySelectorAll("[data-preview-alert]").forEach(btn => {
      btn.addEventListener("click", () => {
        const cat = btn.getAttribute("data-preview-alert");
        const hit = d.budgetStatuses.filter(b => b.category === cat);
        openAlertEmailPreview(hit);
      });
    });

    // Recurring bills
    document.getElementById("recurringTableBody").innerHTML = d.recurringStatuses.map(r => {
      const cls = r.severity === "ok" ? "state-ok" : (r.severity === "warn" ? "state-warn" : "state-muted");
      return `<tr>
        <td style="font-weight:500;">${esc(r.name)}</td>
        <td class="num">${fmt(r.expected)}</td>
        <td class="num">${fmt(r.paid)}</td>
        <td class="num">Day ${r.dueDay}</td>
        <td><span class="state-text ${cls}">${esc(r.status)}</span></td>
      </tr>`;
    }).join("");

    // Reconciliation
    document.getElementById("bankAnchorSub").textContent = `Anchor: ${fmt(state.bankAnchor)}`;
    document.getElementById("cashAnchorSub").textContent = `Anchor: ${fmt(state.cashAnchor)}`;
    document.getElementById("recExpBank").textContent = fmt(d.wallet.expectedBank);
    document.getElementById("recExpCash").textContent = fmt(d.wallet.expectedCash);

    const bankInput = document.getElementById("inlineActualBank");
    const cashInput = document.getElementById("inlineActualCash");
    if (document.activeElement !== bankInput) bankInput.value = state.actualBank.toFixed(2);
    if (document.activeElement !== cashInput) cashInput.value = state.actualCash.toFixed(2);

    const varBank = E.round2(state.actualBank - d.wallet.expectedBank);
    const varCash = E.round2(state.actualCash - d.wallet.expectedCash);
    const vbEl = document.getElementById("recVarBank");
    const vcEl = document.getElementById("recVarCash");
    vbEl.textContent = Math.abs(varBank) < 0.05 ? "$0.00" : fmt(varBank);
    vbEl.className = "num " + (Math.abs(varBank) < 0.05 ? "state-ok" : "state-danger");
    vcEl.textContent = Math.abs(varCash) < 0.05 ? "$0.00" : fmt(varCash);
    vcEl.className = "num " + (Math.abs(varCash) < 0.05 ? "state-ok" : "state-danger");

    // Shared Card
    document.getElementById("cardCycleVal").textContent = d.cardInfo.displayCycle;
    document.getElementById("cardDueVal").textContent = fmt(d.cardInfo.amountDue);
    document.getElementById("cardDueDateVal").textContent = d.cardInfo.dueDate;
    const statusEl = document.getElementById("cardModeStatus");
    if (d.cardInfo.isForecast) {
      statusEl.textContent = "Forecast Mode (statement pending)";
      statusEl.className = "kv-val state-warn";
    } else if (d.cardInfo.amountDue <= 0.01) {
      statusEl.textContent = "Paid in full";
      statusEl.className = "kv-val state-ok";
    } else {
      statusEl.textContent = "Statement Issued (pending)";
      statusEl.className = "kv-val state-text";
    }
    document.getElementById("cardFullBillVal").textContent = d.cardInfo.isForecast ? "Pending" : fmt(state.card.totalStatementBill);
    document.getElementById("cardPaidMonthVal").textContent = fmt(d.summary.ccBillPaid);
  }

  function renderLedger() {
    const q = document.getElementById("ledgerSearch").value.trim().toLowerCase();
    const tFilter = document.getElementById("ledgerTypeFilter").value;
    const scope = document.getElementById("ledgerScopeFilter").value;

    const filtered = state.transactions
      .filter(tx => {
        if (scope === "MONTH" && tx.monthKey !== state.activeMonthKey) return false;
        if (tFilter !== "ALL" && tx.type !== tFilter) return false;
        if (q) {
          const hay = `${tx.details || ""} ${tx.notes || ""} ${tx.category || ""} ${tx.wallet || ""}`.toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

    document.getElementById("ledgerCountMeta").textContent = `${filtered.length} ${filtered.length === 1 ? "entry" : "entries"}`;

    const tbody = document.getElementById("ledgerTableBody");
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:20px;">No matching transactions.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(tx => {
      const isIn = tx.type === "Income" || tx.type === "Reimbursement";
      const isXfer = tx.type === "Cash Withdrawal" || tx.type === "Bank Deposit" || tx.type === "CC Bill Payment" || tx.type === "CC Cash Advance";
      const sign = isIn ? "+" : (isXfer ? "" : "-");
      const cls = isIn ? "state-ok" : (isXfer ? "state-muted" : "");
      return `<tr>
        <td class="tnum" style="white-space:nowrap;">${esc(tx.date)}</td>
        <td>
          <div style="font-weight:600;">${esc(tx.details)}</div>
          ${tx.notes ? `<div style="font-size:11px;color:var(--muted);">${esc(tx.notes)}</div>` : ""}
        </td>
        <td style="white-space:nowrap;">${esc(tx.type)}</td>
        <td>${esc(tx.category)}</td>
        <td style="white-space:nowrap;">${esc(tx.wallet)}</td>
        <td class="num ${cls}" style="font-weight:600;">${sign}${fmt(tx.amount)}</td>
        <td class="num">
          <div class="row-actions">
            <button type="button" class="btn-secondary" style="min-height:28px;padding:2px 8px;" data-edit-tx="${esc(tx.id)}">Edit</button>
            <button type="button" class="btn-danger-ghost" data-delete-tx="${esc(tx.id)}">Delete</button>
          </div>
        </td>
      </tr>`;
    }).join("");

    tbody.querySelectorAll("[data-edit-tx]").forEach(btn => {
      btn.addEventListener("click", () => openEditTxModal(btn.getAttribute("data-edit-tx")));
    });
    tbody.querySelectorAll("[data-delete-tx]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-delete-tx");
        state.transactions = state.transactions.filter(t => t.id !== id);
        saveState();
        renderAll();
        showToast("Transaction deleted. Balances and budgets recalculated.", "ok");
      });
    });
  }

  function renderWealth(d) {
    document.getElementById("portfolioTotalMeta").textContent = `Total: ${fmt(d.portfolio.totalMarketValue)}`;
    document.getElementById("portfolioTableBody").innerHTML = d.portfolio.rows.map(r => {
      const cls = r.status === "Remaining to Pay" ? "state-warn" : (r.status === "Closed" ? "state-muted" : "state-ok");
      const valCls = r.marketValue < 0 ? "state-warn" : "";
      return `<tr>
        <td>
          <div style="font-weight:600;">${esc(r.asset)}</div>
          <div style="font-size:11px;color:var(--muted);">${esc(r.kind)}</div>
        </td>
        <td class="num">${fmt(r.netPrincipal)}</td>
        <td class="num ${valCls}" style="font-weight:600;">${fmt(r.marketValue)}</td>
        <td class="num ${r.profit >= 0 ? "state-ok" : "state-danger"}">${r.isSavingsCircle ? "$0.00" : fmt(r.profit)}</td>
        <td class="num">${r.isSavingsCircle ? "N/A" : `${(r.roi * 100).toFixed(1)}%`}</td>
        <td><span class="state-text ${cls}">${esc(r.status)}</span></td>
      </tr>`;
    }).join("");

    document.getElementById("portfolioTableFoot").innerHTML = `<tr>
      <td>Total Portfolio</td>
      <td class="num">${fmt(d.portfolio.totalPrincipal)}</td>
      <td class="num">${fmt(d.portfolio.totalMarketValue)}</td>
      <td class="num">${fmt(d.portfolio.totalProfit)}</td>
      <td class="num">${d.portfolio.totalPrincipal > 0 ? ((d.portfolio.totalProfit / d.portfolio.totalPrincipal) * 100).toFixed(1) + "%" : "0.0%"}</td>
      <td></td>
    </tr>`;

    document.getElementById("loansTotalMeta").textContent = `Total Owed: ${fmt(d.loanSummary.totalOwed)}`;
    document.getElementById("loanSummaryBody").innerHTML = d.loanSummary.rows.map(r => {
      const cls = r.netOwed > 0.01 ? "state-warn" : "state-ok";
      return `<tr>
        <td style="font-weight:600;">${esc(r.person)}</td>
        <td class="num">${fmt(r.lent)}</td>
        <td class="num">${fmt(r.repaid)}</td>
        <td class="num" style="font-weight:600;">${fmt(r.netOwed)}</td>
        <td class="tnum">${esc(r.lastDate)}</td>
        <td><span class="state-text ${cls}">${esc(r.status)}</span></td>
      </tr>`;
    }).join("");

    const entries = state.loans.slice().sort((a, b) => b.date.localeCompare(a.date));
    document.getElementById("loanEntriesMeta").textContent = `${entries.length} entries`;
    document.getElementById("loanEntriesBody").innerHTML = entries.map(l => `<tr>
      <td class="tnum">${esc(l.date)}</td>
      <td style="font-weight:600;">${esc(l.person)}</td>
      <td>${esc(l.direction)}</td>
      <td>${esc(l.wallet)}</td>
      <td style="color:var(--muted);">${esc(l.notes)}</td>
      <td class="num" style="font-weight:600;">${fmt(l.amount)}</td>
      <td class="num"><button type="button" class="btn-danger-ghost" data-delete-loan="${esc(l.id)}">Delete</button></td>
    </tr>`).join("");

    document.querySelectorAll("[data-delete-loan]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-delete-loan");
        state.loans = state.loans.filter(l => l.id !== id);
        saveState();
        renderAll();
        showToast("Loan entry deleted.", "ok");
      });
    });
  }

  function renderAnalytics(d) {
    document.getElementById("chartCatMonthMeta").textContent = E.formatMonthLabel(state.activeMonthKey);
    const months = d.rollup.months;
    const totals = d.rollup.totals;
    document.getElementById("chartCumMeta").textContent = `${fmt(totals.totalNet)} cumulative net`;

    // 1. Income vs Expenses Bar Chart
    const ieHost = document.getElementById("chartIncomeExpense");
    const maxIE = Math.max(1000, ...months.flatMap(m => [m.income, m.expenses]));
    const w = 480;
    const h = 210;
    const padL = 48;
    const padB = 30;
    const padT = 14;
    const plotW = w - padL - 12;
    const plotH = h - padT - padB;
    const slotW = plotW / Math.max(1, months.length);
    const barW = Math.min(20, slotW * 0.34);

    let ieSvg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Monthly income and expenses bar chart">`;
    [0, 0.5, 1].forEach(frac => {
      const y = padT + plotH * (1 - frac);
      const val = Math.round((maxIE * frac) / 100) * 100;
      ieSvg += `<line x1="${padL}" y1="${y}" x2="${w - 10}" y2="${y}" stroke="var(--border)" stroke-width="1"/>`;
      ieSvg += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" fill="var(--muted)" font-size="10.5">$${(val / 1000).toFixed(1)}k</text>`;
    });
    months.forEach((m, i) => {
      const cx = padL + slotW * i + slotW / 2;
      const ih = (m.income / maxIE) * plotH;
      const eh = (m.expenses / maxIE) * plotH;
      ieSvg += `<rect x="${cx - barW - 1}" y="${padT + plotH - ih}" width="${barW}" height="${ih}" rx="1.5" fill="var(--chart-income)"><title>${esc(m.label)} Income: ${fmt(m.income)}</title></rect>`;
      ieSvg += `<rect x="${cx + 1}" y="${padT + plotH - eh}" width="${barW}" height="${eh}" rx="1.5" fill="var(--chart-expense)"><title>${esc(m.label)} Expenses: ${fmt(m.expenses)}</title></rect>`;
      ieSvg += `<text x="${cx}" y="${h - 10}" text-anchor="middle" fill="var(--muted)" font-size="10.5">${esc(m.label.split(" ")[0])}</text>`;
    });
    ieSvg += `</svg>`;
    ieHost.innerHTML = ieSvg;

    // 2. Category Horizontal Bars
    const catHost = document.getElementById("chartCategoryBars");
    const cats = d.budgetStatuses;
    const maxCat = Math.max(100, ...cats.flatMap(c => [c.spent, c.budget]));
    const cw = 480;
    const rowH = 26;
    const ch = cats.length * rowH + 14;
    const cLabelW = 128;
    const cBarW = cw - cLabelW - 58;

    let catSvg = `<svg viewBox="0 0 ${cw} ${ch}" role="img" aria-label="Category actual versus budget comparison">`;
    cats.forEach((c, i) => {
      const y = 8 + i * rowH;
      const bw = Math.max(0, (c.budget / maxCat) * cBarW);
      const sw = Math.max(0, (c.spent / maxCat) * cBarW);
      const fill = c.severity === "over" ? "var(--danger)" : (c.severity === "warn" || c.severity === "pace" ? "var(--warn)" : "var(--primary)");
      catSvg += `<text x="${cLabelW - 8}" y="${y + 13}" text-anchor="end" fill="var(--text)" font-size="11">${esc(c.category)}</text>`;
      catSvg += `<rect x="${cLabelW}" y="${y + 4}" width="${bw}" height="10" rx="1.5" fill="var(--chart-budget)"/>`;
      catSvg += `<rect x="${cLabelW}" y="${y + 6}" width="${sw}" height="6" rx="1" fill="${fill}"><title>${esc(c.category)}: ${fmt(c.spent)} of ${fmt(c.budget)}</title></rect>`;
      catSvg += `<text x="${cw - 4}" y="${y + 13}" text-anchor="end" fill="var(--muted)" font-size="10.5">${Math.round(c.pct * 100)}%</text>`;
    });
    catSvg += `</svg>`;
    catHost.innerHTML = catSvg;

    // 3. Cumulative Cash Flow Area Chart
    const cumHost = document.getElementById("chartCumulative");
    const mw = 820;
    const mh = 190;
    const mpL = 56;
    const mpR = 20;
    const mpT = 16;
    const mpB = 30;
    const mPlotW = mw - mpL - mpR;
    const mPlotH = mh - mpT - mpB;
    const maxCum = Math.max(1000, ...months.map(m => m.cumulative));
    const minCum = Math.min(0, ...months.map(m => m.cumulative));
    const span = Math.max(100, maxCum - minCum);

    const pts = months.map((m, i) => {
      const x = mpL + (months.length > 1 ? (i / (months.length - 1)) * mPlotW : mPlotW / 2);
      const y = mpT + mPlotH - ((m.cumulative - minCum) / span) * mPlotH;
      return { x, y, m };
    });
    const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const baseY = mpT + mPlotH;
    const areaPath = pts.length ? `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${baseY} L${pts[0].x.toFixed(1)},${baseY} Z` : "";

    let cumSvg = `<svg viewBox="0 0 ${mw} ${mh}" role="img" aria-label="Cumulative cash flow line chart">`;
    [0, 0.5, 1].forEach(frac => {
      const val = minCum + span * frac;
      const y = mpT + mPlotH * (1 - frac);
      cumSvg += `<line x1="${mpL}" y1="${y}" x2="${mw - mpR}" y2="${y}" stroke="var(--border)" stroke-width="1"/>`;
      cumSvg += `<text x="${mpL - 8}" y="${y + 4}" text-anchor="end" fill="var(--muted)" font-size="11">$${(val / 1000).toFixed(1)}k</text>`;
    });
    if (areaPath) cumSvg += `<path d="${areaPath}" fill="var(--chart-area)"/>`;
    if (linePath) cumSvg += `<path d="${linePath}" fill="none" stroke="var(--primary)" stroke-width="2.2"/>`;
    pts.forEach(p => {
      cumSvg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="var(--primary)"><title>${esc(p.m.label)}: ${fmt(p.m.cumulative)}</title></circle>`;
      cumSvg += `<text x="${p.x.toFixed(1)}" y="${mh - 10}" text-anchor="middle" fill="var(--muted)" font-size="11">${esc(p.m.label)}</text>`;
    });
    cumSvg += `</svg>`;
    cumHost.innerHTML = cumSvg;

    // 4. Rollup table
    document.getElementById("rollupTableBody").innerHTML = months.map(m => `<tr>
      <td style="font-weight:600;">${esc(E.formatMonthLabel(m.monthKey))}</td>
      <td style="color:var(--muted);">${m.source === "archive" ? "Archive" : "Live Ledger"}</td>
      <td class="num">${fmt(m.income)}</td>
      <td class="num">${fmt(m.expenses)}</td>
      <td class="num ${m.net >= 0 ? "state-ok" : "state-danger"}">${fmt(m.net)}</td>
      <td class="num" style="font-weight:600;">${fmt(m.cumulative)}</td>
    </tr>`).join("");

    document.getElementById("rollupTableFoot").innerHTML = `<tr>
      <td colspan="2">Total (${(totals.savingsRate * 100).toFixed(1)}% savings rate)</td>
      <td class="num">${fmt(totals.totalIncome)}</td>
      <td class="num">${fmt(totals.totalExpenses)}</td>
      <td class="num">${fmt(totals.totalNet)}</td>
      <td class="num">${fmt(totals.totalNet)}</td>
    </tr>`;
  }

  function renderAll() {
    const d = computeDerived();
    document.getElementById("monthSelect").value = state.activeMonthKey;
    renderPhone(d);
    renderOverview(d);
    renderLedger();
    renderWealth(d);
    renderAnalytics(d);
  }

  function logTransactionRecord(rawPayload) {
    const amount = E.evalSimpleMathExpr(rawPayload.amount);
    if (!isFinite(amount) || amount <= 0) {
      showToast("Enter a positive number or valid math expression (e.g. 48+24.50).", "danger");
      return null;
    }
    const norm = E.normalizeTransactionPayload(rawPayload);
    const date = rawPayload.date || defaultDateForActiveMonth();
    const monthKey = E.toMonthKey(date) || state.activeMonthKey;
    const tx = {
      id: `tx-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      date,
      monthKey,
      type: norm.type,
      category: norm.category,
      amount,
      wallet: norm.wallet,
      details: norm.details,
      notes: String(rawPayload.notes || "Logged via Quick Entry").trim()
    };
    state.transactions.push(tx);
    state.activeMonthKey = monthKey;
    saveState();

    const d = computeDerived();
    let triggered = [];
    if (norm.affectsBudget) {
      const catStatus = d.budgetStatuses.find(b => b.category === norm.category);
      if (catStatus && (catStatus.shouldWarn80 || catStatus.shouldWarn100)) {
        triggered = [catStatus];
      }
    }
    renderAll();
    return { tx, triggered, derived: d };
  }

  function reconcileWallets(actualBankRaw, actualCashRaw) {
    const before = computeDerived().wallet;
    let changed = false;

    if (actualBankRaw !== undefined && String(actualBankRaw).trim() !== "") {
      const targetBank = E.evalSimpleMathExpr(actualBankRaw);
      if (!isFinite(targetBank)) {
        showToast("Invalid Checking balance.", "danger");
        return false;
      }
      state.bankAnchor = E.computeCalibratedAnchor(state.bankAnchor, before.expectedBank, targetBank);
      state.actualBank = targetBank;
      changed = true;
    }
    if (actualCashRaw !== undefined && String(actualCashRaw).trim() !== "") {
      const targetCash = E.evalSimpleMathExpr(actualCashRaw);
      if (!isFinite(targetCash)) {
        showToast("Invalid Cash balance.", "danger");
        return false;
      }
      state.cashAnchor = E.computeCalibratedAnchor(state.cashAnchor, before.expectedCash, targetCash);
      state.actualCash = targetCash;
      changed = true;
    }
    if (!changed) {
      showToast("Enter at least one actual balance to reconcile.", "warn");
      return false;
    }
    saveState();
    renderAll();
    return true;
  }

  function openEditTxModal(txId) {
    const tx = state.transactions.find(t => t.id === txId);
    if (!tx) return;
    document.getElementById("editTxId").value = tx.id;
    document.getElementById("editTxType").innerHTML = E.TX_TYPES.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
    document.getElementById("editTxCategory").innerHTML = [...E.CATEGORIES, "Salary / Income", "Transfer"].map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    document.getElementById("editTxWallet").innerHTML = E.WALLETS.map(w => `<option value="${esc(w)}">${esc(w)}</option>`).join("");

    document.getElementById("editTxType").value = tx.type;
    document.getElementById("editTxCategory").value = tx.category;
    document.getElementById("editTxAmount").value = tx.amount;
    document.getElementById("editTxWallet").value = tx.wallet;
    document.getElementById("editTxDetails").value = tx.details;
    document.getElementById("editTxDate").value = tx.date;

    document.getElementById("editTxDialog").showModal();
  }

  function switchTabGroup(buttons, targetAttr, prefix, selectedVal) {
    buttons.forEach(b => {
      const active = b.getAttribute(targetAttr) === selectedVal;
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    buttons.forEach(b => {
      const val = b.getAttribute(targetAttr);
      const panel = document.getElementById(prefix + val);
      if (panel) panel.classList.toggle("hidden", val !== selectedVal);
    });
  }

  function runScenario(name) {
    const wb = document.getElementById("workbench");
    const ccTabs = Array.from(document.querySelectorAll("[data-cc-tab]"));

    if (name === "split-dinner") {
      selectedTxType = "Expense";
      selectedTxCat = "Dining & Groceries";
      selectedTxWallet = "Shared Card";
      const res = logTransactionRecord({
        type: "Expense",
        category: "Dining & Groceries",
        amount: "48+24.50",
        wallet: "Shared Card",
        details: "Bistro Split Dinner",
        notes: "Parsed inline: 48+24.50",
        date: defaultDateForActiveMonth()
      });
      if (res) {
        switchTabGroup(ccTabs, "data-cc-tab", "cc-panel-", "overview");
        wb.setAttribute("data-mobile-view", "dashboard");
        flashElements(["kpiBoxSpend", "cellSpend"]);
        if (res.triggered.length) {
          showToast(
            `Logged 48+24.50 = ${fmt(res.tx.amount)} under Dining & Groceries. Budget alert threshold crossed (${Math.round(res.triggered[0].pct * 100)}%).`,
            "warn",
            "Preview Alert Email",
            () => openAlertEmailPreview(res.triggered)
          );
          openAlertEmailPreview(res.triggered);
        } else {
          showToast(`Logged 48+24.50 = ${fmt(res.tx.amount)} under Dining & Groceries.`, "ok");
        }
      }
    } else if (name === "cc-advance") {
      const beforeSpend = computeDerived().summary.totalSpend;
      const res = logTransactionRecord({
        type: "CC Cash Advance",
        wallet: "Checking",
        amount: "400",
        details: "Shared Card Cash Advance",
        notes: "Borrowed liquidity, zero budget impact",
        date: defaultDateForActiveMonth()
      });
      if (res) {
        switchTabGroup(ccTabs, "data-cc-tab", "cc-panel-", "overview");
        flashElements(["kpiBoxBank", "cellLiquidCash"]);
        showToast(
          `Added ${fmt(400)} CC Cash Advance to Checking. Month Spend stayed ${fmt(beforeSpend)} (Transfer, not income or expense).`,
          "ok"
        );
      }
    } else if (name === "anchor-reconcile") {
      const before = computeDerived().wallet;
      const targetBank = E.round2(before.expectedBank - 14.25);
      state.actualBank = targetBank;
      reconcileWallets(targetBank.toFixed(2), null);
      switchTabGroup(ccTabs, "data-cc-tab", "cc-panel-", "overview");
      flashElements(["reconCard", "kpiBoxBank"]);
      showToast(
        `Simulated $14.25 bank drift and recalibrated opening anchor to ${fmt(state.bankAnchor)}. Variance is $0.00 with zero fake transactions.`,
        "ok"
      );
    } else if (name === "circle-payout") {
      state.investments.push({
        id: `inv-${Date.now()}`,
        date: defaultDateForActiveMonth(),
        asset: "Savings Circle",
        action: "Withdrawal",
        amount: 2000,
        wallet: "Checking",
        notes: "Early payout turn (Month 3 of 8)"
      });
      saveState();
      renderAll();
      switchTabGroup(ccTabs, "data-cc-tab", "cc-panel-", "wealth");
      flashElements(["kpiBoxBank"]);
      showToast(
        "Logged $2,000 Savings Circle early payout to Checking. Checking rose $2,000, Savings Circle flipped to Remaining to Pay, and Net Worth stayed conserved.",
        "ok"
      );
    } else if (name === "toggle-forecast") {
      state.card.forceForecast = !state.card.forceForecast;
      if (!state.card.forceForecast) {
        state.card.activeCycleMonth = state.activeMonthKey;
      } else {
        state.card.activeCycleMonth = "2026-11";
      }
      saveState();
      renderAll();
      switchTabGroup(ccTabs, "data-cc-tab", "cc-panel-", "overview");
      flashElements(["kpiBoxCard", "cardModule"]);
      showToast(
        state.card.forceForecast
          ? "Switched Shared Card to Forecast Mode (simulates new month before statement is issued)."
          : "Switched Shared Card to Statement Issued Mode ($780.00 billed share).",
        "ok"
      );
    }
  }

  function wireEvents() {
    // Theme toggle
    const themeBtn = document.getElementById("themeToggleBtn");
    function syncThemeBtn() {
      const dark = document.documentElement.getAttribute("data-theme") === "dark";
      themeBtn.textContent = dark ? "Light" : "Dark";
    }
    syncThemeBtn();
    themeBtn.addEventListener("click", () => {
      const dark = document.documentElement.getAttribute("data-theme") === "dark";
      if (dark) {
        document.documentElement.removeAttribute("data-theme");
        try { localStorage.setItem(THEME_KEY, "light"); } catch (_) {}
      } else {
        document.documentElement.setAttribute("data-theme", "dark");
        try { localStorage.setItem(THEME_KEY, "dark"); } catch (_) {}
      }
      syncThemeBtn();
      renderAnalytics(computeDerived());
    });

    // Month selector
    document.getElementById("monthSelect").addEventListener("change", e => {
      state.activeMonthKey = e.target.value;
      const d = defaultDateForActiveMonth();
      ["txDate", "loanDate", "invDate"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = d;
      });
      saveState();
      renderAll();
    });

    // Reset Demo
    document.getElementById("resetDemoBtn").addEventListener("click", () => {
      state = E.createDefaultDemoState();
      selectedTxType = "Expense";
      selectedTxCat = "Dining & Groceries";
      selectedTxWallet = "Checking";
      selectedInvAsset = "Index ETF";
      selectedInvWallet = "Checking";
      saveState();
      const d = defaultDateForActiveMonth();
      ["txDate", "loanDate", "invDate"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = d;
      });
      renderAll();
      showToast("Demo reset to default December 2026 sample ledger.", "ok");
    });

    // Scenario buttons
    document.querySelectorAll("[data-scenario]").forEach(btn => {
      btn.addEventListener("click", () => runScenario(btn.getAttribute("data-scenario")));
    });

    // Mobile view switcher
    const mobileTabs = Array.from(document.querySelectorAll("[data-mobile-tab]"));
    mobileTabs.forEach(btn => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-mobile-tab");
        document.getElementById("workbench").setAttribute("data-mobile-view", target);
        mobileTabs.forEach(b => b.setAttribute("aria-selected", b === btn ? "true" : "false"));
      });
    });

    // Phone tabs
    const phoneTabs = Array.from(document.querySelectorAll("[data-phone-tab]"));
    phoneTabs.forEach(btn => {
      btn.addEventListener("click", () => {
        switchTabGroup(phoneTabs, "data-phone-tab", "phone-panel-", btn.getAttribute("data-phone-tab"));
      });
    });

    // Command Center tabs
    const ccTabs = Array.from(document.querySelectorAll("[data-cc-tab]"));
    ccTabs.forEach(btn => {
      btn.addEventListener("click", () => {
        switchTabGroup(ccTabs, "data-cc-tab", "cc-panel-", btn.getAttribute("data-cc-tab"));
      });
    });

    // Live math previews
    document.getElementById("txAmount").addEventListener("input", () => updateMathPreview("txAmount", "txMathPreview"));
    document.getElementById("loanAmount").addEventListener("input", () => updateMathPreview("loanAmount", "loanMathPreview"));
    document.getElementById("invAmount").addEventListener("input", () => updateMathPreview("invAmount", "invMathPreview"));

    // Transaction form
    document.getElementById("txForm").addEventListener("submit", e => {
      e.preventDefault();
      const res = logTransactionRecord({
        type: selectedTxType,
        category: selectedTxCat,
        amount: document.getElementById("txAmount").value,
        wallet: selectedTxWallet,
        details: document.getElementById("txDetails").value,
        date: document.getElementById("txDate").value
      });
      if (!res) return;
      document.getElementById("txAmount").value = "";
      document.getElementById("txDetails").value = "";
      document.getElementById("txMathPreview").textContent = "";
      autoFilledCcVal = "";
      if (res.triggered.length) {
        showToast(
          `Saved ${fmt(res.tx.amount)} under ${res.tx.category}. Threshold crossed (${Math.round(res.triggered[0].pct * 100)}%).`,
          "warn",
          "Preview Alert Email",
          () => openAlertEmailPreview(res.triggered)
        );
      } else {
        showToast(`Saved ${fmt(res.tx.amount)} (${res.tx.type}).`, "ok");
      }
    });

    // Loan form
    document.getElementById("loanForm").addEventListener("submit", e => {
      e.preventDefault();
      const person = E.normalizePersonName(document.getElementById("loanPerson").value);
      const amt = E.evalSimpleMathExpr(document.getElementById("loanAmount").value);
      if (!person || !isFinite(amt) || amt <= 0) {
        showToast("Enter a valid person name and positive amount.", "danger");
        return;
      }
      state.loans.push({
        id: `ln-${Date.now()}`,
        date: document.getElementById("loanDate").value || defaultDateForActiveMonth(),
        person,
        direction: document.getElementById("loanDirection").value,
        amount: amt,
        wallet: document.getElementById("loanWallet").value,
        notes: document.getElementById("loanNotes").value.trim()
      });
      saveState();
      document.getElementById("loanAmount").value = "";
      document.getElementById("loanNotes").value = "";
      document.getElementById("loanMathPreview").textContent = "";
      renderAll();
      showToast(`Recorded ${fmt(amt)} loan entry for ${person}.`, "ok");
    });

    // Investment form
    document.getElementById("invMode").addEventListener("change", syncInvestVisibility);
    document.getElementById("investForm").addEventListener("submit", e => {
      e.preventDefault();
      const mode = document.getElementById("invMode").value;
      const date = document.getElementById("invDate").value || defaultDateForActiveMonth();

      if (mode === "Deposit" || mode === "Withdrawal") {
        const amt = E.evalSimpleMathExpr(document.getElementById("invAmount").value);
        if (!isFinite(amt) || amt <= 0) {
          showToast("Enter a positive transfer amount.", "danger");
          return;
        }
        state.investments.push({
          id: `inv-${Date.now()}`,
          date,
          asset: selectedInvAsset,
          action: mode,
          amount: amt,
          wallet: selectedInvWallet,
          notes: document.getElementById("invNotes").value.trim()
        });
      }

      const rawVal = document.getElementById("invMarketValue").value.trim();
      if (selectedInvAsset !== "Savings Circle" && rawVal) {
        const mv = E.evalSimpleMathExpr(rawVal);
        if (!isFinite(mv) || mv < 0) {
          showToast("Enter a valid non-negative market value.", "danger");
          return;
        }
        const assetObj = state.assets.find(a => a.name === selectedInvAsset);
        if (assetObj) assetObj.marketValue = mv;
      }

      saveState();
      document.getElementById("invAmount").value = "";
      document.getElementById("invMarketValue").value = "";
      document.getElementById("invNotes").value = "";
      document.getElementById("invMathPreview").textContent = "";
      renderAll();
      showToast(`Updated ${selectedInvAsset} (${mode}).`, "ok");
    });

    // Phone Reconcile form
    document.getElementById("phoneReconForm").addEventListener("submit", e => {
      e.preventDefault();
      const ok = reconcileWallets(
        document.getElementById("phoneRecBank").value,
        document.getElementById("phoneRecCash").value
      );
      if (ok) {
        document.getElementById("phoneRecBank").value = "";
        document.getElementById("phoneRecCash").value = "";
        flashElements(["reconCard", "kpiBoxBank", "kpiBoxCash"]);
        showToast("Opening anchors synced. Wallet variance is now $0.00.", "ok");
      }
    });

    // Inline Command Center Reconcile button
    document.getElementById("inlineReconBtn").addEventListener("click", () => {
      const ok = reconcileWallets(
        document.getElementById("inlineActualBank").value,
        document.getElementById("inlineActualCash").value
      );
      if (ok) {
        flashElements(["reconCard", "kpiBoxBank", "kpiBoxCash"]);
        showToast("Opening anchors calibrated. Variance is now $0.00.", "ok");
      }
    });

    // Toggle Card Forecast mode
    document.getElementById("toggleForecastBtn").addEventListener("click", () => runScenario("toggle-forecast"));

    // Ledger Filters
    ["ledgerSearch", "ledgerTypeFilter", "ledgerScopeFilter"].forEach(id => {
      const el = document.getElementById(id);
      el.addEventListener("input", renderLedger);
      el.addEventListener("change", renderLedger);
    });

    // Edit Transaction Modal Form
    document.getElementById("editTxForm").addEventListener("submit", e => {
      e.preventDefault();
      const id = document.getElementById("editTxId").value;
      const tx = state.transactions.find(t => t.id === id);
      if (!tx) return;
      const amt = E.evalSimpleMathExpr(document.getElementById("editTxAmount").value);
      if (!isFinite(amt) || amt <= 0) {
        showToast("Invalid amount in edit dialog.", "danger");
        return;
      }
      const date = document.getElementById("editTxDate").value || tx.date;
      tx.type = document.getElementById("editTxType").value;
      tx.category = document.getElementById("editTxCategory").value;
      tx.amount = amt;
      tx.wallet = document.getElementById("editTxWallet").value;
      tx.details = document.getElementById("editTxDetails").value.trim() || tx.details;
      tx.date = date;
      tx.monthKey = E.toMonthKey(date) || tx.monthKey;

      saveState();
      document.getElementById("editTxDialog").close();
      renderAll();
      showToast("Transaction updated.", "ok");
    });

    // Dialog close buttons
    document.querySelectorAll("[data-close-dialog]").forEach(btn => {
      btn.addEventListener("click", () => {
        const d = document.getElementById(btn.getAttribute("data-close-dialog"));
        if (d && d.open) d.close();
      });
    });

    // Safari fallback for closedby="any" light dismiss
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach(dialog => {
        let pressedOutside = false;
        dialog.addEventListener("pointerdown", e => { pressedOutside = outside(e, dialog); });
        dialog.addEventListener("pointerup", e => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
      });
    }
  }

  // Initialize default dates and render
  const initialDate = defaultDateForActiveMonth();
  ["txDate", "loanDate", "invDate"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = initialDate;
  });

  wireEvents();
  renderAll();
})();

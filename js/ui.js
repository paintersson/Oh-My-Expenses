const UI = {
  CHART_COLORS: ['#4285F4', '#9B82F3', '#F0AD5A', '#F7DA4C', '#34A853', '#FF7043', '#26A69A', '#EC407A'],

  showView(id) {
    ['setupView', 'loginView', 'appView'].forEach(v => {
      document.getElementById(v).classList.toggle('hidden', v !== id);
    });
  },

  setSyncing(active, message = 'Syncing with Google Sheet...') {
    document.getElementById('syncMessage').textContent = message;
    document.getElementById('syncOverlay').classList.toggle('hidden', !active);
  },

  toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  },

  populateCategories(type, selected = '') {
    const select = document.getElementById('entryCategory');
    const list = Config.CATEGORIES[type] || Config.CATEGORIES.expense;
    select.innerHTML = list.map(c => `<option value="${c}">${c}</option>`).join('');
    if (selected && list.includes(selected)) select.value = selected;
  },

  formatMoney(amount, currency = '₹') {
    const num = Number(amount) || 0;
    const isWhole = Math.abs(num - Math.round(num)) < 0.005;
    return `${currency} ${num.toLocaleString('en-IN', {
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: 2
    })}`;
  },

  renderSummary(items, currency) {
    let income = 0;
    let expense = 0;
    items.forEach(item => {
      const amt = Number(item.amount) || 0;
      if (item.type === 'income') income += amt;
      else expense += amt;
    });
    document.getElementById('totalIncome').textContent = this.formatMoney(income, currency);
    document.getElementById('totalExpense').textContent = this.formatMoney(expense, currency);
    document.getElementById('netBalance').textContent = this.formatMoney(income - expense, currency);
  },

  renderBreakdowns(items, currency) {
    this.renderSingleBreakdown('income', items, currency, 'incomeNumView', 'incomeChartView');
    this.renderSingleBreakdown('expense', items, currency, 'expenseNumView', 'expenseChartView');
  },

  renderSingleBreakdown(type, items, currency, numId, chartId) {
    const categories = Config.CATEGORIES[type] || [];
    const totals = {};
    categories.forEach(c => { totals[c] = 0; });

    items.forEach(item => {
      if (item.type === type) {
        const cat = item.category || 'Other';
        totals[cat] = (totals[cat] || 0) + (Number(item.amount) || 0);
      }
    });

    // Numerical dotted-leader view
    const numEl = document.getElementById(numId);
    numEl.innerHTML = Object.entries(totals).map(([cat, amt]) => `
      <div class="leader-row">
        <span>${this.escape(cat)}</span>
        <span class="leader-dots"></span>
        <span class="leader-amt">${this.formatMoney(amt, currency)}</span>
      </div>
    `).join('');

    // Graphical SVG pie chart view
    const chartEl = document.getElementById(chartId);
    const activeEntries = Object.entries(totals).filter(([, amt]) => amt > 0);
    const grandTotal = activeEntries.reduce((s, [, amt]) => s + amt, 0);

    if (!grandTotal) {
      chartEl.innerHTML = `<p class="muted small">No ${type} entries yet.</p>`;
      return;
    }

    let cumAngle = -Math.PI / 2;
    const cx = 60, cy = 60, r = 52;
    const slices = activeEntries.map(([cat, amt], i) => {
      const color = this.CHART_COLORS[i % this.CHART_COLORS.length];
      const frac = amt / grandTotal;
      if (frac >= 0.9999) {
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />`;
      }
      const startAngle = cumAngle;
      const endAngle = cumAngle + frac * Math.PI * 2;
      cumAngle = endAngle;
      const x1 = cx + r * Math.cos(startAngle);
      const y1 = cy + r * Math.sin(startAngle);
      const x2 = cx + r * Math.cos(endAngle);
      const y2 = cy + r * Math.sin(endAngle);
      const largeArc = frac > 0.5 ? 1 : 0;
      return `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z" fill="${color}" />`;
    }).join('');

    const legend = activeEntries.map(([cat, amt], i) => {
      const color = this.CHART_COLORS[i % this.CHART_COLORS.length];
      const pct = ((amt / grandTotal) * 100).toFixed(1);
      return `
        <div class="pie-legend-item">
          <span class="pie-swatch" style="background:${color}"></span>
          <span>${this.escape(cat)} <strong>${pct}%</strong></span>
        </div>
      `;
    }).join('');

    chartEl.innerHTML = `
      <svg class="pie-svg" viewBox="0 0 120 120">${slices}</svg>
      <div class="pie-legend">${legend}</div>
    `;
  },

  renderTable(items, currency, onEdit, onDelete) {
    const tbody = document.getElementById('txBody');
    document.getElementById('entryCount').textContent = `${items.length} ${items.length === 1 ? 'entry' : 'entries'}`;

    if (!items.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">No matching entries found.</td></tr>';
      return;
    }

    tbody.innerHTML = items.map(item => {
      const isInc = item.type === 'income';
      const sign = isInc ? '+' : '-';
      const dateStr = String(item.date || '').slice(0, 10);
      return `
        <tr>
          <td>${dateStr}</td>
          <td>
            <strong>${this.escape(item.description)}</strong>
            <span class="badge">${this.escape(item.category)}</span>
          </td>
          <td>${this.escape(item.paymentMode || '')}</td>
          <td class="right ${isInc ? 'amt-income' : 'amt-expense'}">
            ${sign}${this.formatMoney(item.amount, currency)}
          </td>
          <td class="right">
            <button class="action-btn" data-edit="${this.escape(item.id)}">Edit</button>
            <button class="action-btn del" data-del="${this.escape(item.id)}">Del</button>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-edit]').forEach(btn => {
      btn.addEventListener('click', () => onEdit(btn.dataset.edit));
    });
    tbody.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', () => onDelete(btn.dataset.del));
    });
  },

  escape(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
};

const UI = {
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
    this._toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  },

  populateCategories(type, selected = '') {
    const select = document.getElementById('entryCategory');
    const list = Config.CATEGORIES[type] || Config.CATEGORIES.expense;
    select.innerHTML = list.map(c => `<option value="${c}">${c}</option>`).join('');
    if (selected && list.includes(selected)) select.value = selected;
  },

  formatMoney(amount, currency = '₹') {
    const num = Number(amount) || 0;
    return `${currency}${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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

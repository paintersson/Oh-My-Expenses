const Repeatables = {
  items: [],
  activeMonth: new Date().toISOString().slice(0, 7), // YYYY-MM

  async load() {
    this.items = await API.fetchRepeatables();
    this.render();
  },

  getDaysInMonth(ym) {
    const [y, m] = ym.split('-').map(Number);
    const total = new Date(y, m, 0).getDate();
    return Array.from({ length: total }, (_, i) => {
      const d = String(i + 1).padStart(2, '0');
      return `${ym}-${d}`;
    });
  },

  isDateInRanges(dateStr, ranges = []) {
    return ranges.some(r => dateStr >= r.from && dateStr <= r.to);
  },

  isBillableDay(item, dateStr) {
    const today = new Date().toISOString().slice(0, 10);
    if (dateStr < item.startDate || dateStr > today) return false;
    if ((item.skippedDates || []).includes(dateStr)) return false;
    if (this.isDateInRanges(dateStr, item.paidRanges)) return false;
    return true;
  },

  countUnpaidInRange(item, from, to) {
    let count = 0;
    const cur = new Date(from + 'T00:00:00');
    const end = new Date(to + 'T00:00:00');
    while (cur <= end) {
      const ds = cur.toISOString().slice(0, 10);
      const skipped = (item.skippedDates || []).includes(ds);
      const paid = this.isDateInRanges(ds, item.paidRanges);
      if (ds >= item.startDate && !skipped && !paid) count++;
      cur.setDate(cur.getDate() + 1);
    }
    return count;
  },

  getPendingTotal(item) {
    const today = new Date().toISOString().slice(0, 10);
    const count = this.countUnpaidInRange(item, item.startDate, today);
    return { count, amount: count * (Number(item.rate) || 0) };
  },

  async addItem(e) {
    e.preventDefault();
    const payload = {
      name: document.getElementById('repName').value.trim(),
      rate: Number(document.getElementById('repRate').value),
      startDate: document.getElementById('repStart').value,
      paymentMode: document.getElementById('repMode').value,
      category: document.getElementById('repCategory').value.trim() || 'Groceries',
      skippedDates: [],
      paidRanges: []
    };

    UI.setSyncing(true, 'Adding repeatable item...');
    try {
      await API.addRepeatable(payload);
      document.getElementById('repForm').reset();
      document.getElementById('repStart').value = new Date().toISOString().slice(0, 10);
      await this.load();
      UI.toast('Added ' + payload.name);
    } catch (err) {
      UI.toast('Error: ' + err.message);
    } finally {
      UI.setSyncing(false);
    }
  },

  async toggleSkip(id, dateStr) {
    const item = this.items.find(x => x.id === id);
    if (!item) return;

    if (this.isDateInRanges(dateStr, item.paidRanges)) {
      return UI.toast('This day is already marked as paid.');
    }

    const set = new Set(item.skippedDates || []);
    if (set.has(dateStr)) set.delete(dateStr);
    else set.add(dateStr);

    item.skippedDates = Array.from(set).sort();

    UI.setSyncing(true, 'Updating day...');
    try {
      await API.updateRepeatable(item);
      this.render();
    } catch (err) {
      UI.toast('Update failed: ' + err.message);
    } finally {
      UI.setSyncing(false);
    }
  },

  openPayModal(id) {
    const item = this.items.find(x => x.id === id);
    if (!item) return;
    const today = new Date().toISOString().slice(0, 10);
    document.getElementById('payRepId').value = id;
    document.getElementById('payModalTitle').textContent = `Mark Paid: ${item.name}`;
    document.getElementById('payFrom').value = item.startDate;
    document.getElementById('payTo').value = today;
    this.updatePayPreview();
    document.getElementById('payModal').classList.remove('hidden');
  },

  updatePayPreview() {
    const id = document.getElementById('payRepId').value;
    const from = document.getElementById('payFrom').value;
    const to = document.getElementById('payTo').value;
    const item = this.items.find(x => x.id === id);
    if (!item || !from || !to || from > to) {
      document.getElementById('payPreview').textContent = 'Select a valid date range.';
      return;
    }
    const cfg = Config.get();
    const days = this.countUnpaidInRange(item, from, to);
    const total = days * item.rate;
    document.getElementById('payPreview').textContent =
      `${days} unpaid day(s) × ${UI.formatMoney(item.rate, cfg.currency)} = ${UI.formatMoney(total, cfg.currency)}`;
  },

  async confirmPaid(e) {
    e.preventDefault();
    const id = document.getElementById('payRepId').value;
    const from = document.getElementById('payFrom').value;
    const to = document.getElementById('payTo').value;
    const item = this.items.find(x => x.id === id);
    if (!item || from > to) return UI.toast('Invalid date range');

    const days = this.countUnpaidInRange(item, from, to);
    if (days === 0) return UI.toast('No unpaid days in this range.');

    const amount = days * item.rate;
    item.paidRanges = [...(item.paidRanges || []), { from, to, days, amount }];

    UI.setSyncing(true, 'Recording payment...');
    try {
      await API.updateRepeatable(item);
      await API.add({
        date: to,
        type: 'expense',
        category: item.category || 'Groceries',
        description: `${item.name} (${from} to ${to}, ${days} days)`,
        paymentMode: item.paymentMode || 'UPI',
        amount
      });
      document.getElementById('payModal').classList.add('hidden');
      UI.toast('Marked paid & added to Transactions!');
      await App.sync();
    } catch (err) {
      UI.toast('Payment failed: ' + err.message);
    } finally {
      UI.setSyncing(false);
    }
  },

  async removeItem(id) {
    if (!confirm('Delete this repeatable item?')) return;
    UI.setSyncing(true, 'Deleting...');
    try {
      await API.deleteRepeatable(id);
      await this.load();
      UI.toast('Removed');
    } catch (err) {
      UI.toast('Delete failed: ' + err.message);
    } finally {
      UI.setSyncing(false);
    }
  },

  render() {
    const container = document.getElementById('repList');
    const cfg = Config.get();
    const days = this.getDaysInMonth(this.activeMonth);

    if (!this.items.length) {
      container.innerHTML = '<p class="muted">No repeatable items yet. Add milk, newspaper, or tiffin on the left.</p>';
      return;
    }

    container.innerHTML = this.items.map(item => {
      const pending = this.getPendingTotal(item);
      const dayButtons = days.map(ds => {
        const dNum = ds.slice(8, 10);
        const isBeforeStart = ds < item.startDate;
        const isSkipped = (item.skippedDates || []).includes(ds);
        const isPaid = this.isDateInRanges(ds, item.paidRanges);

        let cls = 'day-pill';
        if (isBeforeStart) cls += ' day-off';
        else if (isPaid) cls += ' day-paid';
        else if (isSkipped) cls += ' day-skip';

        return `<button type="button" class="${cls}" data-rep="${item.id}" data-date="${ds}" ${isBeforeStart ? 'disabled' : ''} title="${ds}">${dNum}</button>`;
      }).join('');

      return `
        <div class="rep-card">
          <div class="rep-head">
            <div>
              <strong>${UI.escape(item.name)}</strong>
              <span class="badge">${UI.formatMoney(item.rate, cfg.currency)} / day</span>
              <div class="muted small">Started: ${item.startDate} • Pending till today: <strong>${pending.count} day(s) (${UI.formatMoney(pending.amount, cfg.currency)})</strong></div>
            </div>
            <div class="btn-row">
              <button class="btn btn-primary" data-pay="${item.id}">Mark Paid</button>
              <button class="action-btn del" data-delrep="${item.id}">Del</button>
            </div>
          </div>
          <div class="day-grid">${dayButtons}</div>
          <div class="legend small muted">
            <span><i class="dot"></i> Unpaid</span>
            <span><i class="dot skip"></i> Skipped (click day)</span>
            <span><i class="dot paid"></i> Paid</span>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('[data-date]').forEach(btn => {
      btn.addEventListener('click', () => this.toggleSkip(btn.dataset.rep, btn.dataset.date));
    });
    container.querySelectorAll('[data-pay]').forEach(btn => {
      btn.addEventListener('click', () => this.openPayModal(btn.dataset.pay));
    });
    container.querySelectorAll('[data-delrep]').forEach(btn => {
      btn.addEventListener('click', () => this.removeItem(btn.dataset.delrep));
    });
  },

  bindEvents() {
    document.getElementById('repStart').value = new Date().toISOString().slice(0, 10);
    document.getElementById('repMonth').value = this.activeMonth;
    document.getElementById('repForm').addEventListener('submit', e => this.addItem(e));
    document.getElementById('repMonth').addEventListener('change', e => {
      this.activeMonth = e.target.value || new Date().toISOString().slice(0, 7);
      this.render();
    });
    document.getElementById('payFrom').addEventListener('change', () => this.updatePayPreview());
    document.getElementById('payTo').addEventListener('change', () => this.updatePayPreview());
    document.getElementById('payForm').addEventListener('submit', e => this.confirmPaid(e));
    document.getElementById('closePayModal').addEventListener('click', () => {
      document.getElementById('payModal').classList.add('hidden');
    });
  }
};

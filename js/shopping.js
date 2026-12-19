const Shopping = {
  KEY: 'expense_tracker_shopping_v1',
  data: { budget: 0, items: [] },

  init() {
    this.load();
    this.bindEvents();
    this.render();
  },

  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.KEY));
      if (saved && Array.isArray(saved.items)) {
        this.data = saved;
      }
    } catch {
      this.data = { budget: 0, items: [] };
    }
  },

  save() {
    localStorage.setItem(this.KEY, JSON.stringify(this.data));
  },

  addItem(e) {
    e.preventDefault();
    const input = document.getElementById('shopItemName');
    const name = input.value.trim();
    if (!name) return;

    this.data.items.push({
      id: 'SHOP-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      name,
      price: null,
      boughtAt: null
    });

    input.value = '';
    this.save();
    this.render();
    input.focus();
  },

  savePrice(id, rawValue) {
    const item = this.data.items.find(x => x.id === id);
    if (!item) return;

    const val = parseFloat(rawValue);
    if (isNaN(val) || val < 0) {
      item.price = null;
      item.boughtAt = null;
    } else {
      item.price = val;
      item.boughtAt = Date.now();
    }

    this.save();
    this.render();
  },

  removeItem(id) {
    this.data.items = this.data.items.filter(x => x.id !== id);
    this.save();
    this.render();
  },

  clearBought() {
    const boughtCount = this.data.items.filter(x => x.price !== null).length;
    if (!boughtCount) return UI.toast('No bought items to clear.');
    if (!confirm(`Clear ${boughtCount} bought item(s) without adding to expenses?`)) return;
    this.data.items = this.data.items.filter(x => x.price === null);
    this.save();
    this.render();
    UI.toast('Cleared bought items');
  },

  addToExpense() {
    const bought = this.data.items.filter(x => x.price !== null && x.price > 0);
    if (!bought.length) {
      return UI.toast('Enter a price for at least one item first.');
    }

    const total = bought.reduce((sum, x) => sum + Number(x.price), 0);
    const names = bought.map(x => `${x.name} (${x.price})`).join(', ');
    const category = document.getElementById('shopCategory').value.trim() || 'Shopping';
    const paymentMode = document.getElementById('shopMode').value || 'UPI';

    const txPayload = {
      id: 'EXP-' + Date.now(),
      date: new Date().toISOString().slice(0, 10),
      type: 'expense',
      category,
      description: `Shopping: ${names}`,
      paymentMode,
      amount: Number(total.toFixed(2)),
      createdAt: new Date().toISOString()
    };

    // Instant add to main Transactions & silent Google Sheet backup
    App.items.unshift(txPayload);
    App.saveCache();
    App.applyFilters();
    App.enqueue({ action: 'add', data: txPayload });

    // Remove the items that were just logged
    this.data.items = this.data.items.filter(x => x.price === null);
    this.save();
    this.render();
    UI.toast(`Added ${bought.length} item(s) to Expenses!`);
  },

  render() {
    const cfg = Config.get() || { currency: '₹' };
    const cur = cfg.currency;

    const budgetInput = document.getElementById('shopBudget');
    if (document.activeElement !== budgetInput) {
      budgetInput.value = this.data.budget || '';
    }

    const bought = this.data.items.filter(x => x.price !== null);
    const pending = this.data.items.filter(x => x.price === null);
    const spent = bought.reduce((sum, x) => sum + Number(x.price), 0);
    const left = (Number(this.data.budget) || 0) - spent;

    document.getElementById('shopBudgetDisplay').textContent = UI.formatMoney(this.data.budget || 0, cur);
    document.getElementById('shopSpentDisplay').textContent = UI.formatMoney(spent, cur);

    const leftEl = document.getElementById('shopLeftDisplay');
    leftEl.textContent = UI.formatMoney(left, cur);
    leftEl.style.color = left < 0 ? 'var(--expense)' : 'var(--income)';

    // Sort: pending items first, bought items at the bottom
    const ordered = [
      ...pending,
      ...bought.sort((a, b) => (a.boughtAt || 0) - (b.boughtAt || 0))
    ];

    const listEl = document.getElementById('shopList');
    const countEl = document.getElementById('shopCount');
    countEl.textContent = `${pending.length} left • ${bought.length} bought`;

    const addBtn = document.getElementById('shopAddExpenseBtn');
    addBtn.textContent = bought.length
      ? `Add to Expense (${UI.formatMoney(spent, cur)})`
      : 'Add to Expense';

    if (!ordered.length) {
      listEl.innerHTML = '<p class="muted" style="text-align:center;padding:18px 0;">Your list is empty. Add items you need to buy!</p>';
      return;
    }

    listEl.innerHTML = ordered.map(item => {
      const isBought = item.price !== null;
      return `
        <div class="shop-row ${isBought ? 'is-bought' : ''}">
          <div class="shop-name">
            <strong>${UI.escape(item.name)}</strong>
            ${isBought ? `<span class="badge">${UI.formatMoney(item.price, cur)}</span>` : ''}
          </div>
          <div class="shop-controls">
            <input
              type="number"
              class="shop-price-input"
              step="0.01"
              min="0"
              placeholder="Price"
              value="${isBought ? item.price : ''}"
              data-price-input="${item.id}"
            />
            <button type="button" class="btn btn-primary shop-save-btn" data-save-price="${item.id}">
              ${isBought ? 'Update' : 'Done'}
            </button>
            <button type="button" class="action-btn del" data-del-shop="${item.id}">✕</button>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-save-price]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.savePrice;
        const input = listEl.querySelector(`[data-price-input="${id}"]`);
        this.savePrice(id, input.value);
      });
    });

    listEl.querySelectorAll('[data-price-input]').forEach(input => {
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.savePrice(input.dataset.priceInput, input.value);
        }
      });
    });

    listEl.querySelectorAll('[data-del-shop]').forEach(btn => {
      btn.addEventListener('click', () => this.removeItem(btn.dataset.delShop));
    });
  },

  bindEvents() {
    document.getElementById('shopBudget').addEventListener('input', e => {
      this.data.budget = parseFloat(e.target.value) || 0;
      this.save();
      this.render();
    });
    document.getElementById('shopForm').addEventListener('submit', e => this.addItem(e));
    document.getElementById('shopAddExpenseBtn').addEventListener('click', () => this.addToExpense());
    document.getElementById('shopClearBoughtBtn').addEventListener('click', () => this.clearBought());
  }
};

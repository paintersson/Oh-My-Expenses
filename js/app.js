const App = {
  items: [],
  syncQueue: [],
  isFlushing: false,
  CACHE_TX: 'expense_tracker_tx_cache_v1',
  CACHE_REP: 'expense_tracker_rep_cache_v1',
  QUEUE_KEY: 'expense_tracker_sync_queue_v1',

  init() {
    Config.setTheme(Config.getTheme());
    this.loadCache();
    this.bindEvents();
    document.getElementById('entryDate').value = new Date().toISOString().slice(0, 10);
    UI.populateCategories('income');

    const cfg = Config.get();
    if (!cfg) {
      UI.showView('setupView');
    } else if (!Config.isUnlocked()) {
      UI.showView('loginView');
    } else {
      this.openApp();
    }
  },

  loadCache() {
    try {
      this.items = JSON.parse(localStorage.getItem(this.CACHE_TX)) || [];
      this.syncQueue = JSON.parse(localStorage.getItem(this.QUEUE_KEY)) || [];
    } catch {
      this.items = [];
      this.syncQueue = [];
    }
  },

  saveCache() {
    localStorage.setItem(this.CACHE_TX, JSON.stringify(this.items));
  },

  saveQueue() {
    localStorage.setItem(this.QUEUE_KEY, JSON.stringify(this.syncQueue));
  },

  setStatus(text) {
    const cfg = Config.get();
    const base = cfg ? `Signed in as ${cfg.username}` : '';
    document.getElementById('headerSubtitle').textContent = text ? `${base} • ${text}` : base;
  },

  enqueue(task) {
    this.syncQueue.push(task);
    this.saveQueue();
    this.flushQueue();
  },

  async flushQueue() {
    if (this.isFlushing || !this.syncQueue.length) return;
    this.isFlushing = true;
    this.setStatus('Backing up...');

    while (this.syncQueue.length) {
      const task = this.syncQueue[0];
      try {
        await API.post(task);
        this.syncQueue.shift();
        this.saveQueue();
      } catch {
        this.isFlushing = false;
        this.setStatus(`${this.syncQueue.length} pending backup`);
        return;
      }
    }

    this.isFlushing = false;
    this.setStatus('Backed up');
  },

  async openApp() {
    UI.showView('appView');
    this.applyFilters();
    Repeatables.loadFromCache();
    this.setStatus(this.syncQueue.length ? `${this.syncQueue.length} pending backup` : 'Backed up');

    await this.flushQueue();
    this.sync(true);
  },

  async sync(silent = false) {
    if (!silent) this.setStatus('Syncing...');
    try {
      await this.flushQueue();
      if (this.syncQueue.length) return;

      const [txData, repData] = await Promise.all([
        API.fetchAll(),
        API.fetchRepeatables()
      ]);

      this.items = txData;
      this.saveCache();
      this.applyFilters();

      Repeatables.items = repData;
      Repeatables.saveCache();
      Repeatables.render();

      this.setStatus('Backed up');
      if (!silent) UI.toast('Synced with Google Sheet');
    } catch (err) {
      this.setStatus('Offline (using local copy)');
      if (!silent) UI.toast('Sync failed: ' + err.message);
    }
  },

  getFiltered() {
    const q = document.getElementById('searchInput').value.trim().toLowerCase();
    const type = document.getElementById('filterType').value;
    const month = document.getElementById('filterMonth').value;

    return this.items.filter(item => {
      if (type !== 'all' && item.type !== type) return false;
      if (month && !String(item.date || '').startsWith(month)) return false;
      if (q) {
        const hay = `${item.description} ${item.category} ${item.paymentMode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  },

  applyFilters() {
    const cfg = Config.get();
    if (!cfg) return;
    const filtered = this.getFiltered();
    UI.renderSummary(filtered, cfg.currency);
    UI.renderBreakdowns(filtered, cfg.currency);
    UI.renderTable(
      filtered,
      cfg.currency,
      id => this.startEdit(id),
      id => this.deleteEntry(id)
    );
  },

  applyEntryModalTheme(type) {
    const card = document.getElementById('entryModalCard');
    card.classList.toggle('theme-income', type === 'income');
    card.classList.toggle('theme-expense', type === 'expense');
  },

  openEntryModal(type = 'expense') {
    this.resetForm();
    document.getElementById('entryType').value = type;
    UI.populateCategories(type);
    this.applyEntryModalTheme(type);
    document.getElementById('entryModal').classList.remove('hidden');
  },

  closeEntryModal() {
    document.getElementById('entryModal').classList.add('hidden');
  },

  startEdit(id) {
    const item = this.items.find(x => String(x.id) === String(id));
    if (!item) return;

    document.getElementById('formTitle').textContent = 'Edit Entry';
    document.getElementById('entryId').value = item.id;
    document.getElementById('entryType').value = item.type;
    this.applyEntryModalTheme(item.type);
    UI.populateCategories(item.type, item.category);
    document.getElementById('entryDate').value = String(item.date).slice(0, 10);
    document.getElementById('entryAmount').value = item.amount;
    document.getElementById('entryMode').value = item.paymentMode || 'UPI';
    document.getElementById('entryDesc').value = item.description;
    document.getElementById('cancelEditBtn').classList.remove('hidden');
    document.getElementById('saveEntryBtn').textContent = 'Update Entry';
    document.getElementById('entryModal').classList.remove('hidden');
  },

  resetForm() {
    document.getElementById('formTitle').textContent = 'Add Entry';
    document.getElementById('entryId').value = '';
    document.getElementById('entryForm').reset();
    document.getElementById('entryDate').value = new Date().toISOString().slice(0, 10);
    UI.populateCategories('income');
    this.applyEntryModalTheme('income');
    document.getElementById('cancelEditBtn').classList.add('hidden');
    document.getElementById('saveEntryBtn').textContent = 'Save to Sheet';
  },

  deleteEntry(id) {
    if (!confirm('Delete this entry?')) return;
    this.items = this.items.filter(x => String(x.id) !== String(id));
    this.saveCache();
    this.applyFilters();
    UI.toast('Deleted');
    this.enqueue({ action: 'delete', id });
  },

  exportCsv() {
    const rows = this.getFiltered();
    if (!rows.length) return UI.toast('No entries to export');
    const headers = ['Date', 'Type', 'Category', 'Description', 'Payment Mode', 'Amount'];
    const csv = [
      headers.join(','),
      ...rows.map(r => [
        String(r.date).slice(0, 10),
        r.type,
        `"${String(r.category).replace(/"/g, '""')}"`,
        `"${String(r.description).replace(/"/g, '""')}"`,
        r.paymentMode,
        r.amount
      ].join(','))
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `expenses_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  },

  bindEvents() {
    document.getElementById('testConnectionBtn').addEventListener('click', async () => {
      const url = document.getElementById('setupUrl').value.trim();
      const status = document.getElementById('setupStatus');
      if (!url) {
        status.textContent = 'Please paste your Apps Script URL first.';
        status.className = 'status-text error';
        return;
      }
      status.textContent = 'Testing connection...';
      status.className = 'status-text';
      try {
        const res = await API.ping(url);
        status.textContent = res.ok ? 'Connected! You are ready to save.' : (res.error || 'Connection failed');
        status.className = res.ok ? 'status-text ok' : 'status-text error';
      } catch {
        status.textContent = 'Could not reach URL. Check deployment access is set to "Anyone".';
        status.className = 'status-text error';
      }
    });

    document.getElementById('setupForm').addEventListener('submit', async e => {
      e.preventDefault();
      const scriptUrl = document.getElementById('setupUrl').value.trim();
      const username = document.getElementById('setupUser').value.trim();
      const currency = document.getElementById('setupCurrency').value.trim() || '₹';
      const passHash = await Config.hashPassword(document.getElementById('setupPass').value);

      Config.save({ scriptUrl, username, currency, passHash });
      Config.setUnlocked(true);
      UI.toast('Setup saved!');
      await this.openApp();
    });

    document.getElementById('loginForm').addEventListener('submit', async e => {
      e.preventDefault();
      const cfg = Config.get();
      const user = document.getElementById('loginUser').value.trim();
      const passHash = await Config.hashPassword(document.getElementById('loginPass').value);

      if (user === cfg.username && passHash === cfg.passHash) {
        document.getElementById('loginError').textContent = '';
        Config.setUnlocked(true);
        await this.openApp();
      } else {
        document.getElementById('loginError').textContent = 'Invalid username or password.';
      }
    });

    const goToSetup = () => {
      const cfg = Config.get();
      if (cfg) {
        document.getElementById('setupUrl').value = cfg.scriptUrl || '';
        document.getElementById('setupUser').value = cfg.username || '';
        document.getElementById('setupCurrency').value = cfg.currency || '₹';
      }
      UI.showView('setupView');
    };
    document.getElementById('openSetupFromLogin').addEventListener('click', goToSetup);
    document.getElementById('settingsBtn').addEventListener('click', goToSetup);

    // Settings modal
    const settingsModal = document.getElementById('settingsModal');
    const closeSettings = () => settingsModal.classList.add('hidden');
    document.getElementById('openSettingsMenuBtn').addEventListener('click', () => {
      settingsModal.classList.remove('hidden');
    });
    document.getElementById('closeSettingsModal').addEventListener('click', closeSettings);
    settingsModal.addEventListener('click', e => {
      if (e.target === settingsModal) closeSettings();
    });
    ['themeToggleBtn', 'refreshBtn', 'exportCsvBtn', 'settingsBtn', 'logoutBtn'].forEach(id => {
      document.getElementById(id).addEventListener('click', closeSettings);
    });

    document.getElementById('themeToggleBtn').addEventListener('click', () => {
      Config.setTheme(Config.getTheme() === 'dark' ? 'light' : 'dark');
    });
    document.getElementById('refreshBtn').addEventListener('click', () => this.sync(false));
    document.getElementById('exportCsvBtn').addEventListener('click', () => this.exportCsv());
    document.getElementById('logoutBtn').addEventListener('click', () => {
      Config.setUnlocked(false);
      UI.showView('loginView');
    });

    // Floating + button & dynamic-theme Add Entry modal
    document.getElementById('fabAddBtn').addEventListener('click', () => this.openEntryModal('income'));
    document.getElementById('closeEntryModal').addEventListener('click', () => this.closeEntryModal());
    document.getElementById('cancelEditBtn').addEventListener('click', () => this.closeEntryModal());
    document.getElementById('entryModal').addEventListener('click', e => {
      if (e.target.id === 'entryModal') this.closeEntryModal();
    });

    document.getElementById('entryType').addEventListener('change', e => {
      UI.populateCategories(e.target.value);
      this.applyEntryModalTheme(e.target.value);
    });

    // Save / Update entry
    document.getElementById('entryForm').addEventListener('submit', e => {
      e.preventDefault();
      const existingId = document.getElementById('entryId').value;
      const payload = {
        id: existingId || ('EXP-' + Date.now()),
        date: document.getElementById('entryDate').value,
        type: document.getElementById('entryType').value,
        category: document.getElementById('entryCategory').value,
        description: document.getElementById('entryDesc').value.trim(),
        paymentMode: document.getElementById('entryMode').value,
        amount: Number(document.getElementById('entryAmount').value),
        createdAt: new Date().toISOString()
      };

      if (existingId) {
        const idx = this.items.findIndex(x => String(x.id) === String(existingId));
        if (idx !== -1) this.items[idx] = { ...this.items[idx], ...payload };
        this.enqueue({ action: 'update', data: payload });
        UI.toast('Updated');
      } else {
        this.items.unshift(payload);
        this.enqueue({ action: 'add', data: payload });
        UI.toast('Saved');
      }

      this.saveCache();
      this.applyFilters();
      this.closeEntryModal();
      this.resetForm();
    });

    // Dual-view dot toggles (Income & Expenses cards)
    document.querySelectorAll('.view-dots').forEach(group => {
      const card = group.dataset.card;
      const numEl = document.getElementById(card === 'income' ? 'incomeNumView' : 'expenseNumView');
      const chartEl = document.getElementById(card === 'income' ? 'incomeChartView' : 'expenseChartView');
      group.querySelectorAll('.dot-btn').forEach(dot => {
        dot.addEventListener('click', () => {
          group.querySelectorAll('.dot-btn').forEach(d => d.classList.remove('active'));
          dot.classList.add('active');
          const showChart = dot.dataset.view === 'chart';
          numEl.classList.toggle('hidden', showChart);
          chartEl.classList.toggle('hidden', !showChart);
        });
      });
    });

    ['searchInput', 'filterType', 'filterMonth'].forEach(id => {
      document.getElementById(id).addEventListener('input', () => this.applyFilters());
    });

    window.addEventListener('online', () => this.flushQueue());

    Repeatables.bindEvents();
    Shopping.init();

    // Bottom pill nav tab switching
    document.querySelectorAll('.nav-pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.nav-pill-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const target = btn.dataset.tab;
        document.getElementById('txTab').classList.toggle('hidden', target !== 'txTab');
        document.getElementById('repTab').classList.toggle('hidden', target !== 'repTab');
        document.getElementById('shopTab').classList.toggle('hidden', target !== 'shopTab');
      });
    });
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());

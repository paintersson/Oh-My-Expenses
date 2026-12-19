const App = {
  items: [],

  init() {
    Config.setTheme(Config.getTheme());
    this.bindEvents();
    document.getElementById('entryDate').value = new Date().toISOString().slice(0, 10);
    UI.populateCategories('expense');

    const cfg = Config.get();
    if (!cfg) {
      UI.showView('setupView');
    } else if (!Config.isUnlocked()) {
      UI.showView('loginView');
    } else {
      this.openApp();
    }
  },

  async openApp() {
    const cfg = Config.get();
    document.getElementById('headerSubtitle').textContent = `Signed in as ${cfg.username}`;
    UI.showView('appView');
    await this.sync();
  },

  async sync() {
    UI.setSyncing(true, 'Syncing with Google Sheet...');
    try {
      this.items = await API.fetchAll();
      this.applyFilters();
      await Repeatables.load(); // <-- NEW: Loads daily repeatables
    } catch (err) {
      UI.toast('Sync failed: ' + err.message);
    } finally {
      UI.setSyncing(false);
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
    const filtered = this.getFiltered();
    UI.renderSummary(filtered, cfg.currency);
    UI.renderTable(
      filtered,
      cfg.currency,
      id => this.startEdit(id),
      id => this.deleteEntry(id)
    );
  },

  startEdit(id) {
    const item = this.items.find(x => String(x.id) === String(id));
    if (!item) return;

    document.getElementById('formTitle').textContent = 'Edit Entry';
    document.getElementById('entryId').value = item.id;
    document.getElementById('entryType').value = item.type;
    UI.populateCategories(item.type, item.category);
    document.getElementById('entryDate').value = String(item.date).slice(0, 10);
    document.getElementById('entryAmount').value = item.amount;
    document.getElementById('entryMode').value = item.paymentMode || 'UPI';
    document.getElementById('entryDesc').value = item.description;
    document.getElementById('cancelEditBtn').classList.remove('hidden');
    document.getElementById('saveEntryBtn').textContent = 'Update Entry';
  },

  resetForm() {
    document.getElementById('formTitle').textContent = 'Add Entry';
    document.getElementById('entryId').value = '';
    document.getElementById('entryForm').reset();
    document.getElementById('entryDate').value = new Date().toISOString().slice(0, 10);
    UI.populateCategories('expense');
    document.getElementById('cancelEditBtn').classList.add('hidden');
    document.getElementById('saveEntryBtn').textContent = 'Save to Sheet';
  },

  async deleteEntry(id) {
    if (!confirm('Delete this entry from your Google Sheet?')) return;
    UI.setSyncing(true, 'Deleting entry...');
    try {
      await API.remove(id);
      UI.toast('Deleted');
      await this.sync();
    } catch (err) {
      UI.toast('Delete failed: ' + err.message);
      UI.setSyncing(false);
    }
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
    // Test connection on Setup page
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

    // Save Setup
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

    // Login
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

    // Open Setup view from Login or Header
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

    // Header Actions
    document.getElementById('themeToggleBtn').addEventListener('click', () => {
      Config.setTheme(Config.getTheme() === 'dark' ? 'light' : 'dark');
    });
    document.getElementById('refreshBtn').addEventListener('click', () => this.sync());
    document.getElementById('exportCsvBtn').addEventListener('click', () => this.exportCsv());
    document.getElementById('logoutBtn').addEventListener('click', () => {
      Config.setUnlocked(false);
      UI.showView('loginView');
    });

    // Form changes
    document.getElementById('entryType').addEventListener('change', e => {
      UI.populateCategories(e.target.value);
    });
    document.getElementById('cancelEditBtn').addEventListener('click', () => this.resetForm());

    // Save / Update entry
    document.getElementById('entryForm').addEventListener('submit', async e => {
      e.preventDefault();
      const id = document.getElementById('entryId').value;
      const payload = {
        id: id || undefined,
        date: document.getElementById('entryDate').value,
        type: document.getElementById('entryType').value,
        category: document.getElementById('entryCategory').value,
        description: document.getElementById('entryDesc').value.trim(),
        paymentMode: document.getElementById('entryMode').value,
        amount: Number(document.getElementById('entryAmount').value)
      };

      UI.setSyncing(true, id ? 'Updating entry...' : 'Saving to Google Sheet...');
      try {
        if (id) await API.update(payload);
        else await API.add(payload);
        this.resetForm();
        UI.toast(id ? 'Updated!' : 'Saved!');
        await this.sync();
      } catch (err) {
        UI.toast('Save failed: ' + err.message);
        UI.setSyncing(false);
      }
    });

    // Live Filters
    ['searchInput', 'filterType', 'filterMonth'].forEach(id => {
      document.getElementById(id).addEventListener('input', () => this.applyFilters());
    });

    // <-- NEW: Daily Repeatables events & Tab switching
    Repeatables.bindEvents();

    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const target = btn.dataset.tab;
        document.getElementById('txTab').classList.toggle('hidden', target !== 'txTab');
        document.getElementById('repTab').classList.toggle('hidden', target !== 'repTab');
      });
    });
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());

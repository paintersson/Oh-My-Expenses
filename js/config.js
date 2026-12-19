const Config = {
  KEY: 'expense_tracker_config_v1',
  SESSION_KEY: 'expense_tracker_unlocked',

  CATEGORIES: {
    expense: ['Food & Dining', 'Groceries', 'Transport & Fuel', 'Bills & Utilities', 'Shopping', 'Health', 'Education', 'Other'],
    income: ['Salary', 'Freelance', 'Business', 'Gift', 'Refund', 'Other']
  },

  async hashPassword(password) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  },

  get() {
    try {
      return JSON.parse(localStorage.getItem(this.KEY)) || null;
    } catch {
      return null;
    }
  },

  save(cfg) {
    localStorage.setItem(this.KEY, JSON.stringify(cfg));
  },

  clear() {
    localStorage.removeItem(this.KEY);
    sessionStorage.removeItem(this.SESSION_KEY);
  },

  isUnlocked() {
    return sessionStorage.getItem(this.SESSION_KEY) === 'true';
  },

  setUnlocked(val) {
    sessionStorage.setItem(this.SESSION_KEY, val ? 'true' : 'false');
  },

  getTheme() {
    return localStorage.getItem('expense_tracker_theme') || 'light';
  },

  setTheme(theme) {
    localStorage.setItem('expense_tracker_theme', theme);
    document.body.classList.toggle('dark', theme === 'dark');
  }
};

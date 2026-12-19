const API = {
  getUrl() {
    const cfg = Config.get();
    return cfg ? cfg.scriptUrl : '';
  },

  async ping(url) {
    const res = await fetch(`${url}?action=ping`, { method: 'GET' });
    if (!res.ok) throw new Error('Network response was not ok');
    return res.json();
  },

  async fetchAll() {
    const url = this.getUrl();
    const res = await fetch(`${url}?action=list`, { method: 'GET' });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Failed to load data');
    return json.data || [];
  },

  // Uses text/plain to avoid CORS preflight issues with Google Apps Script
  async post(payload) {
    const url = this.getUrl();
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Sync failed');
    return json;
  },

  add(item) {
    return this.post({ action: 'add', data: item });
  },

  update(item) {
    return this.post({ action: 'update', data: item });
  },

  remove(id) {
    return this.post({ action: 'delete', id });
  },

  async fetchRepeatables() {
    const url = this.getUrl();
    const res = await fetch(`${url}?action=listRepeatables`, { method: 'GET' });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Failed to load repeatables');
    return json.data || [];
  },

  addRepeatable(item) {
    return this.post({ action: 'addRepeatable', data: item });
  },

  updateRepeatable(item) {
    return this.post({ action: 'updateRepeatable', data: item });
  },

  deleteRepeatable(id) {
    return this.post({ action: 'deleteRepeatable', id });
  }
};

'use strict';
// Persistence: small JSON documents in app.getPath('userData').
// Writes are debounced and atomic (write temp file, then rename).
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

class JsonFile {
  constructor(name, fallback) {
    this.file = path.join(app.getPath('userData'), name);
    this.fallback = fallback;
    this.timer = null;
    this.data = this.#read();
  }

  #read() {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return typeof this.fallback === 'function' ? this.fallback() : structuredClone(this.fallback);
    }
  }

  get() {
    return this.data;
  }

  set(data) {
    this.data = data;
    this.scheduleSave();
  }

  scheduleSave(delay = 400) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), delay);
  }

  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    } catch (e) {
      console.error(`[store] failed to save ${this.file}:`, e);
    }
  }
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Browsing history: newest first, capped, de-duplicated for quick re-visits. */
class History {
  constructor() {
    this.f = new JsonFile('history.json', []);
  }
  add(url, title) {
    const list = this.f.get();
    const now = Date.now();
    const recent = list[0];
    if (recent && recent.url === url && now - recent.time < 30 * 60 * 1000) {
      recent.time = now;
      if (title) recent.title = title;
    } else {
      list.unshift({ id: uid(), url, title: title || url, time: now });
      if (list.length > 10000) list.length = 10000;
    }
    this.f.scheduleSave();
  }
  updateTitle(url, title) {
    const e = this.f.get().find((h) => h.url === url);
    if (e && title) {
      e.title = title;
      this.f.scheduleSave();
    }
  }
  query({ query = '', limit = 500 } = {}) {
    const q = String(query).toLowerCase();
    const out = [];
    for (const h of this.f.get()) {
      if (!q || h.url.toLowerCase().includes(q) || (h.title || '').toLowerCase().includes(q)) out.push(h);
      if (out.length >= limit) break;
    }
    return out;
  }
  remove(id) {
    this.f.set(this.f.get().filter((h) => h.id !== id));
  }
  clear() {
    this.f.set([]);
  }
}

class Bookmarks {
  constructor() {
    this.f = new JsonFile('bookmarks.json', []);
  }
  list() {
    return this.f.get();
  }
  find(url) {
    return this.f.get().find((b) => b.url === url);
  }
  add({ url, title }) {
    const existing = this.find(url);
    if (existing) return existing;
    const b = { id: uid(), url, title: title || url, created: Date.now() };
    this.f.set([b, ...this.f.get()]);
    return b;
  }
  update(id, patch) {
    this.f.set(this.f.get().map((b) => (b.id === id ? { ...b, ...pick(patch, ['title', 'url']) } : b)));
  }
  remove(id) {
    this.f.set(this.f.get().filter((b) => b.id !== id));
  }
}

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (typeof obj?.[k] === 'string') out[k] = obj[k];
  return out;
}

module.exports = { JsonFile, History, Bookmarks, uid };

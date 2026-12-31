'use strict';

const fs = require('node:fs');
const path = require('node:path');

/** Tiny DPAPI-backed store. Every value written here is encrypted with Windows DPAPI. */
class SecureStore {
  constructor(directory, dpapi) {
    if (!dpapi) throw new Error('A Windows DPAPI backend is required.');
    this.directory = directory;
    this.dpapi = dpapi;
    fs.mkdirSync(directory, { recursive: true });
  }

  _file(name) {
    if (!/^[a-z0-9._-]+$/i.test(name)) throw new Error('Invalid secure-store key.');
    return path.join(this.directory, `${name}.dpapi`);
  }

  has(name) {
    return fs.existsSync(this._file(name));
  }

  readText(name) {
    const file = this._file(name);
    if (!fs.existsSync(file)) return null;
    try {
      return this.dpapi.unprotect(fs.readFileSync(file));
    } catch {
      return null;
    }
  }

  writeText(name, text) {
    const file = this._file(name);
    const encrypted = this.dpapi.protect(String(text));
    const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temporary, encrypted, { mode: 0o600 });
    fs.renameSync(temporary, file);
  }

  readJson(name) {
    const text = this.readText(name);
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  writeJson(name, value) {
    this.writeText(name, JSON.stringify(value));
  }

  remove(name) {
    try {
      fs.rmSync(this._file(name), { force: true });
    } catch { /* Missing files are already removed. */ }
  }
}

module.exports = { SecureStore };

'use strict';

const { execFileSync } = require('node:child_process');

const PS_PROTECT = [
  'Add-Type -AssemblyName System.Security;',
  '$in=[Console]::In.ReadToEnd().Trim();',
  '$bytes=[Convert]::FromBase64String($in);',
  '$out=[System.Security.Cryptography.ProtectedData]::Protect($bytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser);',
  '[Console]::Out.Write([Convert]::ToBase64String($out))',
].join(' ');

const PS_UNPROTECT = [
  'Add-Type -AssemblyName System.Security;',
  '$in=[Console]::In.ReadToEnd().Trim();',
  '$bytes=[Convert]::FromBase64String($in);',
  '$out=[System.Security.Cryptography.ProtectedData]::Unprotect($bytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser);',
  '[Console]::Out.Write([Convert]::ToBase64String($out))',
].join(' ');

/**
 * Direct Windows DPAPI wrapper (CurrentUser scope) for Node contexts without Electron.
 * Text is passed over stdin so secrets never appear in a command line.
 */
function createPowerShellDpapi(exec = execFileSync) {
  return {
    backend: 'windows-dpapi-powershell',
    protect(text) {
      if (process.platform !== 'win32') throw new Error('Windows DPAPI is only available on Windows.');
      const out = exec('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_PROTECT,
      ], {
        input: Buffer.from(String(text), 'utf8').toString('base64'),
        encoding: 'utf8',
        windowsHide: true,
        timeout: 30000,
      });
      const clean = String(out || '').replace(/\s+/g, '');
      if (!clean) throw new Error('Windows DPAPI encryption returned no data.');
      return Buffer.from(clean, 'base64');
    },
    unprotect(buffer) {
      if (process.platform !== 'win32') throw new Error('Windows DPAPI is only available on Windows.');
      const out = exec('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_UNPROTECT,
      ], {
        input: Buffer.from(buffer).toString('base64'),
        encoding: 'utf8',
        windowsHide: true,
        timeout: 30000,
      });
      const clean = String(out || '').replace(/\s+/g, '');
      if (!clean) throw new Error('Windows DPAPI decryption returned no data.');
      return Buffer.from(clean, 'base64').toString('utf8');
    },
  };
}

/** Electron safeStorage is backed by Windows DPAPI (CurrentUser) on win32. */
function createSafeStorageDpapi(safeStorage) {
  return {
    backend: 'windows-dpapi-safeStorage',
    protect(text) {
      return safeStorage.encryptString(String(text));
    },
    unprotect(buffer) {
      return safeStorage.decryptString(Buffer.from(buffer));
    },
  };
}

/** Explicit in-memory backend, only for tests that run on non-Windows hosts. */
function createInMemoryDpapi() {
  const values = new Map();
  let next = 1;
  return {
    backend: 'memory-test-only',
    protect(text) {
      const id = Buffer.from(`v1:${next++}:${String(text)}`, 'utf8').toString('base64');
      values.set(id, String(text));
      return Buffer.from(id, 'utf8');
    },
    unprotect(buffer) {
      const id = Buffer.from(buffer).toString('utf8');
      if (!values.has(id)) throw new Error('Unknown memory-protected value.');
      return values.get(id);
    },
  };
}

function defaultDpapi() {
  if (process.platform !== 'win32') {
    throw new Error('Scoutdesk activation storage requires Windows DPAPI.');
  }
  if (process.versions && process.versions.electron) {
    try {
      const { safeStorage } = require('electron');
      if (safeStorage && safeStorage.isEncryptionAvailable()) {
        return createSafeStorageDpapi(safeStorage);
      }
    } catch { /* Fall back to direct DPAPI below. */ }
  }
  return createPowerShellDpapi();
}

module.exports = {
  createPowerShellDpapi,
  createSafeStorageDpapi,
  createInMemoryDpapi,
  defaultDpapi,
  PS_PROTECT,
  PS_UNPROTECT,
};

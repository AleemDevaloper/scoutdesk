# Desktop app source

This folder contains the Windows desktop app source used to build the published setup. It is kept separate from the repository-root React/Vite website so both projects can retain their own package files.

Build on Windows with Node.js 24+, npm, and NSIS 3:

```powershell
cd desktop-source
powershell -ExecutionPolicy Bypass -File .\desktop\build.ps1 -SkipTests
```

The build downloads and SHA-256 verifies the pinned Electron, Node, and Chromium runtimes. Local `.env`, workspace data, runtime downloads, and `node_modules` are excluded from Git.

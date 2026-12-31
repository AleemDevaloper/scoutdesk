# Scoutdesk

Scoutdesk combines a local-first Windows sales workspace with a React/Vite public website, customer portal, and Super Admin console.

## Website development

Requirements: Node.js 22+ and npm.

```powershell
npm ci
npm run dev
npm run build
npm start
```

The Vite application is the active frontend. It provides the public pages, `/download`, `/portal`, and `/superadmin`. The Laravel API is configured separately through environment settings; copy `.env.example` into a local environment file and never commit secrets.

## Architecture and product notes

- [Project status and roadmap](docs/PROJECT_STATUS_AND_ROADMAP.md)
- [Architecture and system design](docs/ARCHITECTURE_AND_SYSTEM_DESIGN.md)
- [Product and UI/UX guide](docs/PRODUCT_AND_UX_GUIDE.md)

## Desktop installer

The current Windows installer is about 252 MB. The versioned setup is tracked with Git LFS and published as a GitHub Release asset. Install Git LFS before cloning/pulling so the `.exe` is hydrated; verify it against `Scoutdesk-Setup-x64.release.json` and `SHA256.txt`. Unsigned builds are for local testing only.


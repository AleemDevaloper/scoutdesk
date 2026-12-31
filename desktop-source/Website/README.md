# Scoutdesk website

React 19 frontend built with Vite for the public website, customer portal and Super Admin console. It calls the Laravel SaaS API through `/api/v1`; it does not connect to the desktop worker or local customer database.

## Routes

- Public pages: `/`, `/features`, `/whatsapp-automation`, `/ai-sales-agents`, `/solutions`, `/pricing`, `/download`, `/docs`, `/resources`, `/security`, `/about`, `/contact`, `/demo` and `/legal`.
- `/portal` is the customer portal.
- `/superadmin` is the restricted administrator console.
- `/downloads/windows` is served by the small Node server. It supports byte ranges and checks the installer against the expected size. The installer stays outside `public/`.

## Local development

```powershell
Copy-Item .env.example .env
npm ci
npm run dev
```

Set `VITE_SCOUTDESK_API` in `.env` to the Laravel `/api/v1` base URL. The default is `http://127.0.0.1:9000/api/v1`. Add the website origin to the backend's `SCOUT_CORS_ALLOWED_ORIGINS`.

## Production

```powershell
npm ci
npm run build
npm run start
```

The production server serves the Vite build and the installer route. The marketing pages render in the browser; portal and admin data continue to come from Laravel.

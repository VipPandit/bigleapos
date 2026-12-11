# bigleapos

Big Leap OS — Social Media Management + AI Content Calendar + Standalone Project Management (`/projectmanagament`) + Real-Time Team Chat & Chrome Notifications.

## Quick Local Run
```bash
npm install
npm run server   # Backend API (port 4000) + MongoDB
npm run dev      # Frontend Vite (port 5173)
```

## Auto-Deploy (GitHub → Render + Hostinger Shared Hosting)
- **Backend**: Connected to `render.yaml` (`npm install && npm run build`, `npm start`)
- **Frontend**: `.github/workflows/deploy-hostinger.yml` auto-builds `dist/` and deploys to Hostinger `public_html/` on every push to `main`.

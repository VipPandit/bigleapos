---
title: Big Leap OS
emoji: ⚡
colorFrom: indigo
colorTo: purple
sdk: docker
app_port: 7860
pinned: false
---

# bigleapos

Big Leap OS — Social Media Management + AI Content Calendar + Standalone Project Management (`/projectmanagament`) + Real-Time Team Chat & Chrome Notifications.

## Quick Local Run
```bash
npm install
npm run server   # Backend API (port 4000) + MongoDB
npm run dev      # Frontend Vite (port 5173)
```

## Auto-Deploy (GitHub → Hugging Face Spaces / Render / Hostinger)
- **Hugging Face Spaces (Free Docker, Port 7860)**: `.github/workflows/deploy-huggingface.yml` auto-pushes `main` to your Hugging Face Space when `HF_TOKEN` (secret) and `HF_SPACE` (repo variable, e.g. `username/bigleapos`) are configured in GitHub.
- **Render**: Connected via `render.yaml` (`npm install --include=dev && npm run build`, `npm start`)
- **Frontend (Hostinger Shared Hosting)**: `.github/workflows/deploy-hostinger.yml` auto-builds `dist/` and deploys to Hostinger `public_html/` on every push to `main`.

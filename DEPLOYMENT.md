# Deployment Guide

## Architecture
- **Frontend:** Netlify (Static React App)
- **Backend:** Render.com / Railway.app (Node.js Express Server)

---

## Part 1: Deploy Backend to Render.com (Free Tier)

### Step 1: Prepare Free AI API Keys
Configure at least one free AI provider in your backend environment variables (you can add multiple for automatic failover; if none are set, the backend runs in local Mock Mode):

| Provider | Where to Get a Free Key | Env Variable(s) | Default Model |
| :--- | :--- | :--- | :--- |
| **Groq** | https://console.groq.com/keys | `GROQ_API_KEYS` (comma-separated) | `openai/gpt-oss-120b` |
| **Google Gemini (AI Studio)** | https://aistudio.google.com/apikey | `GEMINI_API_KEY` | `gemini-2.5-flash` |
| **OpenRouter (`:free` models)** | https://openrouter.ai/settings/keys | `OPENROUTER_API_KEY` | `openrouter/free` |
| **Cerebras** | https://cloud.cerebras.ai/ | `CEREBRAS_API_KEY` | `gpt-oss-120b` |
| **Custom OpenAI-Compatible** | e.g., SambaNova, Mistral, Ollama | `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | `gpt-oss-120b` |

> **Security note:** Add API keys ONLY to your backend host (Render/Railway) or `backend/.env`. Never put secret API keys in Netlify/frontend `VITE_*` variables.

### Step 2: Deploy to Render
1. Go to [Render.com](https://render.com) and sign up/login
2. Click "New +" → "Web Service"
3. Connect your GitHub repository
4. Configure:
   - **Name:** `rpg-ai-story-game` (or your preferred service name)
   - **Root Directory:** `backend`
   - **Environment:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free

### Step 3: Add Environment Variables
In the Render dashboard, add one or more free provider configs, for example:
```text
GROQ_API_KEYS=your_groq_key_1,your_groq_key_2
GROQ_MODEL=openai/gpt-oss-120b
GEMINI_API_KEY=your_gemini_api_key
PORT=3001
```
(Optionally set `AI_PROVIDER=groq,gemini,openrouter` to control failover priority.)

### Step 4: Copy Backend URL
After deployment, copy your backend URL (e.g., `https://rpg-ai-story-game.onrender.com`).

---

## Part 2: Deploy Frontend to Netlify

### Step 1: Update Frontend API URL
1. Open `frontend/.env.production`
2. Set `VITE_API_URL` to your actual Render/Railway backend URL (no trailing slash needed).

### Step 2: Deploy to Netlify
1. Go to [Netlify](https://www.netlify.com) and sign up/login
2. Click "Add new site" → "Import an existing project"
3. Connect your GitHub repository
4. Netlify will auto-detect `netlify.toml` (`base = "frontend"`, `publish = "dist"`, Node 20)
5. Click "Deploy site"

### Step 3: Configure Environment Variables (Optional)
If you want to override `frontend/.env.production`:
1. Go to Site settings → Environment variables
2. Add: `VITE_API_URL` = `https://your-backend-url.onrender.com`

---

## Alternative: Deploy Backend to Railway.app
1. Go to [Railway.app](https://railway.app)
2. "New Project" → "Deploy from GitHub repo"
3. Select your repository
4. Configure:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
5. Add the same backend environment variables as above.

---

## Testing Your Deployment

1. **Backend Health Check:**
   - Visit: `https://rpg-ai-story-game.onrender.com/health`
   - Should return `"status":"ok"` along with `ai.mode` (`"live"` or `"mock"`) and active providers.

2. **Frontend:**
   - Visit: `https://dungeonmastergame.netlify.app/`
   - Start a game and play several turns
   - Verify no errors in the browser DevTools Console/Network tabs

---

## Troubleshooting

### 502 Bad Gateway / Slow First Request (Render Free Tier)
Render's free tier spins down after 15 minutes of inactivity and wipes in-memory game sessions on restart. The first request can take 30–60 seconds to wake the service; the frontend automatically retries theme loading during wake-up.

### Rate Limit / Free Tier Quota Exhausted
Configure multiple free providers (for example `GROQ_API_KEYS` + `GEMINI_API_KEY` + `OPENROUTER_API_KEY`). If one provider hits its free TPM/RPD limit, the backend automatically fails over to the next key or provider.

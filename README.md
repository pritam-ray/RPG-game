# 🎲 AI Dungeon Master RPG

A choice-driven, AI-powered interactive text RPG where every decision shapes your character's stats, inventory, NPC relationships, and story arc across a structured 450–500 turn adventure.

**Live Demo:** https://dungeonmastergame.netlify.app/  
**Repository:** https://github.com/pritam-ray/RPG-game

---

## ✨ Features

- **6 Unique Adventure Themes**:
  - ⚔️ **Medieval Fantasy** (`medieval-fantasy`) — Knights, dragons, magic, and ancient kingdoms
  - 🚀 **Sci-Fi Space Opera** (`sci-fi-space`) — Starships, alien civilizations, and cosmic mysteries
  - 🦇 **Gothic Horror** (`horror-gothic`) — Cursed manors, supernatural dread, and survival
  - 🤖 **Cyberpunk Dystopia** (`cyberpunk`) — Megacorporations, netrunners, and neon streets
  - ☢️ **Post-Apocalyptic** (`post-apocalyptic`) — Wasteland scavengers, radiation, and survival
  - ⚙️ **Steampunk Victorian** (`steampunk`) — Airships, clockwork inventors, and steam empires
- **Multi-Provider Free AI Support with Automatic Failover**:
  - Works out of the box with **Groq**, **Google Gemini (AI Studio)**, **OpenRouter (`:free` models)**, **Cerebras**, or any **OpenAI-compatible API** (including local **Ollama** / **LM Studio**).
  - Supports multiple comma-separated API keys per provider and automatic cross-provider failover when rate limits or model errors occur.
  - Built-in **Offline Mock Mode** when no API keys are configured.
- **Character Progression, Archetypes & Tabletop Checks**:
  - Choose an archetype (`Adventurer`, `Vanguard`, `Arcanist`, `Envoy`) and campaign length (`Short 25`, `Standard 75`, or `Epic 450` turns).
  - Automatic d20 skill checks scaled by your character's `Strength`, `Intellect`, or `Charisma` feed into each AI turn.
  - Tracks `Health`, `Mana`, `Strength`, `Intelligence`, `Charisma`, `Level`, `Experience`, clickable inventory items, milestones, and NPC relationships.
- **Bespoke World Art & Dynamic Scene Illustrations**:
  - Each of the 6 worlds ships with bundled widescreen cover art, paired with per-turn AI scene illustrations via Pollinations (`image.pollinations.ai`, no API key required) and seamless local fallback.
- **Flexible Gameplay & Portable Saves**:
  - Choose from 3–4 tailored AI-generated options (`1`–`4` keyboard shortcuts), press `C` for custom actions, or click inventory items directly to use them.
  - 5 narrative phases (`beginning`, `rising`, `climax`, `resolution`, `ending`) plus dramatic early game-over outcomes.
  - Browser `localStorage` auto-snapshots with transparent server restore, plus one-click `.json` save Export & Import.

---

## 🛠️ Tech Stack

- **Frontend:** React 18, Vite 5, native `fetch`, CSS3
- **Backend:** Node.js (v18+/v20+), Express 4, `cors`, `dotenv`, native `fetch` (pointed at OpenAI-compatible free endpoints)
- **Deployment Ready:** Configured for Netlify (frontend) + Render / Railway (backend)

---

## 📁 Project Structure

```text
RPG-game/
├── backend/
│   ├── routes/
│   │   └── game.js          # Session management, progression, level-ups & game routes
│   ├── services/
│   │   └── ai.js            # Multi-provider AI client, key/model failover, JSON normalization & Mock Mode
│   ├── tests/
│   │   └── game.test.js     # Unit and HTTP integration tests (node:test)
│   ├── server.js            # Express app, rate limiter, /health endpoint & error handling
│   ├── .env.example         # Environment template for free AI providers
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── CharacterStats.jsx
│   │   │   ├── ChoiceButtons.jsx
│   │   │   ├── Icons.jsx
│   │   │   └── ThemeSelector.jsx
│   │   ├── services/
│   │   │   └── api.js       # Fetch client with cold-start timeout handling
│   │   ├── styles/
│   │   │   └── App.css
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   ├── vite.config.js
│   ├── .env.production
│   └── package.json
├── DEPLOYMENT.md            # Step-by-step Render / Railway / Netlify deployment guide
├── netlify.toml             # Netlify build & SPA redirect configuration
└── README.md
```

---

## 🚀 Getting Started (Local Development)

### Prerequisites

- **Node.js** v18+ (v20 LTS recommended)
- **npm**
- At least one free AI API key *(optional — runs in Mock Mode without any keys)*

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/pritam-ray/RPG-game.git
cd RPG-game
```

Install backend dependencies:
```bash
cd backend
npm install
```

Install frontend dependencies:
```bash
cd ../frontend
npm install
```

### 2. Configure Free AI API Keys

Copy `backend/.env.example` to `backend/.env`:

```bash
# Windows (PowerShell)
Copy-Item backend/.env.example backend/.env

# macOS / Linux
cp backend/.env.example backend/.env
```

Add one or more free providers in `backend/.env` (leave keys blank or set `MOCK_MODE=true` to test offline):

| Provider | Where to Get a Free Key | Env Variable(s) | Default Model |
| :--- | :--- | :--- | :--- |
| **Groq** | https://console.groq.com/keys | `GROQ_API_KEYS` (comma-separated) | `openai/gpt-oss-120b` |
| **Google Gemini (AI Studio)** | https://aistudio.google.com/apikey | `GEMINI_API_KEY` | `gemini-2.5-flash` |
| **OpenRouter (`:free` models)** | https://openrouter.ai/settings/keys | `OPENROUTER_API_KEY` | `openrouter/free` |
| **Cerebras** | https://cloud.cerebras.ai/ | `CEREBRAS_API_KEY` | `gpt-oss-120b` |
| **Custom / Local (Ollama, etc.)** | Local or OpenAI-compatible host | `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | `gpt-oss-120b` |

> ⚠️ **Security Note:** Never prefix secret backend API keys with `VITE_` or place them inside `frontend/.env*`, as Vite embeds `VITE_*` variables into the public browser bundle.

### 3. Run the App

Start the backend (`http://localhost:3001`):
```bash
cd backend
npm run dev
```

Start the frontend (`http://localhost:5173`) in a second terminal:
```bash
cd frontend
npm run dev
```

Run backend tests:
```bash
cd backend
npm test
```

Open `http://localhost:5173` in your browser.

---

## ⚙️ Environment Variables

### Backend (`backend/.env`)

- `AI_PROVIDER` — Optional comma-separated provider priority (default: `auto`, meaning `custom,groq,gemini,openrouter,cerebras`)
- `GROQ_API_KEYS` / `GROQ_API_KEY` — One or more Groq keys (`gsk_...`)
- `GROQ_MODEL` — Defaults to `openai/gpt-oss-120b` (auto-falls back to `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`)
- `GEMINI_API_KEY` / `GEMINI_API_KEYS` — Google AI Studio key(s)
- `GEMINI_MODEL` — Defaults to `gemini-2.5-flash`
- `OPENROUTER_API_KEY` / `OPENROUTER_API_KEYS` — OpenRouter key(s)
- `OPENROUTER_MODEL` — Defaults to `openrouter/free`
- `CEREBRAS_API_KEY` / `CEREBRAS_API_KEYS` — Cerebras key(s)
- `CEREBRAS_MODEL` — Defaults to `gpt-oss-120b`
- `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` — Custom OpenAI-compatible provider (e.g., `http://localhost:11434/v1` for Ollama)
- `MOCK_MODE` — Set `true` to force local Mock Mode
- `RATE_LIMIT_MAX` — Max `POST /api/game/*` requests per minute per IP (default: `60`)
- `PORT` — Backend server port (default: `3001`)

### Frontend (`frontend/.env` or `frontend/.env.production`)

- `VITE_API_URL` — Backend URL (defaults to `http://localhost:3001` locally; set to your Render/Railway URL in production)

---

## 🧠 How It Works

1. **Context Management:** Instead of replaying unbounded turn history (which hits free-tier token-per-minute caps), the backend sends a compact character/world snapshot (`characterName`, stats, level, inventory, relationships, major choices, achievements, and story arc) along with a bounded sliding window of the most recent turns.
2. **Structured AI Output:** The AI responds in JSON (`narration`, `choices`, `statChanges`, `itemsFound`, `itemsUsed`, `achievements`, `majorChoice`, `relationships`, `storyArc`, `isGameOver`, `gameOverReason`). The backend parses, sanitizes, and normalizes all fields before updating session state.
3. **Progression & Story Arcs:**
   - **Beginning** (`0–20%`), **Rising** (`20–50%`), **Climax** (`50–75%`), **Resolution** (`75–95%`), **Ending** (`95–100%` across 475 turns).
   - Level-up threshold scales at `level * 100` XP, increasing `maxHealth` (`+20`) and `maxMana` (`+15`) per level.
   - Note: Sessions are stored in memory (`Map`, 24h inactivity timeout). For multi-instance or persistent cloud storage across server restarts, replace the store in `backend/routes/game.js` with Redis or a database.

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Returns server status and active AI mode/providers |
| `GET` | `/api/game/themes` | Returns the 6 available RPG themes |
| `POST` | `/api/game/start` | Starts a new session (`{ theme, characterName, characterClass, maxTurns }`) |
| `POST` | `/api/game/action` | Advances the story with a d20 skill check (`{ sessionId, action }`) |
| `POST` | `/api/game/restore` | Restores a saved or exported JSON game snapshot |
| `GET` | `/api/game/state/:sessionId` | Retrieves current state & history for resuming |

---

## 🌐 Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for complete instructions to deploy the frontend to **Netlify** and the backend to **Render.com** or **Railway.app**.

---

## 🐛 Troubleshooting

- **Model 404 or rate limit errors:** Verify your key and active models on your provider dashboard (for Groq, check `https://console.groq.com/settings/limits`) or add a second free provider key (such as Gemini or OpenRouter) for automatic failover.
- **Frontend cannot connect to backend:** Confirm the backend is running on port `3001` (or `VITE_API_URL` matches your deployed backend URL without extra paths).
- **Render free-tier cold starts:** Sleeping free instances can take 30–60 seconds to wake up; the frontend wakes `/health` on mount and automatically retries loading themes.

---

## 📝 License

This project is open source and available under the [MIT License](https://opensource.org/licenses/MIT).

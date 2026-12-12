import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import gameRoutes from "./routes/game.js";
import { getAIProviderStatus } from "./services/ai.js";

dotenv.config();

// shortcut: in-memory per-IP rate limit resets on restart; replace with Redis when scaling horizontally
function createRateLimiter(maxPerMinute = Number(process.env.RATE_LIMIT_MAX || 60)) {
  const hits = new Map();
  return (req, res, next) => {
    if (req.method !== "POST") return next();
    const now = Date.now();
    const ip = req.ip || "unknown";
    const entry = hits.get(ip);
    if (!entry || now > entry.resetAt) {
      hits.set(ip, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    if (entry.count >= maxPerMinute) {
      return res.status(429).json({ error: "Too many requests. Please slow down." });
    }
    entry.count += 1;
    next();
  };
}

export function createApp({ rateLimitMax } = {}) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(cors());
  app.use("/api/game", createRateLimiter(rateLimitMax));
  app.use(express.json({ limit: "256kb" }));

  app.use("/api/game", gameRoutes);

  app.get("/health", (req, res) => {
    res.json({
      status: "ok",
      message: "Dungeon Master backend is running",
      ai: getAIProviderStatus(),
    });
  });

  app.use((err, req, res, next) => {
    if (err?.type === "entity.parse.failed" || (err?.status >= 400 && err?.status < 500)) {
      return res.status(err.status || 400).json({ error: "Invalid request payload" });
    }
    console.error(err?.stack || err);
    res.status(500).json({ error: "Something went wrong!" });
  });

  return app;
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) {
  const PORT = process.env.PORT || 3001;
  const app = createApp();
  app.listen(PORT, () => {
    const aiStatus = getAIProviderStatus();
    console.log(`🎲 Dungeon Master backend running on port ${PORT}`);
    if (aiStatus.mode === "live") {
      console.log(`📡 AI Mode: LIVE — ${aiStatus.providers.map((p) => `${p.name} (${p.model})`).join(", ")}`);
    } else {
      console.log("🎮 AI Mode: MOCK (configure GROQ_API_KEYS, GEMINI_API_KEY, OPENROUTER_API_KEY, or CEREBRAS_API_KEY in backend/.env)");
    }
  });
}

import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import gameRoutes from "./routes/game.js";
import { getAIProviderStatus } from "./services/openai.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: "32kb" }));

// Routes
app.use("/api/game", gameRoutes);

// Health check
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    message: "Dungeon Master backend is running",
    ai: getAIProviderStatus(),
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  if (err?.type === "entity.parse.failed" || (err?.status >= 400 && err?.status < 500)) {
    return res.status(err.status || 400).json({ error: "Invalid request payload" });
  }
  console.error(err?.stack || err);
  res.status(500).json({
    error: "Something went wrong!",
  });
});

app.listen(PORT, () => {
  const aiStatus = getAIProviderStatus();
  console.log(`🎲 Dungeon Master backend running on port ${PORT}`);
  if (aiStatus.mode === "live") {
    const providerList = aiStatus.providers
      .map((p) => `${p.name} (${p.model})`)
      .join(", ");
    console.log(`📡 AI Mode: LIVE — ${providerList}`);
  } else {
    console.log("🎮 AI Mode: MOCK (add GROQ_API_KEYS, GEMINI_API_KEY, OPENROUTER_API_KEY, or CEREBRAS_API_KEY in backend/.env for live AI)");
  }
});

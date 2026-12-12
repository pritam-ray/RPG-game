import express from "express";
import { generateStory } from "../services/ai.js";

const router = express.Router();

const THEMES = [
  { id: "medieval-fantasy", name: "Medieval Fantasy", description: "Embark on a classic fantasy adventure with knights, dragons, magic, and ancient kingdoms.", icon: "⚔️" },
  { id: "sci-fi-space", name: "Sci-Fi Space Opera", description: "Explore the cosmos in a futuristic universe filled with alien civilizations and advanced technology.", icon: "🚀" },
  { id: "horror-gothic", name: "Gothic Horror", description: "Survive a dark gothic world of supernatural creatures, cursed lands, and terrifying encounters.", icon: "🦇" },
  { id: "cyberpunk", name: "Cyberpunk Dystopia", description: "Navigate a neon-lit cyberpunk world of megacorporations, hackers, and cybernetic enhancements.", icon: "🤖" },
  { id: "post-apocalyptic", name: "Post-Apocalyptic", description: "Survive in a wasteland filled with mutants, scavengers, and the remnants of civilization.", icon: "☢️" },
  { id: "steampunk", name: "Steampunk Victorian", description: "Adventure through a Victorian era powered by steam technology, airships, and brilliant inventors.", icon: "⚙️" },
];

const VALID_THEME_IDS = new Set(THEMES.map((t) => t.id));
const ALLOWED_STAT_DELTAS = new Set(["health", "mana", "strength", "intelligence", "charisma", "experience"]);

// shortcut: in-memory Map resets on server restart; move to Redis/DB when persistent cross-deploy saves are needed
const gameSessions = new Map();
const inFlightSessions = new Set();

const SESSION_TIMEOUT = 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 1000;

setInterval(() => {
  const now = Date.now();
  for (const [sessionId, gameState] of gameSessions.entries()) {
    if (now - gameState.lastActivityAt > SESSION_TIMEOUT) {
      gameSessions.delete(sessionId);
    }
  }
}, 60 * 60 * 1000).unref();

function evictOldestIfFull() {
  if (gameSessions.size < MAX_SESSIONS) return;
  let oldestId = null;
  let oldestTime = Infinity;
  for (const [id, state] of gameSessions.entries()) {
    if (state.lastActivityAt < oldestTime) {
      oldestTime = state.lastActivityAt;
      oldestId = id;
    }
  }
  if (oldestId) gameSessions.delete(oldestId);
}

router.post("/start", async (req, res) => {
  try {
    const { theme, characterName } = req.body || {};
    if (!theme || typeof theme !== "string" || !VALID_THEME_IDS.has(theme)) {
      return res.status(400).json({ error: "A valid theme is required" });
    }

    const safeName = typeof characterName === "string" && characterName.trim()
      ? characterName.trim().slice(0, 25)
      : "Adventurer";

    evictOldestIfFull();

    const sessionId = `game_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
    const now = Date.now();
    const gameState = {
      sessionId,
      theme,
      characterName: safeName,
      turnCount: 0,
      characterStats: { health: 100, maxHealth: 100, mana: 50, maxMana: 50, strength: 10, intelligence: 10, charisma: 10, level: 1, experience: 0 },
      achievements: [],
      majorChoices: [],
      relationships: {},
      storyArc: "beginning",
      inventory: [],
      storyHistory: [],
      isGameOver: false,
      gameOverReason: null,
      lastActivityAt: now,
    };

    const story = await generateStory(gameState, null, 0);
    const { newAchievements } = applyStoryEffects(gameState, story);

    gameState.storyHistory.push({
      narration: story.narration,
      choices: gameState.isGameOver ? [] : story.choices,
      playerAction: null,
    });
    gameSessions.set(sessionId, gameState);

    res.json({
      sessionId,
      characterName: gameState.characterName,
      narration: story.narration,
      choices: gameState.isGameOver ? [] : story.choices,
      characterStats: gameState.characterStats,
      inventory: gameState.inventory,
      turnCount: gameState.turnCount,
      achievements: newAchievements,
      storyArc: gameState.storyArc,
      isGameOver: gameState.isGameOver,
      gameOverReason: gameState.gameOverReason,
      provider: story.provider,
      model: story.model,
    });
  } catch (error) {
    console.error("Error starting game:", error);
    res.status(500).json({ error: error.message || "Failed to start game" });
  }
});

router.post("/action", async (req, res) => {
  const { sessionId, action } = req.body || {};
  if (!sessionId || typeof sessionId !== "string") {
    return res.status(400).json({ error: "Session ID is required" });
  }
  if (!action || typeof action !== "string" || !action.trim()) {
    return res.status(400).json({ error: "Action is required" });
  }

  const gameState = gameSessions.get(sessionId);
  if (!gameState) return res.status(404).json({ error: "Game session not found" });
  if (gameState.isGameOver) return res.status(400).json({ error: "Game is already over. Start a new adventure." });
  if (inFlightSessions.has(sessionId)) {
    return res.status(409).json({ error: "Previous turn is still being generated. Please wait." });
  }

  const cleanAction = action.trim().slice(0, 500);
  inFlightSessions.add(sessionId);

  try {
    const nextTurn = gameState.turnCount + 1;
    const story = await generateStory(gameState, cleanAction, nextTurn);

    // Commit turn only after AI generation succeeds
    gameState.turnCount = nextTurn;
    gameState.lastActivityAt = Date.now();
    const { newAchievements } = applyStoryEffects(gameState, story);

    if (gameState.storyHistory.length > 0) {
      gameState.storyHistory[gameState.storyHistory.length - 1].playerAction = cleanAction;
    }
    gameState.storyHistory.push({
      narration: story.narration,
      choices: gameState.isGameOver ? [] : story.choices,
      playerAction: null,
    });

    res.json({
      narration: story.narration,
      choices: gameState.isGameOver ? [] : story.choices,
      characterStats: gameState.characterStats,
      inventory: gameState.inventory,
      statChanges: story.statChanges,
      itemsFound: story.itemsFound,
      itemsUsed: story.itemsUsed,
      turnCount: gameState.turnCount,
      newAchievements,
      storyArc: gameState.storyArc,
      isGameOver: gameState.isGameOver,
      gameOverReason: gameState.gameOverReason,
      provider: story.provider,
      model: story.model,
    });
  } catch (error) {
    console.error("Error processing action:", error);
    res.status(500).json({ error: error.message || "Failed to process action" });
  } finally {
    inFlightSessions.delete(sessionId);
  }
});

router.get("/state/:sessionId", (req, res) => {
  const gameState = gameSessions.get(req.params.sessionId);
  if (!gameState) return res.status(404).json({ error: "Game session not found" });

  gameState.lastActivityAt = Date.now();
  res.json({
    sessionId: gameState.sessionId,
    theme: gameState.theme,
    characterName: gameState.characterName,
    characterStats: gameState.characterStats,
    inventory: gameState.inventory,
    storyHistory: gameState.storyHistory,
    turnCount: gameState.turnCount,
    achievements: gameState.achievements,
    storyArc: gameState.storyArc,
    isGameOver: gameState.isGameOver,
    gameOverReason: gameState.gameOverReason,
  });
});

router.get("/themes", (req, res) => {
  res.json(THEMES);
});

export function applyStoryEffects(gameState, story) {
  if (story.statChanges) applyStatChanges(gameState.characterStats, story.statChanges);
  const levelAchievements = processLevelUps(gameState);

  if (Boolean(story.isGameOver) || gameState.characterStats.health <= 0) {
    gameState.isGameOver = true;
    gameState.gameOverReason =
      story.gameOverReason ||
      (gameState.characterStats.health <= 0 ? "You succumbed to your wounds" : "Your journey has ended");
  }

  if (story.majorChoice) gameState.majorChoices.push(story.majorChoice);
  if (story.relationships && typeof story.relationships === "object") {
    Object.assign(gameState.relationships, story.relationships);
  }
  if (story.storyArc) gameState.storyArc = story.storyArc;

  const newAchievements = [];
  for (const ach of [...(story.achievements || []), ...levelAchievements]) {
    if (typeof ach === "string" && ach.trim() && !gameState.achievements.includes(ach)) {
      gameState.achievements.push(ach);
      newAchievements.push(ach);
    }
  }

  if (Array.isArray(story.itemsFound) && story.itemsFound.length > 0) {
    gameState.inventory.push(...story.itemsFound);
  }
  if (Array.isArray(story.itemsUsed) && story.itemsUsed.length > 0) {
    for (const usedItem of story.itemsUsed) {
      let idx = gameState.inventory.indexOf(usedItem);
      if (idx === -1 && typeof usedItem === "string") {
        const lower = usedItem.toLowerCase();
        idx = gameState.inventory.findIndex((item) => item.toLowerCase() === lower);
      }
      if (idx > -1) gameState.inventory.splice(idx, 1);
    }
  }

  return { newAchievements };
}

export function processLevelUps(gameState) {
  const unlocked = [];
  let leveledUp = false;
  const stats = gameState.characterStats;

  while (stats.experience >= stats.level * 100) {
    stats.experience -= stats.level * 100;
    stats.level += 1;
    leveledUp = true;
    const ach = `Reached Level ${stats.level}`;
    if (!gameState.achievements.includes(ach)) unlocked.push(ach);
  }

  if (leveledUp) {
    const prevMaxHp = stats.maxHealth || 100;
    const prevMaxMp = stats.maxMana || 50;
    stats.maxHealth = 100 + (stats.level - 1) * 20;
    stats.maxMana = 50 + (stats.level - 1) * 15;
    stats.health = Math.min(stats.health + (stats.maxHealth - prevMaxHp), stats.maxHealth);
    stats.mana = Math.min(stats.mana + (stats.maxMana - prevMaxMp), stats.maxMana);
  }

  return unlocked;
}

export function applyStatChanges(currentStats, changes) {
  for (const stat of Object.keys(changes)) {
    if (!ALLOWED_STAT_DELTAS.has(stat)) continue;
    const delta = Number(changes[stat]);
    if (!Number.isFinite(delta)) continue;

    currentStats[stat] = Math.max(0, currentStats[stat] + Math.trunc(delta));
    if (stat === "health") currentStats[stat] = Math.min(currentStats[stat], currentStats.maxHealth);
    if (stat === "mana") currentStats[stat] = Math.min(currentStats[stat], currentStats.maxMana);
    if (stat === "strength" || stat === "intelligence" || stat === "charisma") {
      currentStats[stat] = Math.min(currentStats[stat], 50);
    }
  }
}

export default router;

import express from "express";
import { generateStory } from "../services/openai.js";

const router = express.Router();

const THEMES = [
  {
    id: "medieval-fantasy",
    name: "Medieval Fantasy",
    description: "Embark on a classic fantasy adventure with knights, dragons, magic, and ancient kingdoms.",
    icon: "⚔️",
  },
  {
    id: "sci-fi-space",
    name: "Sci-Fi Space Opera",
    description: "Explore the cosmos in a futuristic universe filled with alien civilizations and advanced technology.",
    icon: "🚀",
  },
  {
    id: "horror-gothic",
    name: "Gothic Horror",
    description: "Survive a dark gothic world of supernatural creatures, cursed lands, and terrifying encounters.",
    icon: "🦇",
  },
  {
    id: "cyberpunk",
    name: "Cyberpunk Dystopia",
    description: "Navigate a neon-lit cyberpunk world of megacorporations, hackers, and cybernetic enhancements.",
    icon: "🤖",
  },
  {
    id: "post-apocalyptic",
    name: "Post-Apocalyptic",
    description: "Survive in a wasteland filled with mutants, scavengers, and the remnants of civilization.",
    icon: "☢️",
  },
  {
    id: "steampunk",
    name: "Steampunk Victorian",
    description: "Adventure through a Victorian era powered by steam technology, airships, and brilliant inventors.",
    icon: "⚙️",
  },
];

const VALID_THEME_IDS = new Set(THEMES.map((t) => t.id));
const ALLOWED_STAT_DELTAS = new Set([
  "health",
  "mana",
  "strength",
  "intelligence",
  "charisma",
  "experience",
]);

// In-memory game sessions (for horizontal scale/persistence across restarts, use Redis or a DB)
const gameSessions = new Map();
const inFlightSessions = new Set();

const SESSION_TIMEOUT = 24 * 60 * 60 * 1000; // 24 hours of inactivity
const MAX_SESSIONS = 1000;
const MAX_ACTION_LENGTH = 500;
const MAX_NAME_LENGTH = 25;

setInterval(() => {
  const now = Date.now();
  for (const [sessionId, gameState] of gameSessions.entries()) {
    const lastActive = gameState.lastActivityAt || gameState.createdAt;
    if (now - lastActive > SESSION_TIMEOUT) {
      gameSessions.delete(sessionId);
      console.log(`Cleaned up expired session: ${sessionId}`);
    }
  }
}, 60 * 60 * 1000).unref();

function evictOldestSessionIfNeeded() {
  if (gameSessions.size < MAX_SESSIONS) return;
  let oldestId = null;
  let oldestTime = Infinity;
  for (const [id, state] of gameSessions.entries()) {
    const ts = state.lastActivityAt || state.createdAt;
    if (ts < oldestTime) {
      oldestTime = ts;
      oldestId = id;
    }
  }
  if (oldestId) {
    gameSessions.delete(oldestId);
  }
}

/**
 * Start a new game
 * POST /api/game/start
 */
router.post("/start", async (req, res) => {
  try {
    const { theme, characterName } = req.body || {};

    if (!theme || typeof theme !== "string" || !VALID_THEME_IDS.has(theme)) {
      return res.status(400).json({ error: "A valid theme is required" });
    }

    const safeName =
      typeof characterName === "string" && characterName.trim()
        ? characterName.trim().slice(0, MAX_NAME_LENGTH)
        : "Adventurer";

    evictOldestSessionIfNeeded();

    const sessionId = generateSessionId();
    const now = Date.now();
    const gameState = {
      sessionId,
      lastResponseId: null,
      theme,
      characterName: safeName,
      turnCount: 0,
      characterStats: {
        health: 100,
        maxHealth: 100,
        mana: 50,
        maxMana: 50,
        strength: 10,
        intelligence: 10,
        charisma: 10,
        level: 1,
        experience: 0,
      },
      achievements: [],
      majorChoices: [],
      relationships: {},
      storyArc: "beginning",
      inventory: [],
      storyHistory: [],
      isGameOver: false,
      gameOverReason: null,
      createdAt: now,
      lastActivityAt: now,
    };

    const storyResponse = await generateStory(gameState, null, 0);
    const { newAchievements } = applyStoryEffects(gameState, storyResponse);

    gameState.lastResponseId = storyResponse.responseId;
    gameState.storyHistory.push({
      narration: storyResponse.narration,
      choices: gameState.isGameOver ? [] : storyResponse.choices,
      playerAction: null,
      timestamp: new Date(),
    });

    gameSessions.set(sessionId, gameState);

    res.json({
      sessionId,
      characterName: gameState.characterName,
      responseId: gameState.lastResponseId,
      narration: storyResponse.narration,
      choices: gameState.isGameOver ? [] : storyResponse.choices,
      characterStats: gameState.characterStats,
      inventory: gameState.inventory,
      turnCount: gameState.turnCount,
      achievements: newAchievements,
      storyArc: gameState.storyArc,
      isGameEnding: gameState.turnCount >= 450,
      isGameOver: gameState.isGameOver,
      gameOverReason: gameState.gameOverReason,
      provider: storyResponse.provider || "mock",
      model: storyResponse.model || "mock",
    });
  } catch (error) {
    console.error("Error starting game:", error);
    res.status(500).json({ error: error.message || "Failed to start game" });
  }
});

/**
 * Make a choice and continue the story
 * POST /api/game/action
 */
router.post("/action", async (req, res) => {
  const { sessionId, action } = req.body || {};

  if (!sessionId || typeof sessionId !== "string") {
    return res.status(400).json({ error: "Session ID is required" });
  }
  if (!action || typeof action !== "string" || !action.trim()) {
    return res.status(400).json({ error: "Action is required" });
  }

  const gameState = gameSessions.get(sessionId);
  if (!gameState) {
    return res.status(404).json({ error: "Game session not found" });
  }
  if (gameState.isGameOver) {
    return res.status(400).json({ error: "Game is already over. Start a new adventure." });
  }
  if (inFlightSessions.has(sessionId)) {
    return res.status(409).json({ error: "Previous turn is still being generated. Please wait." });
  }

  const cleanAction = action.trim().slice(0, MAX_ACTION_LENGTH);
  inFlightSessions.add(sessionId);

  try {
    const nextTurn = gameState.turnCount + 1;
    const storyResponse = await generateStory(gameState, cleanAction, nextTurn);

    // Commit turn state only after AI generation succeeds
    gameState.turnCount = nextTurn;
    gameState.lastActivityAt = Date.now();
    gameState.lastResponseId = storyResponse.responseId;

    const { newAchievements } = applyStoryEffects(gameState, storyResponse);

    if (gameState.storyHistory.length > 0) {
      gameState.storyHistory[gameState.storyHistory.length - 1].playerAction = cleanAction;
    }

    gameState.storyHistory.push({
      narration: storyResponse.narration,
      choices: gameState.isGameOver ? [] : storyResponse.choices,
      playerAction: null,
      timestamp: new Date(),
    });

    res.json({
      responseId: gameState.lastResponseId,
      narration: storyResponse.narration,
      choices: gameState.isGameOver ? [] : storyResponse.choices,
      characterStats: gameState.characterStats,
      inventory: gameState.inventory,
      statChanges: storyResponse.statChanges,
      itemsFound: storyResponse.itemsFound,
      itemsUsed: storyResponse.itemsUsed,
      turnCount: gameState.turnCount,
      achievements: newAchievements,
      newAchievements,
      storyArc: gameState.storyArc,
      isGameEnding: gameState.turnCount >= 450,
      majorChoice: storyResponse.majorChoice,
      isGameOver: gameState.isGameOver,
      gameOverReason: gameState.gameOverReason,
      provider: storyResponse.provider || "mock",
      model: storyResponse.model || "mock",
    });
  } catch (error) {
    console.error("Error processing action:", error);
    res.status(500).json({ error: error.message || "Failed to process action" });
  } finally {
    inFlightSessions.delete(sessionId);
  }
});

/**
 * Get current game state
 * GET /api/game/state/:sessionId
 */
router.get("/state/:sessionId", (req, res) => {
  const { sessionId } = req.params;
  const gameState = gameSessions.get(sessionId);

  if (!gameState) {
    return res.status(404).json({ error: "Game session not found" });
  }

  gameState.lastActivityAt = Date.now();

  res.json({
    theme: gameState.theme,
    characterName: gameState.characterName,
    characterStats: gameState.characterStats,
    inventory: gameState.inventory,
    storyHistory: gameState.storyHistory,
    turnCount: gameState.turnCount,
    achievements: gameState.achievements,
    majorChoices: gameState.majorChoices,
    relationships: gameState.relationships,
    storyArc: gameState.storyArc,
    isGameEnding: gameState.turnCount >= 450,
    isGameOver: gameState.isGameOver || false,
    gameOverReason: gameState.gameOverReason || null,
  });
});

/**
 * Get available themes
 * GET /api/game/themes
 */
router.get("/themes", (req, res) => {
  res.json(THEMES);
});

function generateSessionId() {
  return `game_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}

function applyStoryEffects(gameState, storyResponse) {
  if (storyResponse.statChanges) {
    applyStatChanges(gameState.characterStats, storyResponse.statChanges);
  }

  const levelUpAchievements = processLevelUps(gameState);

  const isGameOver = Boolean(storyResponse.isGameOver) || gameState.characterStats.health <= 0;
  if (isGameOver) {
    gameState.isGameOver = true;
    gameState.gameOverReason =
      storyResponse.gameOverReason ||
      (gameState.characterStats.health <= 0
        ? "You succumbed to your wounds"
        : "Your journey has ended");
  }

  if (storyResponse.majorChoice) {
    gameState.majorChoices.push(storyResponse.majorChoice);
  }
  if (storyResponse.relationships && typeof storyResponse.relationships === "object") {
    Object.assign(gameState.relationships, storyResponse.relationships);
  }
  if (storyResponse.storyArc) {
    gameState.storyArc = storyResponse.storyArc;
  }

  const candidates = [
    ...(Array.isArray(storyResponse.achievements) ? storyResponse.achievements : []),
    ...levelUpAchievements,
  ];
  const newAchievements = [];
  for (const achievement of candidates) {
    if (
      typeof achievement === "string" &&
      achievement.trim() &&
      !gameState.achievements.includes(achievement)
    ) {
      gameState.achievements.push(achievement);
      newAchievements.push(achievement);
    }
  }

  if (Array.isArray(storyResponse.itemsFound) && storyResponse.itemsFound.length > 0) {
    gameState.inventory.push(...storyResponse.itemsFound);
  }

  if (Array.isArray(storyResponse.itemsUsed) && storyResponse.itemsUsed.length > 0) {
    for (const usedItem of storyResponse.itemsUsed) {
      let index = gameState.inventory.indexOf(usedItem);
      if (index === -1 && typeof usedItem === "string") {
        const lower = usedItem.toLowerCase();
        index = gameState.inventory.findIndex((item) => item.toLowerCase() === lower);
      }
      if (index > -1) {
        gameState.inventory.splice(index, 1);
      }
    }
  }

  return { newAchievements };
}

function processLevelUps(gameState) {
  const unlocked = [];
  let leveledUp = false;

  while (gameState.characterStats.experience >= gameState.characterStats.level * 100) {
    const xpNeeded = gameState.characterStats.level * 100;
    gameState.characterStats.level += 1;
    gameState.characterStats.experience -= xpNeeded;
    leveledUp = true;

    const levelUpAchievement = `Reached Level ${gameState.characterStats.level}`;
    if (!gameState.achievements.includes(levelUpAchievement)) {
      unlocked.push(levelUpAchievement);
    }
  }

  if (leveledUp) {
    const prevMaxHealth = gameState.characterStats.maxHealth || 100;
    const prevMaxMana = gameState.characterStats.maxMana || 50;

    gameState.characterStats.maxHealth = 100 + (gameState.characterStats.level - 1) * 20;
    gameState.characterStats.maxMana = 50 + (gameState.characterStats.level - 1) * 15;

    gameState.characterStats.health = Math.min(
      gameState.characterStats.health + (gameState.characterStats.maxHealth - prevMaxHealth),
      gameState.characterStats.maxHealth
    );
    gameState.characterStats.mana = Math.min(
      gameState.characterStats.mana + (gameState.characterStats.maxMana - prevMaxMana),
      gameState.characterStats.maxMana
    );
  }

  return unlocked;
}

function applyStatChanges(currentStats, changes) {
  if (!currentStats.maxHealth) {
    currentStats.maxHealth = 100 + ((currentStats.level || 1) - 1) * 20;
  }
  if (!currentStats.maxMana) {
    currentStats.maxMana = 50 + ((currentStats.level || 1) - 1) * 15;
  }

  for (const stat of Object.keys(changes)) {
    if (!ALLOWED_STAT_DELTAS.has(stat)) continue;
    const delta = Number(changes[stat]);
    if (!Number.isFinite(delta)) continue;

    currentStats[stat] = Math.max(0, currentStats[stat] + Math.trunc(delta));

    if (stat === "health") currentStats[stat] = Math.min(currentStats[stat], currentStats.maxHealth);
    if (stat === "mana") currentStats[stat] = Math.min(currentStats[stat], currentStats.maxMana);
    if (stat === "strength") currentStats[stat] = Math.min(currentStats[stat], 50);
    if (stat === "intelligence") currentStats[stat] = Math.min(currentStats[stat], 50);
    if (stat === "charisma") currentStats[stat] = Math.min(currentStats[stat], 50);
  }
}

export default router;

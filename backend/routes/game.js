import express from "express";
import { computeStoryPhase, generateStory } from "../services/ai.js";

const router = express.Router();

const THEMES = [
  { id: "medieval-fantasy", name: "Medieval Fantasy", description: "Embark on a classic fantasy adventure with knights, dragons, magic, and ancient kingdoms." },
  { id: "sci-fi-space", name: "Sci-Fi Space Opera", description: "Explore the cosmos in a futuristic universe filled with alien civilizations and advanced technology." },
  { id: "horror-gothic", name: "Gothic Horror", description: "Survive a dark gothic world of supernatural creatures, cursed lands, and terrifying encounters." },
  { id: "cyberpunk", name: "Cyberpunk Dystopia", description: "Navigate a neon-lit cyberpunk world of megacorporations, hackers, and cybernetic enhancements." },
  { id: "post-apocalyptic", name: "Post-Apocalyptic", description: "Survive in a wasteland filled with mutants, scavengers, and the remnants of civilization." },
  { id: "steampunk", name: "Steampunk Victorian", description: "Adventure through a Victorian era powered by steam technology, airships, and brilliant inventors." },
];

const CHARACTER_CLASSES = {
  adventurer: { label: "Adventurer", health: 100, maxHealth: 100, mana: 50, maxMana: 50, strength: 10, intelligence: 10, charisma: 10 },
  vanguard: { label: "Vanguard", health: 120, maxHealth: 120, mana: 30, maxMana: 30, strength: 14, intelligence: 8, charisma: 8 },
  arcanist: { label: "Arcanist", health: 85, maxHealth: 85, mana: 80, maxMana: 80, strength: 7, intelligence: 14, charisma: 9 },
  envoy: { label: "Envoy", health: 95, maxHealth: 95, mana: 50, maxMana: 50, strength: 9, intelligence: 11, charisma: 14 },
};

const VALID_THEME_IDS = new Set(THEMES.map((t) => t.id));
const VALID_MAX_TURNS = new Set([25, 75, 450]);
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

export function rollSkillCheck(stats, actionText = "") {
  const lower = String(actionText).toLowerCase();
  let stat = "intelligence";
  if (/(attack|strike|smash|break|lift|climb|fight|charge|push|hold|parry|slash|kick)/.test(lower)) {
    stat = "strength";
  } else if (/(persuade|negotiate|charm|bribe|bluff|speak|warn|convince|trade|ask|befriend)/.test(lower)) {
    stat = "charisma";
  } else {
    const candidates = ["strength", "intelligence", "charisma"];
    stat = candidates.reduce((best, key) => ((stats[key] || 10) > (stats[best] || 10) ? key : best), "intelligence");
  }

  const roll = Math.floor(Math.random() * 20) + 1;
  const modifier = Math.max(0, Math.floor(((stats[stat] || 10) - 10) / 2));
  const total = roll + modifier;
  let label = "Steady";
  if (roll === 20 || total >= 18) label = "Triumph";
  else if (total >= 12) label = "Success";
  else if (total <= 6 || roll === 1) label = "Complication";

  return { roll, modifier, stat, total, label };
}

function serializeSessionState(gameState) {
  return {
    sessionId: gameState.sessionId,
    theme: gameState.theme,
    characterName: gameState.characterName,
    characterClass: gameState.characterClass,
    maxTurns: gameState.maxTurns,
    characterStats: gameState.characterStats,
    inventory: gameState.inventory,
    storyHistory: gameState.storyHistory,
    turnCount: gameState.turnCount,
    achievements: gameState.achievements,
    majorChoices: gameState.majorChoices,
    relationships: gameState.relationships,
    storyArc: gameState.storyArc,
    isGameOver: gameState.isGameOver,
    gameOverReason: gameState.gameOverReason,
  };
}

router.post("/start", async (req, res) => {
  try {
    const { theme, characterName, characterClass, maxTurns } = req.body || {};
    if (!theme || typeof theme !== "string" || !VALID_THEME_IDS.has(theme)) {
      return res.status(400).json({ error: "A valid theme is required" });
    }

    const classKey = typeof characterClass === "string" && CHARACTER_CLASSES[characterClass] ? characterClass : "adventurer";
    const preset = CHARACTER_CLASSES[classKey];
    const parsedMaxTurns = Number(maxTurns);
    const safeMaxTurns = VALID_MAX_TURNS.has(parsedMaxTurns) ? parsedMaxTurns : 75;
    const safeName = typeof characterName === "string" && characterName.trim()
      ? characterName.trim().slice(0, 25)
      : "Adventurer";

    evictOldestIfFull();

    const sessionId = `game_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
    const gameState = {
      sessionId,
      theme,
      characterName: safeName,
      characterClass: preset.label,
      maxTurns: safeMaxTurns,
      turnCount: 0,
      characterStats: {
        health: preset.health,
        maxHealth: preset.maxHealth,
        mana: preset.mana,
        maxMana: preset.maxMana,
        strength: preset.strength,
        intelligence: preset.intelligence,
        charisma: preset.charisma,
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
      lastActivityAt: Date.now(),
    };

    const story = await generateStory(gameState, null, 0);
    const { newAchievements } = applyStoryEffects(gameState, story);

    gameState.storyHistory.push({
      narration: story.narration,
      scenePrompt: story.scenePrompt || null,
      imageUrl: story.imageUrl || null,
      choices: gameState.isGameOver ? [] : story.choices,
      playerAction: null,
    });
    gameSessions.set(sessionId, gameState);

    res.json({
      ...serializeSessionState(gameState),
      narration: story.narration,
      scenePrompt: story.scenePrompt,
      imageUrl: story.imageUrl,
      choices: gameState.isGameOver ? [] : story.choices,
      achievements: newAchievements,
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
    const diceRoll = rollSkillCheck(gameState.characterStats, cleanAction);
    const story = await generateStory(gameState, cleanAction, nextTurn, diceRoll);

    gameState.turnCount = nextTurn;
    gameState.lastActivityAt = Date.now();
    const { newAchievements } = applyStoryEffects(gameState, story);

    if (gameState.storyHistory.length > 0) {
      gameState.storyHistory[gameState.storyHistory.length - 1].playerAction = cleanAction;
    }
    gameState.storyHistory.push({
      narration: story.narration,
      scenePrompt: story.scenePrompt || null,
      imageUrl: story.imageUrl || null,
      choices: gameState.isGameOver ? [] : story.choices,
      playerAction: null,
    });

    res.json({
      narration: story.narration,
      scenePrompt: story.scenePrompt,
      imageUrl: story.imageUrl,
      choices: gameState.isGameOver ? [] : story.choices,
      characterStats: gameState.characterStats,
      inventory: gameState.inventory,
      relationships: gameState.relationships,
      majorChoices: gameState.majorChoices,
      statChanges: story.statChanges,
      itemsFound: story.itemsFound,
      itemsUsed: story.itemsUsed,
      turnCount: gameState.turnCount,
      maxTurns: gameState.maxTurns,
      newAchievements,
      storyArc: gameState.storyArc,
      diceRoll,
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

router.post("/restore", (req, res) => {
  const snapshot = req.body || {};
  if (!snapshot.theme || !VALID_THEME_IDS.has(snapshot.theme)) {
    return res.status(400).json({ error: "Invalid save file: unknown theme" });
  }
  if (!Array.isArray(snapshot.storyHistory) || snapshot.storyHistory.length === 0) {
    return res.status(400).json({ error: "Invalid save file: missing story history" });
  }

  evictOldestIfFull();

  const sessionId =
    typeof snapshot.sessionId === "string" && /^game_[a-zA-Z0-9_]+$/.test(snapshot.sessionId)
      ? snapshot.sessionId
      : `game_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

  const stats = snapshot.characterStats || {};
  const level = Math.max(1, Math.min(99, Math.trunc(Number(stats.level) || 1)));
  const maxHealth = Math.max(20, Math.min(500, Math.trunc(Number(stats.maxHealth) || 100 + (level - 1) * 20)));
  const maxMana = Math.max(0, Math.min(500, Math.trunc(Number(stats.maxMana) || 50 + (level - 1) * 15)));
  const turnCount = Math.max(0, Math.min(1000, Math.trunc(Number(snapshot.turnCount) || 0)));
  const parsedMax = Number(snapshot.maxTurns);
  const maxTurns = VALID_MAX_TURNS.has(parsedMax) ? parsedMax : 75;

  const history = snapshot.storyHistory.slice(-100).map((entry) => ({
    narration: typeof entry?.narration === "string" ? entry.narration.slice(0, 6000) : "",
    scenePrompt: typeof entry?.scenePrompt === "string" ? entry.scenePrompt.slice(0, 200) : null,
    imageUrl: typeof entry?.imageUrl === "string" && entry.imageUrl.startsWith("https://image.pollinations.ai/")
      ? entry.imageUrl.slice(0, 800)
      : null,
    choices: Array.isArray(entry?.choices) ? entry.choices.map((c) => String(c).slice(0, 300)).slice(0, 5) : [],
    playerAction: typeof entry?.playerAction === "string" ? entry.playerAction.slice(0, 500) : null,
  })).filter((e) => e.narration);

  if (history.length === 0) {
    return res.status(400).json({ error: "Invalid save file: no valid scenes found" });
  }

  const relationships = {};
  if (snapshot.relationships && typeof snapshot.relationships === "object" && !Array.isArray(snapshot.relationships)) {
    for (const [k, v] of Object.entries(snapshot.relationships).slice(0, 30)) {
      if (k && v) relationships[String(k).slice(0, 60)] = String(v).slice(0, 30);
    }
  }

  const gameState = {
    sessionId,
    theme: snapshot.theme,
    characterName: typeof snapshot.characterName === "string" && snapshot.characterName.trim()
      ? snapshot.characterName.trim().slice(0, 25)
      : "Adventurer",
    characterClass: typeof snapshot.characterClass === "string" && snapshot.characterClass.trim()
      ? snapshot.characterClass.trim().slice(0, 25)
      : "Adventurer",
    maxTurns,
    turnCount,
    characterStats: {
      health: Math.max(0, Math.min(maxHealth, Math.trunc(Number(stats.health) ?? maxHealth))),
      maxHealth,
      mana: Math.max(0, Math.min(maxMana, Math.trunc(Number(stats.mana) ?? maxMana))),
      maxMana,
      strength: Math.max(1, Math.min(50, Math.trunc(Number(stats.strength) || 10))),
      intelligence: Math.max(1, Math.min(50, Math.trunc(Number(stats.intelligence) || 10))),
      charisma: Math.max(1, Math.min(50, Math.trunc(Number(stats.charisma) || 10))),
      level,
      experience: Math.max(0, Math.trunc(Number(stats.experience) || 0)),
    },
    achievements: Array.isArray(snapshot.achievements) ? snapshot.achievements.map(String).slice(0, 100) : [],
    majorChoices: Array.isArray(snapshot.majorChoices) ? snapshot.majorChoices.map(String).slice(0, 50) : [],
    relationships,
    storyArc: typeof snapshot.storyArc === "string" ? snapshot.storyArc : computeStoryPhase(turnCount, maxTurns),
    inventory: Array.isArray(snapshot.inventory) ? snapshot.inventory.map(String).slice(0, 100) : [],
    storyHistory: history,
    isGameOver: Boolean(snapshot.isGameOver),
    gameOverReason: typeof snapshot.gameOverReason === "string" ? snapshot.gameOverReason.slice(0, 300) : null,
    lastActivityAt: Date.now(),
  };

  gameSessions.set(sessionId, gameState);
  res.json(serializeSessionState(gameState));
});

router.get("/state/:sessionId", (req, res) => {
  const gameState = gameSessions.get(req.params.sessionId);
  if (!gameState) return res.status(404).json({ error: "Game session not found" });

  gameState.lastActivityAt = Date.now();
  res.json(serializeSessionState(gameState));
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

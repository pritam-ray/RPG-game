import test from "node:test";
import assert from "node:assert/strict";
import { extractJsonObject, normalizeStoryResponse } from "../services/ai.js";
import { applyStatChanges, applyStoryEffects, processLevelUps, rollSkillCheck } from "../routes/game.js";
import { createApp } from "../server.js";

test("extractJsonObject handles markdown fences and surrounding prose", () => {
  const fenced = '```json\n{"narration":"Hi","choices":["A"]}\n```';
  assert.deepEqual(extractJsonObject(fenced), { narration: "Hi", choices: ["A"] });

  const wrapped = 'Sure! Here is JSON:\n{"narration":"Cave","choices":["Go"]}\nEnjoy!';
  assert.deepEqual(extractJsonObject(wrapped), { narration: "Cave", choices: ["Go"] });

  assert.throws(() => extractJsonObject("not json at all"));
});

test("normalizeStoryResponse sanitizes fields, choices, and game-over state", () => {
  const normalized = normalizeStoryResponse(
    {
      narration: "  You enter the hall.  ",
      choices: "Open chest",
      statChanges: { health: "-15", experience: 25, level: 99, mana: "bad" },
      itemsFound: "Torch",
      relationships: { "Guard Captain": "allied" },
      storyArc: "UNKNOWN_ARC",
      isGameOver: false,
    },
    10,
    75
  );

  assert.equal(normalized.narration, "You enter the hall.");
  assert.deepEqual(normalized.choices, ["Open chest"]);
  assert.deepEqual(normalized.statChanges, { health: -15, experience: 25 });
  assert.deepEqual(normalized.itemsFound, ["Torch"]);
  assert.deepEqual(normalized.relationships, { "Guard Captain": "allied" });
  assert.equal(normalized.storyArc, "beginning");

  const ended = normalizeStoryResponse(
    { narration: "You fell.", choices: ["Should be cleared"], isGameOver: true },
    10,
    75
  );
  assert.deepEqual(ended.choices, []);
  assert.equal(ended.gameOverReason, "Your journey has ended");
});

test("applyStatChanges, processLevelUps, and rollSkillCheck behave deterministically", () => {
  const gameState = {
    characterStats: {
      health: 40,
      maxHealth: 100,
      mana: 10,
      maxMana: 50,
      strength: 49,
      intelligence: 14,
      charisma: 10,
      level: 1,
      experience: 90,
    },
    achievements: [],
    majorChoices: [],
    relationships: {},
    inventory: ["Healing Herb"],
  };

  applyStatChanges(gameState.characterStats, {
    health: -5,
    strength: 5,
    experience: 220,
    level: 50,
    maxHealth: -90,
  });

  assert.equal(gameState.characterStats.strength, 50);
  assert.equal(gameState.characterStats.level, 1);

  const unlocked = processLevelUps(gameState);
  assert.equal(gameState.characterStats.level, 3);
  assert.equal(gameState.characterStats.experience, 10);
  assert.equal(gameState.characterStats.maxHealth, 140);
  assert.equal(gameState.characterStats.maxMana, 80);
  assert.equal(gameState.characterStats.health, 75);
  assert.deepEqual(unlocked, ["Reached Level 2", "Reached Level 3"]);

  const { newAchievements } = applyStoryEffects(gameState, {
    achievements: ["First Step", "First Step"],
    itemsUsed: ["healing herb"],
  });
  assert.deepEqual(newAchievements, ["First Step"]);
  assert.deepEqual(gameState.inventory, []);

  const check = rollSkillCheck(gameState.characterStats, "Attack the bandit");
  assert.equal(check.stat, "strength");
  assert.ok(check.roll >= 1 && check.roll <= 20);
  assert.equal(check.total, check.roll + check.modifier);
});

test("HTTP game flow supports classes, pacing, d20 checks, restore, and rate limit", async () => {
  process.env.MOCK_MODE = "true";
  const server = createApp({ rateLimitMax: 6 }).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.ai.mode, "mock");

    const themes = await (await fetch(`${base}/api/game/themes`)).json();
    assert.equal(themes.length, 6);
    assert.equal(themes[0].icon, undefined);

    // POST #1: bad theme
    const badTheme = await fetch(`${base}/api/game/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: "invalid" }),
    });
    assert.equal(badTheme.status, 400);

    // POST #2: malformed JSON
    const badJson = await fetch(`${base}/api/game/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad",
    });
    assert.equal(badJson.status, 400);

    // POST #3: start with Vanguard class and 25-turn campaign
    const startRes = await fetch(`${base}/api/game/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        theme: "cyberpunk",
        characterName: "Nova",
        characterClass: "vanguard",
        maxTurns: 25,
      }),
    });
    const startData = await startRes.json();
    assert.equal(startRes.status, 200);
    assert.equal(startData.characterName, "Nova");
    assert.equal(startData.characterClass, "Vanguard");
    assert.equal(startData.maxTurns, 25);
    assert.equal(startData.characterStats.strength, 14);
    assert.equal(startData.characterStats.maxHealth, 120);
    assert.ok(startData.imageUrl.startsWith("https://image.pollinations.ai/prompt/"));

    // POST #4: valid action with d20 check
    const actionRes = await fetch(`${base}/api/game/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: startData.sessionId, action: startData.choices[0] }),
    });
    const actionData = await actionRes.json();
    assert.equal(actionRes.status, 200);
    assert.equal(actionData.turnCount, 1);
    assert.ok(actionData.imageUrl.startsWith("https://image.pollinations.ai/prompt/"));
    assert.ok(actionData.diceRoll && actionData.diceRoll.roll >= 1 && actionData.diceRoll.roll <= 20);

    // POST #5: restore snapshot cleanly
    const stateBeforeRestore = await (await fetch(`${base}/api/game/state/${startData.sessionId}`)).json();
    const restoreRes = await fetch(`${base}/api/game/restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...stateBeforeRestore, sessionId: "game_restored_test_1" }),
    });
    assert.equal(restoreRes.status, 200);
    const restored = await restoreRes.json();
    assert.equal(restored.sessionId, "game_restored_test_1");
    assert.equal(restored.turnCount, 1);

    // POST #6: still within limit (6th POST), POST #7 -> 429
    const post6 = await fetch(`${base}/api/game/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "game_restored_test_1", action: "Look around" }),
    });
    assert.equal(post6.status, 200);

    const limitedRes = await fetch(`${base}/api/game/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "game_restored_test_1", action: "Wait" }),
    });
    assert.equal(limitedRes.status, 429);

    const missingState = await fetch(`${base}/api/game/state/missing`);
    assert.equal(missingState.status, 404);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

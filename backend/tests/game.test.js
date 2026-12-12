import test from "node:test";
import assert from "node:assert/strict";
import { extractJsonObject, normalizeStoryResponse } from "../services/ai.js";
import { applyStatChanges, applyStoryEffects, processLevelUps } from "../routes/game.js";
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
      storyArc: "UNKNOWN_ARC",
      isGameOver: false,
    },
    10
  );

  assert.equal(normalized.narration, "You enter the hall.");
  assert.deepEqual(normalized.choices, ["Open chest"]);
  assert.deepEqual(normalized.statChanges, { health: -15, experience: 25 });
  assert.deepEqual(normalized.itemsFound, ["Torch"]);
  assert.equal(normalized.storyArc, "beginning");

  const ended = normalizeStoryResponse(
    { narration: "You fell.", choices: ["Should be cleared"], isGameOver: true },
    10
  );
  assert.deepEqual(ended.choices, []);
  assert.equal(ended.gameOverReason, "Your journey has ended");
});

test("applyStatChanges and processLevelUps enforce caps and level-up achievements", () => {
  const gameState = {
    characterStats: {
      health: 40,
      maxHealth: 100,
      mana: 10,
      maxMana: 50,
      strength: 49,
      intelligence: 10,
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
    experience: 220, // total 310 -> levels 1->2 (cost 100), 2->3 (cost 200), remaining 10
    level: 50, // ignored
    maxHealth: -90, // ignored
  });

  assert.equal(gameState.characterStats.strength, 50);
  assert.equal(gameState.characterStats.level, 1);
  assert.equal(gameState.characterStats.maxHealth, 100);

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
});

test("HTTP game flow works end-to-end in Mock Mode with validation and rate limit", async () => {
  process.env.MOCK_MODE = "true";
  const server = createApp({ rateLimitMax: 4 }).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.ai.mode, "mock");

    const themes = await (await fetch(`${base}/api/game/themes`)).json();
    assert.equal(themes.length, 6);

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

    // POST #3: valid start
    const startRes = await fetch(`${base}/api/game/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: "cyberpunk", characterName: "Nova" }),
    });
    const startData = await startRes.json();
    assert.equal(startRes.status, 200);
    assert.equal(startData.characterName, "Nova");
    assert.ok(startData.choices.length > 0);

    // POST #4: valid action
    const actionRes = await fetch(`${base}/api/game/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: startData.sessionId, action: startData.choices[0] }),
    });
    const actionData = await actionRes.json();
    assert.equal(actionRes.status, 200);
    assert.equal(actionData.turnCount, 1);

    // POST #5: rate limit exceeded
    const limitedRes = await fetch(`${base}/api/game/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: startData.sessionId, action: "Wait" }),
    });
    assert.equal(limitedRes.status, 429);

    const stateRes = await fetch(`${base}/api/game/state/${startData.sessionId}`);
    assert.equal(stateRes.status, 200);
    const stateData = await stateRes.json();
    assert.equal(stateData.storyHistory.length, 2);

    const missingState = await fetch(`${base}/api/game/state/missing`);
    assert.equal(missingState.status, 404);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

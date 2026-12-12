import dotenv from "dotenv";

dotenv.config();

const MAX_HISTORY_TURNS = 6;
const MAX_HISTORY_CHARS = 8000;
const REQUEST_TIMEOUT_MS = 30000;
const VALID_STORY_ARCS = new Set(["beginning", "rising", "climax", "resolution", "ending"]);
const EDITABLE_STATS = ["health", "mana", "strength", "intelligence", "charisma", "experience"];

const PROVIDERS = [
  {
    id: "groq",
    name: "Groq",
    baseURL: "https://api.groq.com/openai/v1",
    defaultModel: "openai/gpt-oss-120b",
    fallbackModels: ["qwen/qwen3.8-27b", "openai/gpt-oss-20b"],
    supportsJsonMode: true,
    envKeys: ["GROQ_API_KEYS", "GROQ_API_KEY"],
    envModel: "GROQ_MODEL",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    fallbackModels: ["gemini-2.5-flash-lite"],
    supportsJsonMode: true,
    envKeys: ["GEMINI_API_KEYS", "GEMINI_API_KEY", "GOOGLE_API_KEY"],
    envModel: "GEMINI_MODEL",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    baseURL: "https://openrouter.ai/api/v1",
    defaultModel: "openrouter/free",
    fallbackModels: [],
    supportsJsonMode: false,
    envKeys: ["OPENROUTER_API_KEYS", "OPENROUTER_API_KEY"],
    envModel: "OPENROUTER_MODEL",
    headers: {
      "HTTP-Referer": "https://github.com/pritam-ray/RPG-game",
      "X-Title": "AI Dungeon Master RPG",
    },
  },
  {
    id: "cerebras",
    name: "Cerebras",
    baseURL: "https://api.cerebras.ai/v1",
    defaultModel: "gpt-oss-120b",
    fallbackModels: ["qwen-3.8-27b"],
    supportsJsonMode: true,
    envKeys: ["CEREBRAS_API_KEYS", "CEREBRAS_API_KEY"],
    envModel: "CEREBRAS_MODEL",
  },
];

const THEME_DESCRIPTIONS = {
  "medieval-fantasy": "a classic medieval fantasy world with knights, dragons, magic, and ancient kingdoms",
  "sci-fi-space": "a futuristic sci-fi universe with space travel, alien civilizations, and cosmic mysteries",
  "horror-gothic": "a dark gothic horror setting with supernatural creatures, cursed lands, and terrifying encounters",
  "cyberpunk": "a cyberpunk dystopia with megacorporations, hackers, cybernetic enhancements, and neon streets",
  "post-apocalyptic": "a post-apocalyptic wasteland with mutants, scarce resources, and desperate survivors",
  "steampunk": "a steampunk Victorian era with steam machines, airships, and rival inventors",
};

const THEME_VISUAL_STYLES = {
  "medieval-fantasy": "painterly medieval fantasy concept art, dramatic torchlight",
  "sci-fi-space": "cinematic sci-fi space opera illustration, cool starlight",
  "horror-gothic": "moody gothic horror oil painting, fog and moonlight",
  "cyberpunk": "rainy neon cyberpunk city concept art, wet reflections",
  "post-apocalyptic": "dusty post-apocalyptic landscape illustration, warm ochre sun",
  "steampunk": "Victorian steampunk brass and steam concept art, twilight",
};

export function buildSceneImageUrl(scenePrompt, theme, seed = 1) {
  const clean = String(scenePrompt || "").trim().slice(0, 180) || "dramatic adventure scene";
  const style = THEME_VISUAL_STYLES[theme] || "painterly RPG concept art";
  const fullPrompt = `${clean}, ${style}, no text, no watermark`;
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt)}?width=960&height=420&nologo=true&seed=${seed}`;
}

const MOCK_SCENES = {
  "medieval-fantasy": {
    intro: {
      narration: "Wind howls through the spruce canopy of Eldoria as you stand at the crossroads. A rustic tavern glows to your left, while a dark trail climbs toward Shadowfell Keep on your right.",
      choices: ["Enter the tavern to gather rumors", "Walk the trail toward Shadowfell Keep", "Check your gear by the roadside"],
    },
    events: [
      {
        narration: "A merchant's wagon has snapped an axle in the mud while shadows shift in the canopy above.",
        choices: ["Help lift the wagon", "Keep your hand on your weapon and watch the trees", "Offer to buy potions on the spot"],
      },
      {
        narration: "You reach an ancient stone shrine holding a pulsing blue gem ringed by warning runes.",
        choices: ["Take the glowing gem", "Study the runes first", "Leave the shrine untouched"],
      },
    ],
    items: ["Silver Ring", "Iron Key", "Mana Elixir"],
    npc: "Captain Rowan",
  },
  "sci-fi-space": {
    intro: {
      narration: "Alarms blare on the bridge of the frigate Aegis. Ahead floats a derelict cruiser broadcasting a faint distress signal while pirate starfighters drop out of warp.",
      choices: ["Board the derelict cruiser for survivors", "Raise shields and engage the pirates", "Attempt an emergency blind jump"],
    },
    events: [
      {
        narration: "Scanners show rich ore in a nearby asteroid field alongside an unstable gravity anomaly.",
        choices: ["Mine the asteroids for materials", "Probe the gravity anomaly", "Stay on course"],
      },
      {
        narration: "Life support suffers a cascade drop. You can reroute power from weapons or shields to stabilize it.",
        choices: ["Reroute power from weapons", "Reroute power from shields", "Patch the core manually"],
      },
    ],
    items: ["Laser Battery", "Data Spike", "Nano-Medkit"],
    npc: "Commander Vale",
  },
  "horror-gothic": {
    intro: {
      narration: "Cold fog clings to the iron gates of Blackwood Manor as they slam shut behind you. A soft weeping echoes from the east crypt beneath a blood-red moon.",
      choices: ["Investigate the weeping in the crypt", "Approach the manor's oak doors", "Search the courtyard perimeter"],
    },
    events: [
      {
        narration: "Inside a hollow tree sits a crest-engraved lockbox wrapped in black thorned vines.",
        choices: ["Carefully cut the vines", "Burn the vines with a torch", "Leave the lockbox alone"],
      },
      {
        narration: "A pale figure carrying a blue-flamed lantern drifts down the misty path toward a ruined chapel.",
        choices: ["Call out to the figure", "Hide in the shadows", "Follow from a safe distance"],
      },
    ],
    items: ["Holy Water", "Silver Bullet", "Old Ledger"],
    npc: "Caretaker Graves",
  },
  "cyberpunk": {
    intro: {
      narration: "Rain mirrors neon holo-ads across Sector 7. An anonymous netrunner pings your visor with a high-pay heist on a Tanaka Corp lab while security drones sweep the alley.",
      choices: ["Accept the heist and hack the lab", "Slip into the shadows past the drones", "Visit a ripperdoc for upgrades"],
    },
    events: [
      {
        narration: "A black-market vendor offers a shard that blinds municipal surveillance for ten minutes.",
        choices: ["Buy the surveillance shard", "Scan the vendor for corporate ties", "Press him for Tanaka Corp intel"],
      },
      {
        narration: "A corporate fixer slides a cred-chip across a noodle bar counter, asking you to betray your contact.",
        choices: ["Take the chip and switch sides", "Refuse and push the chip back", "Warn your netrunner contact"],
      },
    ],
    items: ["Chipped Cred", "Access Keycard", "Boost Injector"],
    npc: "Hex (Netrunner)",
  },
  "post-apocalyptic": {
    intro: {
      narration: "Dust settles over the rusted ruins of an old highway. Your canteen is nearly dry, armed scavengers pick through a convoy ahead, and a half-buried bunker hatch sits nearby.",
      choices: ["Pry open the bunker hatch", "Approach the scavengers to trade", "Scavenge the outer convoy edge"],
    },
    events: [
      {
        narration: "A half-buried fuel tanker ticks softly in the sun, smelling faintly of gasoline.",
        choices: ["Search the cabin for supplies", "Siphon fuel from the tank", "Move away before it blows"],
      },
      {
        narration: "Raiders on bikes have pinned a small group of refugees inside a boarded-up diner.",
        choices: ["Ambush the raiders from the flank", "Negotiate a truce", "Wait out of sight"],
      },
    ],
    items: ["Canned Peaches", "Rifle Round", "Clean Water"],
    npc: "Scout Mira",
  },
  "steampunk": {
    intro: {
      narration: "Boilers hiss at the New London sky-docks as you board the airship Zephyr. A courier hands you a coded brass cylinder just as a rival gunship levels its harpoons.",
      choices: ["Decode the brass cylinder", "Man the steam-cannons", "Dive into the clouds to evade"],
    },
    events: [
      {
        narration: "A runaway steam-carriage hurtles toward a crowded market with an unconscious driver.",
        choices: ["Leap aboard and pull the brake", "Use a grappling line to steer it clear", "Shout to clear the street"],
      },
      {
        narration: "The Royal Guard warns that saboteurs rigged the city's central pressure regulator.",
        choices: ["Rush to the regulator vault", "Sound the evacuation alarm", "Track the saboteurs' trail"],
      },
    ],
    items: ["Brass Cog", "Ether Canister", "Pneumatic Dart"],
    npc: "Artificer Finch",
  },
};

function isPlaceholderKey(key) {
  const trimmed = String(key || "").trim();
  return (
    !trimmed ||
    /^(your[_-]|gsk_your|sk-your|replace[_-]|changeme|<|example|xxx)/i.test(trimmed) ||
    /your_(api|gsk|gemini|openrouter|cerebras)_key/i.test(trimmed)
  );
}

function parseKeys(raw) {
  if (!raw) return [];
  return raw.split(",").map((k) => k.trim()).filter((k) => !isPlaceholderKey(k));
}

function getProviderOrder() {
  const known = ["custom", ...PROVIDERS.map((p) => p.id)];
  const raw = (process.env.AI_PROVIDER || "").trim().toLowerCase();
  if (!raw || raw === "auto") return known;
  const preferred = raw.split(",").map((s) => s.trim()).filter((s) => known.includes(s));
  return [...preferred, ...known.filter((id) => !preferred.includes(id))];
}

function getConfiguredCandidates() {
  if (String(process.env.MOCK_MODE || "").toLowerCase() === "true") return [];

  const primary = [];
  const fallbacks = [];

  for (const id of getProviderOrder()) {
    if (id === "custom") {
      if (!process.env.AI_BASE_URL) continue;
      const keys = parseKeys(process.env.AI_API_KEYS || process.env.AI_API_KEY || "");
      const effectiveKeys = keys.length > 0 ? keys : ["local-no-key"];
      const baseURL = process.env.AI_BASE_URL.trim().replace(/\/+$/, "");
      const model = (process.env.AI_MODEL || "gpt-oss-120b").trim();
      const supportsJsonMode = String(process.env.AI_JSON_MODE || "true").toLowerCase() !== "false";

      effectiveKeys.forEach((apiKey, idx) => {
        primary.push({ providerId: "custom", providerName: "Custom AI", baseURL, apiKey, keyIndex: idx + 1, model, supportsJsonMode });
      });
      continue;
    }

    const def = PROVIDERS.find((p) => p.id === id);
    const rawKeys = def.envKeys.map((k) => process.env[k]).find((v) => v && v.trim()) || "";
    const keys = parseKeys(rawKeys);
    if (keys.length === 0) continue;

    const model = (process.env[def.envModel] || def.defaultModel).trim();
    keys.forEach((apiKey, idx) => {
      primary.push({
        providerId: def.id,
        providerName: def.name,
        baseURL: def.baseURL,
        apiKey,
        keyIndex: idx + 1,
        model,
        supportsJsonMode: def.supportsJsonMode,
        headers: def.headers,
      });

      for (const fallbackModel of def.fallbackModels) {
        if (fallbackModel !== model) {
          fallbacks.push({
            providerId: def.id,
            providerName: def.name,
            baseURL: def.baseURL,
            apiKey,
            keyIndex: idx + 1,
            model: fallbackModel,
            supportsJsonMode: def.supportsJsonMode,
            headers: def.headers,
          });
        }
      }
    });
  }

  return [...primary, ...fallbacks];
}

export function getAIProviderStatus() {
  const candidates = getConfiguredCandidates();
  if (candidates.length === 0) return { mode: "mock", providers: [] };

  const providers = new Map();
  for (const c of candidates) {
    if (!providers.has(c.providerId)) {
      providers.set(c.providerId, { id: c.providerId, name: c.providerName, model: c.model, keysConfigured: 0 });
    }
    if (c.model === providers.get(c.providerId).model) {
      providers.get(c.providerId).keysConfigured += 1;
    }
  }
  return { mode: "live", providers: Array.from(providers.values()) };
}

export function computeStoryPhase(turnCount, maxTurns = 75) {
  const cap = Math.max(10, Number(maxTurns) || 75);
  const pct = Math.min(100, (turnCount / cap) * 100);
  if (pct < 20) return "beginning";
  if (pct < 50) return "rising";
  if (pct < 75) return "climax";
  if (pct < 95) return "resolution";
  return "ending";
}

function generateMockResponse(gameState, playerAction, turnCount, diceRoll) {
  const maxTurns = gameState.maxTurns || 75;
  const scenePack = MOCK_SCENES[gameState.theme] || MOCK_SCENES["medieval-fantasy"];

  if (!playerAction) {
    return {
      ...scenePack.intro,
      statChanges: { experience: 10 },
      itemsFound: ["Healing Herb"],
      itemsUsed: [],
      achievements: ["A New Beginning"],
      majorChoice: null,
      relationships: { [scenePack.npc]: "neutral" },
      storyArc: "beginning",
      isGameOver: false,
      gameOverReason: null,
    };
  }

  if (turnCount >= maxTurns) {
    return {
      narration: `After ${turnCount} fateful turns, ${gameState.characterName || "Adventurer"} brings the journey to a decisive close.`,
      choices: [],
      statChanges: { experience: 50 },
      itemsFound: [],
      itemsUsed: [],
      achievements: ["Chronicle Complete"],
      majorChoice: "Completed the Journey",
      relationships: {},
      storyArc: "ending",
      isGameOver: true,
      gameOverReason: "Completed the quest successfully!",
    };
  }

  const event = scenePack.events[turnCount % scenePack.events.length];
  const rollNote = diceRoll ? ` (${diceRoll.label}: ${diceRoll.total})` : "";
  const scenePrompt = `${event.narration.split(".")[0]}`;
  const statChanges = {
    experience: 20 + Math.floor(Math.random() * 15),
    health: diceRoll && diceRoll.total < 8 ? -8 : Math.floor(Math.random() * 14) - 4,
    mana: Math.floor(Math.random() * 14) - 6,
  };
  const roll = Math.random();
  if (roll > 0.8) statChanges.strength = 1;
  else if (roll > 0.6) statChanges.intelligence = 1;
  else if (roll > 0.4) statChanges.charisma = 1;

  const itemsFound = Math.random() > 0.7 ? [scenePack.items[Math.floor(Math.random() * scenePack.items.length)]] : [];
  const itemsUsed = gameState.inventory?.length > 0 && Math.random() > 0.65 ? [gameState.inventory[0]] : [];
  const achievements = [];
  if (turnCount === 3) achievements.push("First Footsteps");
  if (turnCount === 15) achievements.push("Seasoned Adventurer");

  return {
    narration: `You decided to: "${playerAction}"${rollNote}.\n\n${event.narration}`,
    scenePrompt,
    choices: event.choices,
    statChanges,
    itemsFound,
    itemsUsed,
    achievements,
    majorChoice: Math.random() > 0.85 ? `Choice at turn ${turnCount}` : null,
    relationships: turnCount === 2 ? { [scenePack.npc]: diceRoll?.total >= 12 ? "friendly" : "suspicious" } : {},
    storyArc: computeStoryPhase(turnCount, maxTurns),
    isGameOver: false,
    gameOverReason: null,
  };
}

export function extractJsonObject(rawText) {
  let cleaned = String(rawText || "").trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) cleaned = fence[1].trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("Response did not contain valid JSON.");
  }
}

function toStringArray(value) {
  if (Array.isArray(value)) return value.map((v) => String(v ?? "").trim()).filter(Boolean);
  if (typeof value === "string" && value.trim()) return [value.trim()];
  return [];
}

export function normalizeStoryResponse(raw, turnCount, maxTurns = 75) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Parsed AI response is not a JSON object.");
  }

  const narration = typeof raw.narration === "string" ? raw.narration.trim() : "";
  if (!narration) {
    throw new Error("AI response missing required 'narration' text.");
  }

  const isGameOver = Boolean(raw.isGameOver);
  let choices = isGameOver ? [] : toStringArray(raw.choices).slice(0, 5);
  if (!isGameOver && choices.length === 0) {
    choices = ["Investigate your surroundings", "Press forward cautiously", "Check your gear"];
  }

  const statChanges = {};
  if (raw.statChanges && typeof raw.statChanges === "object" && !Array.isArray(raw.statChanges)) {
    for (const stat of EDITABLE_STATS) {
      const val = raw.statChanges[stat];
      const num = Number(val);
      if (val !== undefined && val !== null && Number.isFinite(num)) {
        statChanges[stat] = Math.trunc(num);
      }
    }
  }

  const relationships = {};
  if (raw.relationships && typeof raw.relationships === "object" && !Array.isArray(raw.relationships)) {
    for (const [k, v] of Object.entries(raw.relationships)) {
      const npc = String(k || "").trim();
      const standing = String(v || "").trim();
      if (npc && standing) relationships[npc] = standing;
    }
  }

  const rawArc = typeof raw.storyArc === "string" ? raw.storyArc.trim().toLowerCase() : "";
  const rawVisual = typeof raw.scenePrompt === "string" ? raw.scenePrompt.trim() : "";
  const fallbackVisual = narration.split(/[.!?]/)[0]?.slice(0, 120) || "dramatic RPG scene";

  return {
    narration,
    scenePrompt: rawVisual || fallbackVisual,
    choices,
    statChanges,
    itemsFound: toStringArray(raw.itemsFound),
    itemsUsed: toStringArray(raw.itemsUsed),
    achievements: toStringArray(raw.achievements),
    majorChoice: typeof raw.majorChoice === "string" && raw.majorChoice.trim() ? raw.majorChoice.trim() : null,
    relationships,
    storyArc: VALID_STORY_ARCS.has(rawArc) ? rawArc : computeStoryPhase(turnCount, maxTurns),
    isGameOver,
    gameOverReason: isGameOver
      ? (typeof raw.gameOverReason === "string" && raw.gameOverReason.trim()) || "Your journey has ended"
      : null,
  };
}

async function requestCompletion(candidate, messages, useJsonMode) {
  const res = await fetch(`${candidate.baseURL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${candidate.apiKey}`,
      ...(candidate.headers || {}),
    },
    body: JSON.stringify({
      model: candidate.model,
      messages,
      temperature: 0.8,
      max_tokens: 2048,
      ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }

  const content = data?.choices?.[0]?.message?.content;
  if (!content || !content.trim()) {
    throw new Error(`Empty completion from ${candidate.providerName} (${candidate.model}).`);
  }
  return content;
}

function shouldRetryPlainJson(err) {
  const msg = String(err?.message || "").toLowerCase();
  return (
    err?.status === 400 &&
    (msg.includes("response_format") || msg.includes("json_validate_failed") || msg.includes("json mode") || msg.includes("unsupported"))
  );
}

function buildMessages(gameState, playerAction, turnCount, diceRoll) {
  const {
    theme,
    characterName = "Adventurer",
    characterClass = "adventurer",
    maxTurns = 75,
    storyHistory = [],
    characterStats,
    inventory = [],
    majorChoices = [],
    relationships = {},
    achievements = [],
    storyArc = "beginning",
  } = gameState;

  const themeDesc = THEME_DESCRIPTIONS[theme] || THEME_DESCRIPTIONS["medieval-fantasy"];
  const phase = computeStoryPhase(turnCount, maxTurns);
  const pct = Math.floor(Math.min(100, (turnCount / maxTurns) * 100));

  const systemPrompt = `You are a master Dungeon Master running a choice-driven RPG in ${themeDesc}.
PROGRESS: ${pct}% (Turn ${turnCount}/${maxTurns}) | Phase: ${phase.toUpperCase()}
RULES:
- Write 2-3 vivid paragraphs with concrete consequences, factoring in the player's class and d20 outcome when provided.
- Offer 3-4 distinct choices with real trade-offs. Set isGameOver: true, gameOverReason, and choices: [] on definitive endings/death (and wrap up at Turn ${maxTurns}).
- Award +10-30 experience for progress; +1 strength/intelligence/charisma for exceptional feats; negative health/mana for damage/spells.
- Track itemsFound, itemsUsed (exact existing inventory names), achievements, majorChoice, relationships (e.g. {"NPC Name": "allied|friendly|neutral|suspicious|hostile"}), storyArc, and a 10-14 word visual scenePrompt (environment/mood only, no text).
CRITICAL: Respond with ONE valid JSON object ONLY:
{"narration":"...","scenePrompt":"10-14 word visual description of this scene","choices":["..."],"statChanges":{"health":0,"mana":0,"strength":0,"intelligence":0,"charisma":0,"experience":0},"itemsFound":[],"itemsUsed":[],"achievements":[],"majorChoice":null,"relationships":{},"storyArc":"${phase}","isGameOver":false,"gameOverReason":null}`;

  const messages = [{ role: "system", content: systemPrompt }];

  // Keep a bounded sliding window so requests stay inside free-tier TPM limits
  const recentStart = Math.max(0, storyHistory.length - MAX_HISTORY_TURNS);
  const historyMessages = [];
  let charBudget = MAX_HISTORY_CHARS;

  for (let idx = storyHistory.length - 1; idx >= recentStart; idx--) {
    const entry = storyHistory[idx];
    const userText = idx === 0 ? "START ADVENTURE" : `PLAYER ACTION: "${storyHistory[idx - 1]?.playerAction || "Continue"}"`;
    const assistantText = JSON.stringify({ narration: entry.narration, choices: entry.choices || [] });
    if (historyMessages.length > 0 && charBudget - (userText.length + assistantText.length) < 0) break;
    charBudget -= userText.length + assistantText.length;
    historyMessages.unshift({ role: "user", content: userText }, { role: "assistant", content: assistantText });
  }
  messages.push(...historyMessages);

  const statsStr = `HP:${characterStats.health}/${characterStats.maxHealth} MP:${characterStats.mana}/${characterStats.maxMana} STR:${characterStats.strength} INT:${characterStats.intelligence} CHA:${characterStats.charisma} LVL:${characterStats.level} XP:${characterStats.experience}`;
  const relStr = Object.entries(relationships).slice(-8).map(([k, v]) => `${k}: ${v}`).join(", ") || "none";
  const rollStr = diceRoll ? `d20=${diceRoll.roll} +${diceRoll.modifier} (${diceRoll.stat}) => ${diceRoll.total} [${diceRoll.label}]` : "none";
  const context = [
    `Protagonist: ${characterName} (${characterClass})`,
    `Turn: ${turnCount}/${maxTurns} | Arc: ${storyArc}`,
    `Stats: ${statsStr}`,
    `Inventory: ${inventory.join(", ") || "empty"}`,
    `Relationships: ${relStr}`,
    `Major Choices: ${majorChoices.slice(-6).join(" | ") || "none"}`,
    `Achievements: ${achievements.slice(-6).join(", ") || "none"}`,
    `Skill Check: ${rollStr}`,
  ].join("\n");

  messages.push({
    role: "user",
    content: playerAction
      ? `PLAYER ACTION: "${playerAction}"\n${context}\n\nContinue the story in JSON.`
      : `START ADVENTURE\n${context}\n\nBegin the opening scene in JSON.`,
  });

  return messages;
}

export async function generateStory(gameState, playerAction, nextTurnCount = gameState.turnCount, diceRoll = null) {
  const maxTurns = gameState.maxTurns || 75;
  const seed = Math.abs((gameState.sessionId?.length || 1) * 131 + nextTurnCount * 37);
  const candidates = getConfiguredCandidates();
  if (candidates.length === 0) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const mock = generateMockResponse(gameState, playerAction, nextTurnCount, diceRoll);
    const scenePrompt = mock.scenePrompt || mock.narration.split(/[.!?]/)[0];
    return {
      ...mock,
      scenePrompt,
      imageUrl: buildSceneImageUrl(scenePrompt, gameState.theme, seed),
      provider: "mock",
      model: "mock",
    };
  }

  const messages = buildMessages(gameState, playerAction, nextTurnCount, diceRoll);
  const unavailableModels = new Set();
  let lastError = null;

  for (const candidate of candidates) {
    const modelKey = `${candidate.providerId}::${candidate.model}`;
    if (unavailableModels.has(modelKey)) continue;

    try {
      let content;
      try {
        content = await requestCompletion(candidate, messages, candidate.supportsJsonMode);
      } catch (err) {
        if (candidate.supportsJsonMode && shouldRetryPlainJson(err)) {
          content = await requestCompletion(candidate, messages, false);
        } else {
          throw err;
        }
      }

      const normalized = normalizeStoryResponse(extractJsonObject(content), nextTurnCount, maxTurns);
      return {
        ...normalized,
        imageUrl: buildSceneImageUrl(normalized.scenePrompt, gameState.theme, seed),
        provider: candidate.providerId,
        model: candidate.model,
      };
    } catch (err) {
      console.warn(`⚠️ ${candidate.providerName} (${candidate.model}, Key #${candidate.keyIndex}) failed: ${err.message}`);
      if (err?.status === 404) unavailableModels.add(modelKey);
      lastError = err;
    }
  }

  throw new Error(`All configured AI providers/keys failed. Last error: ${lastError?.message || "Unknown error"}`);
}

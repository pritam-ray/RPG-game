import OpenAI from "openai";
import dotenv from "dotenv";

dotenv.config();

const MAX_HISTORY_TURNS = 6;
const MAX_HISTORY_CHARS = 8000;
const REQUEST_TIMEOUT_MS = 30000;
const VALID_STORY_ARCS = new Set(["beginning", "rising", "climax", "resolution", "ending"]);
const EDITABLE_STATS = ["health", "mana", "strength", "intelligence", "charisma", "experience"];

const PROVIDER_DEFS = {
  groq: {
    name: "Groq",
    baseURL: "https://api.groq.com/openai/v1",
    defaultModel: "openai/gpt-oss-120b",
    fallbackModels: ["qwen/qwen3.8-27b", "openai/gpt-oss-20b"],
    supportsJsonMode: true,
    signupUrl: "https://console.groq.com/keys",
  },
  gemini: {
    name: "Google Gemini",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    defaultModel: "gemini-2.5-flash",
    fallbackModels: ["gemini-2.5-flash-lite"],
    supportsJsonMode: true,
    signupUrl: "https://aistudio.google.com/apikey",
  },
  openrouter: {
    name: "OpenRouter",
    baseURL: "https://openrouter.ai/api/v1",
    defaultModel: "openrouter/free",
    fallbackModels: [],
    supportsJsonMode: false,
    signupUrl: "https://openrouter.ai/settings/keys",
    defaultHeaders: {
      "HTTP-Referer": "https://github.com/pritam-ray/RPG-game",
      "X-Title": "AI Dungeon Master RPG",
    },
  },
  cerebras: {
    name: "Cerebras",
    baseURL: "https://api.cerebras.ai/v1",
    defaultModel: "gpt-oss-120b",
    fallbackModels: ["qwen-3.8-27b"],
    supportsJsonMode: true,
    signupUrl: "https://cloud.cerebras.ai/",
  },
};

const clientCache = new Map();

function isPlaceholderKey(key) {
  if (!key) return true;
  const trimmed = key.trim();
  if (!trimmed) return true;
  return /^(your[_-]|gsk_your|sk-your|replace[_-]|changeme|<|example|xxx)/i.test(trimmed) ||
    /your_(api|gsk|gemini|openrouter|cerebras)_key/i.test(trimmed);
}

function parseKeys(raw) {
  if (!raw) return [];
  return raw
    .split(",")
    .map((k) => k.trim())
    .filter((k) => !isPlaceholderKey(k));
}

function getProviderKeys(providerId) {
  switch (providerId) {
    case "groq": {
      const primary = parseKeys(process.env.GROQ_API_KEYS || process.env.GROQ_API_KEY || "");
      if (primary.length > 0) return primary;
      const legacyViteKeys = parseKeys(process.env.VITE_GROQ_API_KEY || "");
      if (legacyViteKeys.length > 0) {
        console.warn(
          "⚠️ Reading Groq key from VITE_GROQ_API_KEY. Rename it to GROQ_API_KEYS and never place secret keys in frontend VITE_* variables."
        );
      }
      return legacyViteKeys;
    }
    case "gemini":
      return parseKeys(process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "");
    case "openrouter":
      return parseKeys(process.env.OPENROUTER_API_KEYS || process.env.OPENROUTER_API_KEY || "");
    case "cerebras":
      return parseKeys(process.env.CEREBRAS_API_KEYS || process.env.CEREBRAS_API_KEY || "");
    case "custom": {
      if (!process.env.AI_BASE_URL) return [];
      const keys = parseKeys(process.env.AI_API_KEYS || process.env.AI_API_KEY || "");
      if (keys.length > 0) return keys;
      // Allow keyless local OpenAI-compatible servers (e.g. Ollama / LM Studio)
      return ["local-no-key"];
    }
    default:
      return [];
  }
}

function getProviderOrder() {
  const defaultOrder = ["custom", "groq", "gemini", "openrouter", "cerebras"];
  const preferredRaw = (process.env.AI_PROVIDER || "").trim().toLowerCase();
  if (!preferredRaw || preferredRaw === "auto") {
    return defaultOrder;
  }

  const preferred = preferredRaw
    .split(",")
    .map((p) => p.trim())
    .filter((p) => defaultOrder.includes(p));

  const remaining = defaultOrder.filter((p) => !preferred.includes(p));
  return [...preferred, ...remaining];
}

function getConfiguredCandidates() {
  if (String(process.env.MOCK_MODE || "").toLowerCase() === "true") {
    return [];
  }

  const order = getProviderOrder();
  const primaryCandidates = [];
  const fallbackModelCandidates = [];

  for (const providerId of order) {
    const keys = getProviderKeys(providerId);
    if (keys.length === 0) continue;

    if (providerId === "custom") {
      const baseURL = process.env.AI_BASE_URL.trim().replace(/\/+$/, "");
      const model = (process.env.AI_MODEL || "gpt-oss-120b").trim();
      keys.forEach((apiKey, idx) => {
        primaryCandidates.push({
          providerId: "custom",
          providerName: "Custom OpenAI-Compatible",
          baseURL,
          apiKey,
          keyIndex: idx + 1,
          model,
          supportsJsonMode: String(process.env.AI_JSON_MODE || "true").toLowerCase() !== "false",
          defaultHeaders: undefined,
        });
      });
      continue;
    }

    const def = PROVIDER_DEFS[providerId];
    const envModelKey = `${providerId.toUpperCase()}_MODEL`;
    const configuredModel = (
      process.env[envModelKey] ||
      (providerId === "groq" ? process.env.VITE_GROQ_MODEL : "") ||
      def.defaultModel
    ).trim();

    keys.forEach((apiKey, idx) => {
      primaryCandidates.push({
        providerId,
        providerName: def.name,
        baseURL: def.baseURL,
        apiKey,
        keyIndex: idx + 1,
        model: configuredModel,
        supportsJsonMode: def.supportsJsonMode,
        defaultHeaders: def.defaultHeaders,
      });

      for (const fallbackModel of def.fallbackModels) {
        if (fallbackModel !== configuredModel) {
          fallbackModelCandidates.push({
            providerId,
            providerName: def.name,
            baseURL: def.baseURL,
            apiKey,
            keyIndex: idx + 1,
            model: fallbackModel,
            supportsJsonMode: def.supportsJsonMode,
            defaultHeaders: def.defaultHeaders,
          });
        }
      }
    });
  }

  // Try all primary models across configured providers first, then fallback models
  return [...primaryCandidates, ...fallbackModelCandidates];
}

export function getAIProviderStatus() {
  const candidates = getConfiguredCandidates();
  if (candidates.length === 0) {
    return {
      mode: "mock",
      providers: [],
    };
  }

  const seen = new Map();
  for (const c of candidates) {
    if (!seen.has(c.providerId)) {
      seen.set(c.providerId, {
        id: c.providerId,
        name: c.providerName,
        model: c.model,
        keysConfigured: 0,
      });
    }
    if (c.model === seen.get(c.providerId).model) {
      seen.get(c.providerId).keysConfigured += 1;
    }
  }

  return {
    mode: "live",
    providers: Array.from(seen.values()),
  };
}

function getClient(candidate) {
  const cacheKey = `${candidate.baseURL}::${candidate.apiKey}`;
  if (!clientCache.has(cacheKey)) {
    clientCache.set(
      cacheKey,
      new OpenAI({
        apiKey: candidate.apiKey,
        baseURL: candidate.baseURL,
        timeout: REQUEST_TIMEOUT_MS,
        maxRetries: 0,
        ...(candidate.defaultHeaders ? { defaultHeaders: candidate.defaultHeaders } : {}),
      })
    );
  }
  return clientCache.get(cacheKey);
}

// Log initial AI mode once on load
const initialStatus = getAIProviderStatus();
if (initialStatus.mode === "live") {
  const summary = initialStatus.providers
    .map((p) => `${p.name} (${p.model}, ${p.keysConfigured} key${p.keysConfigured > 1 ? "s" : ""})`)
    .join(" -> ");
  console.log(`📡 Active AI providers: ${summary}`);
} else {
  console.log(
    "🎲 No AI API keys configured. Running in local Mock Mode. Set GROQ_API_KEYS, GEMINI_API_KEY, OPENROUTER_API_KEY, or CEREBRAS_API_KEY for live AI."
  );
}

// Local mock story database to provide an engaging offline experience
const MOCK_THEME_INTRO = {
  "medieval-fantasy": {
    narration: "The wind howls through the ancient spruce canopy of Eldoria. You stand at the crossroads of Destiny, wearing a worn traveling cloak. A rustic tavern stands to your left, its windows glowing with hearth-fire, while a dark winding trail ascends toward the whispering ruins of Shadowfell Keep to your right. Your journey begins now.",
    choices: ["Enter the warm tavern to gather rumors", "Walk the dark trail towards Shadowfell Keep", "Rest by the roadside and check your gear"],
  },
  "sci-fi-space": {
    narration: "Alarms blare on the bridge of the star-frigate Aegis. You stare out of the viewport at a swirling blue nebula, where a derelict cruiser floats silently. Your sensors detect a faint distress signal originating from the cargo bay of the dead ship, while a squad of pirate starfighters is dropping out of hyperspace on your radar. What is your command?",
    choices: ["Board the derelict cruiser to search for survivors", "Power up shields and engage the pirate squad", "Attempt a blind jump into hyperspace to escape"],
  },
  "horror-gothic": {
    narration: "A dense, unnatural fog clings to the iron gates of Blackwood Manor. The iron gate creaks behind you as it slams shut, locking you within the overgrown courtyard. The silhouette of the mansion rises like a giant beast against the blood-red moon, and you hear a soft, weeping voice coming from the family crypt to the east.",
    choices: ["Investigate the weeping voice in the crypt", "Approach the heavy oak double doors of the manor", "Search the courtyard perimeter for a way out"],
  },
  "cyberpunk": {
    narration: "Neon glare reflects off the rain-slicked pavement of Sector 7. Above, colossal holo-advertisements flick through corporate logos of the Tanaka Megacorp. In your cybernetic visor, an encrypted message flashes from an anonymous netrunner: they offer payment for stealing a data-shard from a high-security lab nearby. Meanwhile, corporate security drones are scanning the alleyway entrance.",
    choices: ["Accept the netrunner's job and hack the lab entrance", "Slide into the shadows to evade the security drones", "Visit a nearby cyber-ripper doc to upgrade your gear"],
  },
  "post-apocalyptic": {
    narration: "The hot dust storm is clearing, revealing the rusted bones of a forgotten city. Your water canteen is nearly bone-dry, and your geiger counter is clicking warning sounds. Up ahead, a group of armed scavengers is sorting through the wreckage of a military convoy, while a half-buried bunker hatch is visible just a few paces to your right.",
    choices: ["Sneak toward the bunker hatch to find shelter", "Approach the scavengers peacefully to trade", "Scavenge the outer edge of the convoy wreckage"],
  },
  "steampunk": {
    narration: "The sky-docks of New London are alive with the hiss of boilers and the clank of iron gears. You stand on the deck of the airship 'Zephyr' as it prepares to depart. A frantic messenger rushes up, handing you a brass cylinder containing a coded letter from the Royal Inventor. Suddenly, a rival airship pulls alongside, its harpoons loaded.",
    choices: ["Examine the brass cylinder to decode the letter", "Order the crew to load the steam-cannons", "Pilot the Zephyr into the cloud cover to evade"],
  },
};

const MOCK_EVENTS = {
  "medieval-fantasy": [
    {
      narration: "A traveling merchant in a colorful wagon has broken an axle on the muddy road. He offers to trade rare potions for your assistance in lifting the carriage. Meanwhile, a shadow moves in the canopy above.",
      choices: ["Help the merchant lift the wagon", "Ignore him and keep your guard up", "Offer to buy some of his goods directly"],
    },
    {
      narration: "You stumble upon the ruins of an ancient temple. A pedestal in the center holds a glowing blue gem surrounded by faint runes of warning. A chilly draft sweeps through the stones.",
      choices: ["Take the glowing gem", "Study the runes to learn their secrets", "Leave the temple untouched and move on"],
    },
    {
      narration: "A sudden storm forces you to seek shelter. You find a damp cave, but inside you hear the rhythmic breathing of a large, sleeping beast. A stack of old wooden crates lies near the entrance.",
      choices: ["Sneak past the beast to explore deeper", "Quietly search the crates near the entrance", "Back out into the rain and find another shelter"],
    },
    {
      narration: "You reach the bustling outpost of Riverwood. The local guards are questioning a suspicious figure accused of stealing from the granary. The suspect looks at you pleadingly.",
      choices: ["Speak up to defend the accused suspect", "Join the guards and search the suspect", "Quietly slip away to the tavern"],
    },
  ],
  "sci-fi-space": [
    {
      narration: "A nearby asteroid field shows signs of rich mineral deposits, but your long-range scanners also detect a faint gravity anomaly. Exploring it could yield rare materials or damage your warp drive.",
      choices: ["Mine the asteroids for precious minerals", "Investigate the mysterious gravity anomaly", "Steer clear and proceed along your route"],
    },
    {
      narration: "A merchant convoy hails you, offering to trade advanced cybernetics or shield upgrades in exchange for spare engine parts. A suspicious cargo container floats nearby.",
      choices: ["Trade engine parts for cybernetics", "Inquire about the floating cargo container", "Decline trade and scan their cargo hulls"],
    },
    {
      narration: "Your life support system suffers a minor cascade failure. You have minutes to reroute power from either the weapon systems or the shields to stabilize the life support core.",
      choices: ["Reroute power from weapon systems", "Reroute power from shields", "Attempt to patch the life support manually"],
    },
    {
      narration: "You dock at Outpost Omega, a lawless station built inside a hollowed-out comet. A mercenary in a corner booth offers you a high-paying bounty to track an escaped cyborg.",
      choices: ["Accept the bounty contract", "Decline and head to the station lounge", "Hack the station terminal for local data"],
    },
  ],
  "horror-gothic": [
    {
      narration: "You find a hollow tree containing a lockbox wrapped in thorned vines. The box is engraved with the crest of the cursed family that once ruled these lands.",
      choices: ["Carefully cut the vines to open the box", "Burn the vines away with a torch", "Leave the lockbox and walk away"],
    },
    {
      narration: "A pack of feral red-eyed wolves surrounds you in the misty woods. They growl in unison, stepping closer as the fog thickens around your boots.",
      choices: ["Stand your ground and light a torch", "Climb a nearby gnarled tree to escape", "Attempt to run through the brush"],
    },
    {
      narration: "You discover a crumbling chapel. Inside, a stained-glass window remains intact, depicting a knight holding a silver chalice. A faint golden glow emanates from beneath the floorboards.",
      choices: ["Pry open the floorboards to find the source", "Examine the stained-glass window", "Sit and rest in the dusty chapel pews"],
    },
    {
      narration: "A pale figure in a tattered wedding dress wanders down the forest path, humming a mournful tune. She holds an old oil lamp that flickers with a cold blue flame.",
      choices: ["Call out to the weeping figure", "Hide in the shadows and let her pass", "Follow her from a safe distance"],
    },
  ],
  "cyberpunk": [
    {
      narration: "You encounter a street vendor selling black-market software mods. He whispers that one of his shards can temporarily bypass municipal surveillance grids.",
      choices: ["Purchase the surveillance bypass shard", "Refuse and scan the vendor for cyber-ware", "Threaten him to get information on Tanaka Corp"],
    },
    {
      narration: "You enter a neon-lit noodle bar. A corporate agent in a tailored suit sits next to you, slide-clicking a cred-chip across the counter. He wants you to double-cross your netrunner contact.",
      choices: ["Take the cred-chip and agree to the deal", "Push the chip back and refuse", "Alert your netrunner contact via comms"],
    },
    {
      narration: "A security checkpoint blocks the bridge to the upper sectors. The guards are checking biometrics, and your falsified credentials might not pass their scans.",
      choices: ["Bribe the lead officer with credits", "Attempt to sneak through the service ducts", "Turn back and find an alternative route"],
    },
    {
      narration: "You find an abandoned data terminal in a decaying alleyway. It seems to have a direct connection to a local corporate database, but it's protected by active ICE.",
      choices: ["Attempt to break the ICE and hack the database", "Download whatever public logs are available", "Leave the terminal before they trace you"],
    },
  ],
  "post-apocalyptic": [
    {
      narration: "You come across a rusted tanker truck half-buried in the sand. You hear ticking sounds coming from the cabin, and a faint smell of gasoline hangs in the air.",
      choices: ["Search the cabin for fuel and supplies", "Siphon whatever fuel is left in the tank", "Walk away before something detonates"],
    },
    {
      narration: "A traveling preacher wearing armor made of road signs crosses your path. He offers to heal your wounds in exchange for ammunition.",
      choices: ["Trade ammunition for medical healing", "Listen to his sermon for information", "Politely decline and continue walking"],
    },
    {
      narration: "You discover a pristine patch of green grass growing around a fresh spring, a miracle in the wasteland. However, animal bones litter the surrounding mud.",
      choices: ["Drink from the clean-looking spring water", "Test the spring water for radioactivity", "Search the surrounding bones for gear"],
    },
    {
      narration: "A small group of refugees is being harassed by a gang of raiders riding motorbikes. The refugees have barricaded themselves inside an old diner.",
      choices: ["Flank the raiders and ambush them", "Negotiate with the raiders to let them go", "Wait in the distance and loot the survivors"],
    },
  ],
  "steampunk": [
    {
      narration: "A runaway steam-carriage is barreling down the cobblestone street towards a crowded marketplace. The driver is slumped over, unconscious.",
      choices: ["Leap onto the carriage and pull the brake", "Use a grappling hook to steer it away", "Shout warning cries to clear the crowd"],
    },
    {
      narration: "You visit the Workshop of Clockwork Wonders. The eccentric inventor shows you a mechanical bird that can map surrounding streets from the sky, but it requires a high-grade steam battery.",
      choices: ["Buy the mechanical scout bird", "Offer to build a steam battery for him", "Search the workshop for spare parts"],
    },
    {
      narration: "Your pocket-watch communicator crackles to life. The Royal Guard reports that saboteurs have rigged the city's central pressure regulator to explode.",
      choices: ["Rush to the pressure regulator vault", "Warn the city inhabitants to evacuate", "Track the saboteurs' escape route"],
    },
    {
      narration: "You board a grand passenger airship. In the smoking room, a wealthy baron challenges you to a game of high-stakes cards. He wagers a golden chronometer.",
      choices: ["Accept the baron's card challenge", "Refuse and order a glass of sherry", "Use your pickpocketing skills on him"],
    },
  ],
};

function computeStoryPhase(turnCount) {
  const progressPercent = Math.min(100, (turnCount / 475) * 100);
  if (progressPercent < 20) return "beginning";
  if (progressPercent < 50) return "rising";
  if (progressPercent < 75) return "climax";
  if (progressPercent < 95) return "resolution";
  return "ending";
}

function generateMockResponse(gameState, playerAction, turnCount) {
  const { theme, inventory } = gameState;
  const storyPhase = computeStoryPhase(turnCount);

  if (!playerAction) {
    const intro = MOCK_THEME_INTRO[theme] || MOCK_THEME_INTRO["medieval-fantasy"];
    return {
      narration: intro.narration,
      choices: intro.choices,
      statChanges: { experience: 10 },
      itemsFound: ["Healing Herb"],
      itemsUsed: [],
      achievements: ["A New Beginning"],
      majorChoice: null,
      relationships: {},
      storyArc: "beginning",
      isGameOver: false,
      gameOverReason: null,
      responseId: `mock_${Date.now()}_start`,
    };
  }

  if (turnCount >= 450) {
    return {
      narration: `Your epic story reaches its ultimate climax. Having faced countless perils in this ${theme} world, ${gameState.characterName || "Adventurer"} stands victorious. The consequences of your past choices coalesce into a legendary conclusion. The dust settles, and your legacy is secured.`,
      choices: [],
      statChanges: { experience: 50 },
      itemsFound: [],
      itemsUsed: [],
      achievements: ["Legendary Hero"],
      majorChoice: "Completed the Journey",
      relationships: {},
      storyArc: "ending",
      isGameOver: true,
      gameOverReason: "Completed the quest successfully!",
      responseId: `mock_${Date.now()}_ending`,
    };
  }

  const eventPool = MOCK_EVENTS[theme] || MOCK_EVENTS["medieval-fantasy"];
  const selectedEvent = eventPool[turnCount % eventPool.length];
  const fullNarration = `You decided to: "${playerAction}".\n\n${selectedEvent.narration}`;

  const statChanges = {
    experience: 20 + Math.floor(Math.random() * 15),
    health: Math.floor(Math.random() * 20) - 10,
    mana: Math.floor(Math.random() * 16) - 8,
  };

  const statRnd = Math.random();
  if (statRnd > 0.8) statChanges.strength = 1;
  else if (statRnd > 0.6) statChanges.intelligence = 1;
  else if (statRnd > 0.4) statChanges.charisma = 1;

  const itemsFound = [];
  const itemNames = {
    "medieval-fantasy": ["Silver Ring", "Iron Key", "Mana Elixir"],
    "sci-fi-space": ["Laser Battery", "Data Spike", "Nano-Medkit"],
    "horror-gothic": ["Holy Water", "Silver Bullet", "Old Ledger"],
    "cyberpunk": ["Chipped Cred", "Access Keycard", "Boost Injector"],
    "post-apocalyptic": ["Canned Peaches", "Rifle Round", "Clean Water"],
    "steampunk": ["Brass Cog", "Ether Canister", "Pneumatic Dart"],
  };
  if (Math.random() > 0.7) {
    const list = itemNames[theme] || itemNames["medieval-fantasy"];
    itemsFound.push(list[Math.floor(Math.random() * list.length)]);
  }

  const itemsUsed = [];
  if (inventory && inventory.length > 0 && Math.random() > 0.6) {
    itemsUsed.push(inventory[0]);
  }

  const achievements = [];
  if (turnCount === 3) achievements.push("First Footsteps");
  if (turnCount === 8) achievements.push("Seasoned Explorer");
  if (turnCount === 15) achievements.push("Champion");

  return {
    narration: fullNarration,
    choices: selectedEvent.choices,
    statChanges,
    itemsFound,
    itemsUsed,
    achievements,
    majorChoice: Math.random() > 0.85 ? `Choice at turn ${turnCount}` : null,
    relationships: {},
    storyArc: storyPhase,
    isGameOver: false,
    gameOverReason: null,
    responseId: `mock_${Date.now()}_${turnCount}`,
  };
}

function extractJsonObject(rawText) {
  let cleaned = String(rawText || "").trim();
  // Strip optional markdown code fences
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Response did not contain valid JSON.");
  }
}

function toStringArray(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
      .filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    return [value.trim()];
  }
  return [];
}

function normalizeStoryResponse(raw, turnCount) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Parsed AI response is not a JSON object.");
  }

  const narration = typeof raw.narration === "string" ? raw.narration.trim() : "";
  if (!narration) {
    throw new Error("AI response missed required 'narration' text.");
  }

  const isGameOver = Boolean(raw.isGameOver);
  let choices = isGameOver ? [] : toStringArray(raw.choices).slice(0, 5);
  if (!isGameOver && choices.length === 0) {
    choices = [
      "Investigate your surroundings carefully",
      "Press forward cautiously",
      "Check your equipment and catch your breath",
    ];
  }

  const statChanges = {};
  if (raw.statChanges && typeof raw.statChanges === "object" && !Array.isArray(raw.statChanges)) {
    for (const stat of EDITABLE_STATS) {
      const numeric = Number(raw.statChanges[stat]);
      if (raw.statChanges[stat] !== undefined && raw.statChanges[stat] !== null && Number.isFinite(numeric)) {
        statChanges[stat] = Math.trunc(numeric);
      }
    }
  }

  const relationships = {};
  if (raw.relationships && typeof raw.relationships === "object" && !Array.isArray(raw.relationships)) {
    for (const [npc, standing] of Object.entries(raw.relationships)) {
      const npcName = String(npc || "").trim();
      const status = String(standing || "").trim();
      if (npcName && status) {
        relationships[npcName] = status;
      }
    }
  }

  const rawArc = typeof raw.storyArc === "string" ? raw.storyArc.trim().toLowerCase() : "";
  const storyArc = VALID_STORY_ARCS.has(rawArc) ? rawArc : computeStoryPhase(turnCount);

  const majorChoice =
    typeof raw.majorChoice === "string" && raw.majorChoice.trim() ? raw.majorChoice.trim() : null;
  const gameOverReason =
    isGameOver && typeof raw.gameOverReason === "string" && raw.gameOverReason.trim()
      ? raw.gameOverReason.trim()
      : isGameOver
        ? "Your journey has ended"
        : null;

  return {
    narration,
    choices,
    statChanges,
    itemsFound: toStringArray(raw.itemsFound),
    itemsUsed: toStringArray(raw.itemsUsed),
    achievements: toStringArray(raw.achievements),
    majorChoice,
    relationships,
    storyArc,
    isGameOver,
    gameOverReason,
  };
}

function shouldRetryWithoutJsonMode(err) {
  const status = err?.status;
  const msg = String(err?.message || "").toLowerCase();
  return (
    status === 400 &&
    (msg.includes("response_format") ||
      msg.includes("json_validate_failed") ||
      msg.includes("json mode") ||
      msg.includes("structured") ||
      msg.includes("unsupported"))
  );
}

async function requestCompletion(candidate, messages, useJsonMode) {
  const client = getClient(candidate);
  const payload = {
    model: candidate.model,
    messages,
    temperature: 0.8,
    max_tokens: 2048,
    ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
  };

  const completion = await client.chat.completions.create(payload);
  const content = completion?.choices?.[0]?.message?.content;
  if (!content || !content.trim()) {
    throw new Error(`Empty completion from ${candidate.providerName} (${candidate.model}).`);
  }
  return content;
}

async function callProvidersWithFailover(messages, turnCount) {
  const candidates = getConfiguredCandidates();
  if (candidates.length === 0) {
    throw new Error("No valid AI API keys configured.");
  }

  let lastError = null;
  const unavailableModels = new Set();

  for (const candidate of candidates) {
    const modelKey = `${candidate.providerId}::${candidate.model}`;
    if (unavailableModels.has(modelKey)) {
      continue;
    }

    try {
      console.log(
        `📡 Calling ${candidate.providerName} (${candidate.model}, Key #${candidate.keyIndex})...`
      );

      let content;
      try {
        content = await requestCompletion(candidate, messages, candidate.supportsJsonMode);
      } catch (err) {
        if (candidate.supportsJsonMode && shouldRetryWithoutJsonMode(err)) {
          console.warn(
            `⚠️ ${candidate.providerName} rejected response_format json_object; retrying plain JSON prompt...`
          );
          content = await requestCompletion(candidate, messages, false);
        } else {
          throw err;
        }
      }

      const parsed = extractJsonObject(content);
      const normalized = normalizeStoryResponse(parsed, turnCount);
      console.log(
        `✅ ${candidate.providerName} (${candidate.model}, Key #${candidate.keyIndex}) succeeded.`
      );
      return {
        ...normalized,
        responseId: `${candidate.providerId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        provider: candidate.providerId,
        model: candidate.model,
      };
    } catch (err) {
      console.warn(
        `⚠️ ${candidate.providerName} (${candidate.model}, Key #${candidate.keyIndex}) failed: ${err.message}`
      );
      if (err?.status === 404) {
        unavailableModels.add(modelKey);
      }
      lastError = err;
    }
  }

  throw new Error(`All configured AI providers/keys failed. Last error: ${lastError?.message || "Unknown error"}`);
}

function buildMessages(gameState, playerAction, turnCount) {
  const {
    theme,
    characterName = "Adventurer",
    storyHistory = [],
    characterStats,
    inventory = [],
    majorChoices = [],
    relationships = {},
    achievements = [],
    storyArc = "beginning",
  } = gameState;

  const instructions = getSystemPrompt(theme, turnCount);
  const messages = [
    {
      role: "system",
      content: `${instructions}\n\nCRITICAL: Respond with a single valid JSON object matching the schema ONLY (no markdown prose outside JSON).`,
    },
  ];

  // Keep a bounded sliding window of recent history to respect free-tier TPM limits
  if (storyHistory.length > 0) {
    const recentStart = Math.max(0, storyHistory.length - MAX_HISTORY_TURNS);
    const selectedPairs = [];
    let charBudget = MAX_HISTORY_CHARS;

    for (let idx = storyHistory.length - 1; idx >= recentStart; idx--) {
      const entry = storyHistory[idx];
      const userText =
        idx === 0
          ? "START ADVENTURE"
          : `PLAYER ACTION: "${storyHistory[idx - 1]?.playerAction || "Continue"}"`;
      const assistantText = JSON.stringify({
        narration: entry.narration,
        choices: entry.choices || [],
      });

      const pairChars = userText.length + assistantText.length;
      if (selectedPairs.length > 0 && charBudget - pairChars < 0) {
        break;
      }
      charBudget -= pairChars;
      selectedPairs.unshift(
        { role: "user", content: userText },
        { role: "assistant", content: assistantText }
      );
    }

    messages.push(...selectedPairs);
  }

  const statsStr = `HP:${characterStats.health}/${characterStats.maxHealth || 100} MP:${characterStats.mana}/${characterStats.maxMana || 50} STR:${characterStats.strength} INT:${characterStats.intelligence} CHA:${characterStats.charisma} LVL:${characterStats.level || 1} XP:${characterStats.experience || 0}`;
  const invStr = inventory.length > 0 ? inventory.join(", ") : "empty";
  const relEntries = Object.entries(relationships).slice(-8);
  const relStr = relEntries.length > 0 ? relEntries.map(([k, v]) => `${k}: ${v}`).join(", ") : "none";
  const recentMajor = majorChoices.slice(-6);
  const majorStr = recentMajor.length > 0 ? recentMajor.join(" | ") : "none";
  const achStr = achievements.slice(-6).join(", ") || "none";

  const contextBlock = [
    `Protagonist: ${characterName}`,
    `Turn: ${turnCount}/475 | Arc: ${storyArc}`,
    `Stats: ${statsStr}`,
    `Inventory: ${invStr}`,
    `Relationships: ${relStr}`,
    `Major Choices: ${majorStr}`,
    `Achievements: ${achStr}`,
  ].join("\n");

  if (playerAction) {
    messages.push({
      role: "user",
      content: `PLAYER ACTION: "${playerAction}"\n${contextBlock}\n\nContinue the story with meaningful consequences in JSON.`,
    });
  } else {
    messages.push({
      role: "user",
      content: `START ADVENTURE\n${contextBlock}\n\nBegin an engaging opening scene with meaningful choices in JSON.`,
    });
  }

  return messages;
}

export async function generateStory(gameState, playerAction, nextTurnCount = gameState.turnCount) {
  const candidates = getConfiguredCandidates();

  if (candidates.length === 0) {
    console.log(`🎮 Resolving turn ${nextTurnCount} via local Mock Mode.`);
    await new Promise((resolve) => setTimeout(resolve, 600));
    return generateMockResponse(gameState, playerAction, nextTurnCount);
  }

  const messages = buildMessages(gameState, playerAction, nextTurnCount);
  return callProvidersWithFailover(messages, nextTurnCount);
}

/**
 * Get system prompt based on theme with progression tracking
 */
function getSystemPrompt(theme, turnCount = 0) {
  const themeDescriptions = {
    "medieval-fantasy": "a classic medieval fantasy world with knights, dragons, magic, and ancient kingdoms",
    "sci-fi-space": "a futuristic sci-fi universe with space travel, alien civilizations, advanced technology, and cosmic mysteries",
    "horror-gothic": "a dark gothic horror setting with supernatural creatures, cursed lands, mysterious fog, and terrifying encounters",
    "cyberpunk": "a cyberpunk dystopia with megacorporations, hackers, cybernetic enhancements, and neon-lit streets",
    "post-apocalyptic": "a post-apocalyptic wasteland with mutants, survivors, scarce resources, and the struggle for survival",
    "steampunk": "a steampunk Victorian era with steam-powered machines, airships, inventors, and industrial revolution aesthetics",
  };

  const themeDesc = themeDescriptions[theme] || themeDescriptions["medieval-fantasy"];
  const progressPercent = Math.min(100, (turnCount / 475) * 100);
  const storyPhase = computeStoryPhase(turnCount);

  const phaseGuidanceMap = {
    beginning: "Establish setting, introduce key NPCs, create initial hooks and mysteries.",
    rising: "Escalate stakes, reveal consequences of early choices, deepen NPC relationships.",
    climax: "Build toward major confrontations where past choices create advantages or setbacks.",
    resolution: "Resolve major plot threads and show cumulative consequences of past choices.",
    ending: "Deliver a satisfying conclusion reflecting the character's cumulative journey.",
  };

  return `You are a master Dungeon Master running a choice-driven RPG in ${themeDesc}.

GAME PROGRESS: ${Math.floor(progressPercent)}% (Turn ${turnCount}/475) | Phase: ${storyPhase.toUpperCase()}
PHASE FOCUS: ${phaseGuidanceMap[storyPhase]}

RULES:
- Write 2-3 vivid, concrete paragraphs showing immediate consequences and callbacks to past choices/relationships.
- Provide 3-4 distinct choices reflecting different traits (brave/cautious, kind/ruthless, clever/direct) with real trade-offs.
- Award +10-30 experience for accomplishments; +1 strength/intelligence/charisma only for exceptional feats; use negative health/mana for damage/spells.
- Early game over is allowed on fatal/permanent failure or final victory: set isGameOver: true, gameOverReason, and choices: [].
- Inventory: list newly gained items in itemsFound and consumed items (exact existing name) in itemsUsed.

JSON SCHEMA (return ONLY this JSON object):
{
  "narration": "Vivid scene text...",
  "choices": ["Choice 1", "Choice 2", "Choice 3"],
  "statChanges": { "health": 0, "mana": 0, "strength": 0, "intelligence": 0, "charisma": 0, "experience": 0 },
  "itemsFound": [],
  "itemsUsed": [],
  "achievements": [],
  "majorChoice": null,
  "relationships": {},
  "storyArc": "beginning|rising|climax|resolution|ending",
  "isGameOver": false,
  "gameOverReason": null
}`;
}

export default { generateStory, getAIProviderStatus };

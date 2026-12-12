const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
const REQUEST_TIMEOUT_MS = 60000;

async function request(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers: { 'Content-Type': 'application/json', ...options.headers },
      signal: controller.signal,
      ...options,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Request timed out. The server may still be waking up.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const gameAPI = {
  checkHealth: () => request('/health'),
  getThemes: () => request('/api/game/themes'),
  startGame: (theme, characterName, characterClass, maxTurns) =>
    request('/api/game/start', {
      method: 'POST',
      body: JSON.stringify({ theme, characterName, characterClass, maxTurns }),
    }),
  sendAction: (sessionId, action) =>
    request('/api/game/action', {
      method: 'POST',
      body: JSON.stringify({ sessionId, action }),
    }),
  restoreGame: (snapshot) =>
    request('/api/game/restore', {
      method: 'POST',
      body: JSON.stringify(snapshot),
    }),
  getGameState: (sessionId) => request(`/api/game/state/${sessionId}`),
};

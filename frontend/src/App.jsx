import React, { useState, useEffect, useRef } from 'react';
import ThemeSelector from './components/ThemeSelector';
import CharacterStats from './components/CharacterStats';
import ChoiceButtons from './components/ChoiceButtons';
import { gameAPI } from './services/api';
import './styles/App.css';

const STORAGE_KEY = 'dungeonMasterSession';

function App() {
  const [themes, setThemes] = useState([]);
  const [themesLoading, setThemesLoading] = useState(true);
  const [characterName, setCharacterName] = useState('');
  const [session, setSession] = useState(null);
  const [savedSessionId, setSavedSessionId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [lastAction, setLastAction] = useState(null);
  const [error, setError] = useState(null);
  const [notices, setNotices] = useState({ achievements: [], stats: null, items: null });

  const timersRef = useRef({});

  const clearTimers = () => {
    Object.values(timersRef.current).forEach(clearTimeout);
    timersRef.current = {};
  };

  const flashNotice = (key, value, durationMs) => {
    if (timersRef.current[key]) clearTimeout(timersRef.current[key]);
    setNotices((prev) => ({ ...prev, [key]: value }));
    timersRef.current[key] = setTimeout(() => {
      setNotices((prev) => ({ ...prev, [key]: key === 'achievements' ? [] : null }));
    }, durationMs);
  };

  const resetNotices = () => {
    clearTimers();
    setNotices({ achievements: [], stats: null, items: null });
    setLastAction(null);
  };

  useEffect(() => {
    gameAPI.checkHealth().catch(() => {});
    loadThemes();
    loadSavedSession();
    return clearTimers;
  }, []);

  const loadSavedSession = async () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved?.sessionId) {
        localStorage.removeItem(STORAGE_KEY);
        return;
      }
      const state = await gameAPI.getGameState(saved.sessionId);
      if (state) setSavedSessionId(saved.sessionId);
    } catch (err) {
      if (err.status === 404 || err instanceof SyntaxError) {
        localStorage.removeItem(STORAGE_KEY);
      }
    }
  };

  const loadThemes = async (retries = 2) => {
    setThemesLoading(true);
    setError(null);
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const data = await gameAPI.getThemes();
        setThemes(Array.isArray(data) ? data : []);
        setThemesLoading(false);
        return;
      } catch (err) {
        if (attempt < retries && (!err.status || err.status >= 500)) {
          await new Promise((r) => setTimeout(r, 2500));
          continue;
        }
        setError('Failed to reach the backend server. Please wait a moment and retry.');
        setThemesLoading(false);
      }
    }
  };

  const handleResumeSession = async () => {
    if (!savedSessionId || loading) return;
    try {
      setLoading(true);
      setError(null);
      resetNotices();
      const state = await gameAPI.getGameState(savedSessionId);
      setCharacterName(state.characterName || 'Adventurer');
      setSession({ ...state, sessionId: savedSessionId });
    } catch (err) {
      if (err.status === 404) {
        localStorage.removeItem(STORAGE_KEY);
        setSavedSessionId(null);
        setError('Saved session expired on server. Please start a new adventure.');
      } else {
        setError(err.message || 'Failed to resume game.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSelectTheme = async (themeId) => {
    if (loading) return;
    try {
      setLoading(true);
      setError(null);
      resetNotices();

      const finalName = characterName.trim() || 'Adventurer';
      const data = await gameAPI.startGame(themeId, finalName);

      setCharacterName(data.characterName || finalName);
      setSession({
        sessionId: data.sessionId,
        theme: themeId,
        characterName: data.characterName || finalName,
        characterStats: data.characterStats,
        inventory: data.inventory || [],
        turnCount: data.turnCount || 0,
        achievements: data.achievements || [],
        storyArc: data.storyArc || 'beginning',
        isGameOver: Boolean(data.isGameOver),
        gameOverReason: data.gameOverReason || null,
        storyHistory: [{ narration: data.narration || '', choices: data.choices || [], playerAction: null }],
      });

      localStorage.setItem(STORAGE_KEY, JSON.stringify({ sessionId: data.sessionId, timestamp: Date.now() }));
    } catch (err) {
      setError(err.message || 'Failed to start game. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleChoice = async (choice) => {
    if (loading || !session || session.isGameOver) return;
    try {
      setLoading(true);
      setError(null);
      resetNotices();
      setLastAction(choice);

      const data = await gameAPI.sendAction(session.sessionId, choice);
      const unlocked = data.newAchievements || [];

      setSession((prev) => {
        const history = prev.storyHistory.map((entry, idx) =>
          idx === prev.storyHistory.length - 1 ? { ...entry, playerAction: choice } : entry
        );
        history.push({ narration: data.narration || '', choices: data.choices || [], playerAction: null });
        return {
          ...prev,
          characterStats: data.characterStats,
          inventory: data.inventory || [],
          turnCount: data.turnCount || 0,
          storyArc: data.storyArc || prev.storyArc,
          isGameOver: Boolean(data.isGameOver),
          gameOverReason: data.gameOverReason || null,
          achievements: Array.from(new Set([...(prev.achievements || []), ...unlocked])),
          storyHistory: history,
        };
      });

      localStorage.setItem(STORAGE_KEY, JSON.stringify({ sessionId: session.sessionId, timestamp: Date.now() }));

      if (unlocked.length > 0) flashNotice('achievements', unlocked, 5000);
      if (data.statChanges && Object.values(data.statChanges).some((v) => v !== 0)) {
        flashNotice('stats', data.statChanges, 3000);
      }
      if (data.itemsFound?.length || data.itemsUsed?.length) {
        flashNotice('items', { found: data.itemsFound || [], used: data.itemsUsed || [] }, 4000);
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.message || 'Failed to process action. Please try again.');
    } finally {
      setLastAction(null);
      setLoading(false);
    }
  };

  const handleNewGame = () => {
    resetNotices();
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
    setSavedSessionId(null);
    setError(null);
  };

  const currentEntry = session?.storyHistory?.[session.storyHistory.length - 1];
  const currentNarration = currentEntry?.narration || '';
  const currentChoices = currentEntry?.choices || [];
  const isGameEnding = (session?.turnCount || 0) >= 450;

  return (
    <div className="app">
      {error && (
        <div className="error-banner">
          <span>{error}</span>
          {!session && themes.length === 0 && !themesLoading && (
            <button className="retry-button" onClick={() => loadThemes()}>
              Retry
            </button>
          )}
          <button onClick={() => setError(null)} aria-label="Dismiss error">✕</button>
        </div>
      )}

      {!session ? (
        <ThemeSelector
          themes={themes}
          themesLoading={themesLoading}
          onSelectTheme={handleSelectTheme}
          onRetryThemes={() => loadThemes()}
          loading={loading}
          characterName={characterName}
          setCharacterName={setCharacterName}
          hasSavedSession={!!savedSessionId}
          onResumeSession={handleResumeSession}
        />
      ) : (
        <div className="game-container">
          <div className="game-header">
            <h1>🎲 AI Dungeon Master</h1>
            <button className="new-game-button" onClick={handleNewGame}>
              New Game
            </button>
          </div>

          <div className="progress-container">
            <div className="progress-info">
              <span>📊 Turn {session.turnCount}/475 ({Math.floor((session.turnCount / 475) * 100)}%)</span>
              <span>📖 {session.storyArc.toUpperCase()}</span>
              <span>🏆 {session.achievements.length} Achievements</span>
            </div>
            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{ width: `${Math.min(100, (session.turnCount / 475) * 100)}%` }}
              />
            </div>
            {isGameEnding && (
              <div className="ending-warning">⚠️ Story approaching conclusion...</div>
            )}
          </div>

          {notices.achievements.length > 0 && (
            <div className="achievement-notification">
              🏆 Achievement Unlocked: {notices.achievements.join(', ')}
            </div>
          )}

          <div className="game-layout">
            <div className="main-content">
              <div className="story-display">
                {currentNarration && (
                  <div className={`narration ${loading ? 'narration-loading' : ''}`}>
                    {currentNarration
                      .split('\n')
                      .filter((p) => p.trim() !== '')
                      .map((paragraph, index) => (
                        <p key={index}>{paragraph}</p>
                      ))}
                  </div>
                )}

                {lastAction && loading && (
                  <div className="pending-action">
                    <span className="action-tag">YOUR ACTION</span>
                    <span className="action-text">"{lastAction}"</span>
                  </div>
                )}

                {loading && (
                  <div className="story-loading-inline">
                    <div className="spinner-small"></div>
                    <span>The Dungeon Master is writing the next chapter...</span>
                  </div>
                )}
              </div>

              {notices.stats && (
                <div className="stat-changes-notification">
                  {Object.entries(notices.stats).map(([stat, change]) =>
                    change !== 0 ? (
                      <div key={stat} className={change > 0 ? 'stat-gain' : 'stat-loss'}>
                        {stat}: {change > 0 ? '+' : ''}{change}
                      </div>
                    ) : null
                  )}
                </div>
              )}

              {notices.items && (
                <div className="item-changes-notification">
                  {notices.items.found.length > 0 && (
                    <div className="items-found">
                      {notices.items.found.map((item, idx) => (
                        <div key={`found-${idx}`} className="item-found">✨ Found: {item}</div>
                      ))}
                    </div>
                  )}
                  {notices.items.used.length > 0 && (
                    <div className="items-used">
                      {notices.items.used.map((item, idx) => (
                        <div key={`used-${idx}`} className="item-used">📦 Used: {item}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!loading && currentChoices.length > 0 && !session.isGameOver && (
                <ChoiceButtons choices={currentChoices} onChoice={handleChoice} disabled={loading} />
              )}

              {session.isGameOver && (
                <div className="game-over-container">
                  <div className="game-over-badge">
                    {session.characterStats?.health <= 0 ? '💀' : '🎭'} GAME OVER
                  </div>
                  <div className="game-over-reason">
                    {session.gameOverReason || 'Your journey has ended'}
                  </div>
                  <div className="game-over-stats">
                    <h3>📊 Final Statistics</h3>
                    <p>🎯 Turns Survived: {session.turnCount}</p>
                    <p>⭐ Level Reached: {session.characterStats?.level || 1}</p>
                    <p>🏆 Achievements: {session.achievements.length}</p>
                    <p>📖 Story Phase: {session.storyArc}</p>
                  </div>
                  <button className="new-game-button-large" onClick={handleNewGame}>
                    Start New Adventure
                  </button>
                </div>
              )}
            </div>

            <div className="sidebar">
              {session.characterStats && (
                <CharacterStats
                  stats={session.characterStats}
                  inventory={session.inventory}
                  characterName={session.characterName}
                />
              )}
            </div>
          </div>

          {session.storyHistory.length > 1 && (
            <div className="game-history">
              <h3>📜 Story History</h3>
              <div className="history-entries">
                {session.storyHistory.slice(0, -1).map((entry, index) => (
                  <div key={index} className="history-entry">
                    <div className="history-narration">{entry.narration}</div>
                    {entry.playerAction && (
                      <div className="history-action">
                        <strong>You chose:</strong> {entry.playerAction}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default App;

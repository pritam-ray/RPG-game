import React, { useState, useEffect, useRef } from 'react';
import ThemeSelector from './components/ThemeSelector';
import CharacterStats from './components/CharacterStats';
import StoryDisplay from './components/StoryDisplay';
import ChoiceButtons from './components/ChoiceButtons';
import GameHistory from './components/GameHistory';
import { gameAPI } from './services/api';
import './styles/App.css';

function App() {
  const [gameState, setGameState] = useState('theme-selection'); // theme-selection, playing
  const [themes, setThemes] = useState([]);
  const [themesLoading, setThemesLoading] = useState(true);
  const [selectedTheme, setSelectedTheme] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [characterName, setCharacterName] = useState('');
  const [characterStats, setCharacterStats] = useState(null);
  const [inventory, setInventory] = useState([]);
  const [currentNarration, setCurrentNarration] = useState('');
  const [currentChoices, setCurrentChoices] = useState([]);
  const [storyHistory, setStoryHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [statChanges, setStatChanges] = useState(null);
  const [itemChanges, setItemChanges] = useState(null);
  const [turnCount, setTurnCount] = useState(0);
  const [achievements, setAchievements] = useState([]);
  const [newAchievements, setNewAchievements] = useState([]);
  const [storyArc, setStoryArc] = useState('beginning');
  const [isGameEnding, setIsGameEnding] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  const [gameOverReason, setGameOverReason] = useState(null);
  const [savedSessionId, setSavedSessionId] = useState(null);
  const [lastAction, setLastAction] = useState(null);

  const timersRef = useRef({ achievements: null, stats: null, items: null });

  const clearNotificationTimers = () => {
    Object.keys(timersRef.current).forEach((key) => {
      if (timersRef.current[key]) {
        clearTimeout(timersRef.current[key]);
        timersRef.current[key] = null;
      }
    });
  };

  useEffect(() => {
    gameAPI.checkHealth().catch((err) => {
      console.warn('Backend wake-up call initiated/pending:', err.message);
    });

    loadThemes();
    loadSavedSession();

    return () => clearNotificationTimers();
  }, []);

  const loadSavedSession = async () => {
    try {
      const savedSession = localStorage.getItem('dungeonMasterSession');
      if (!savedSession) return;

      const session = JSON.parse(savedSession);
      if (!session?.sessionId) {
        localStorage.removeItem('dungeonMasterSession');
        return;
      }

      try {
        const state = await gameAPI.getGameState(session.sessionId);
        if (state) {
          setSavedSessionId(session.sessionId);
        }
      } catch (err) {
        if (err.response?.status === 404) {
          console.warn('Saved session expired on server. Clearing from storage.');
          localStorage.removeItem('dungeonMasterSession');
        } else {
          console.warn('Could not verify saved session yet:', err.message);
        }
      }
    } catch (err) {
      console.error('Failed to parse saved session:', err);
      localStorage.removeItem('dungeonMasterSession');
    }
  };

  const handleResumeSession = async () => {
    if (!savedSessionId || loading) return;
    try {
      setLoading(true);
      setError(null);
      clearNotificationTimers();
      setStatChanges(null);
      setItemChanges(null);
      setNewAchievements([]);
      setLastAction(null);

      const state = await gameAPI.getGameState(savedSessionId);

      setSessionId(savedSessionId);
      setSelectedTheme(state.theme);
      setCharacterName(state.characterName || 'Adventurer');
      setCharacterStats(state.characterStats);
      setInventory(state.inventory || []);
      setTurnCount(state.turnCount || 0);
      setAchievements(state.achievements || []);
      setStoryArc(state.storyArc || 'beginning');
      setIsGameEnding(state.isGameEnding || false);
      setIsGameOver(state.isGameOver || false);
      setGameOverReason(state.gameOverReason || null);
      setStoryHistory(state.storyHistory || []);

      if (state.storyHistory && state.storyHistory.length > 0) {
        const lastEntry = state.storyHistory[state.storyHistory.length - 1];
        setCurrentNarration(lastEntry.narration || '');
        setCurrentChoices(lastEntry.choices || []);
      }

      setGameState('playing');
      setLoading(false);
    } catch (err) {
      if (err.response?.status === 404) {
        localStorage.removeItem('dungeonMasterSession');
        setSavedSessionId(null);
        setError('Saved session expired on server. Please start a new adventure.');
      } else {
        setError(err.response?.data?.error || 'Failed to resume game. Please try again.');
      }
      setLoading(false);
      console.error(err);
    }
  };

  const loadThemes = async (retries = 2) => {
    setThemesLoading(true);
    setError(null);
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const themesData = await gameAPI.getThemes();
        setThemes(Array.isArray(themesData) ? themesData : []);
        setThemesLoading(false);
        return;
      } catch (err) {
        const status = err.response?.status;
        const isTransient = !status || status >= 500;
        if (attempt < retries && isTransient) {
          await new Promise((resolve) => setTimeout(resolve, 2500));
          continue;
        }
        setError('Failed to reach the backend server. Please wait a moment and retry.');
        setThemesLoading(false);
      }
    }
  };

  const handleSelectTheme = async (themeId) => {
    if (loading) return;
    try {
      setLoading(true);
      setError(null);
      setSelectedTheme(themeId);
      clearNotificationTimers();

      const finalName = characterName.trim() || 'Adventurer';
      const response = await gameAPI.startGame(themeId, finalName);

      setSessionId(response.sessionId);
      setCharacterName(response.characterName || finalName);
      setCurrentNarration(response.narration || '');
      setCurrentChoices(response.choices || []);
      setCharacterStats(response.characterStats);
      setInventory(response.inventory || []);
      setTurnCount(response.turnCount || 0);
      setAchievements(response.achievements || []);
      setStoryArc(response.storyArc || 'beginning');
      setIsGameEnding(response.isGameEnding || false);
      setIsGameOver(response.isGameOver || false);
      setGameOverReason(response.gameOverReason || null);
      setStoryHistory([{
        narration: response.narration || '',
        choices: response.choices || [],
        playerAction: null,
      }]);

      localStorage.setItem('dungeonMasterSession', JSON.stringify({
        sessionId: response.sessionId,
        responseId: response.responseId,
        timestamp: Date.now()
      }));

      setGameState('playing');
      setLoading(false);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to start game. Please try again.');
      setLoading(false);
      console.error(err);
    }
  };

  const handleChoice = async (choice) => {
    if (loading || isGameOver) return;
    try {
      setLoading(true);
      setError(null);
      clearNotificationTimers();
      setStatChanges(null);
      setItemChanges(null);
      setLastAction(choice);

      const response = await gameAPI.sendAction(sessionId, choice);

      setStoryHistory((prev) => {
        const updated = prev.map((entry, idx) =>
          idx === prev.length - 1 ? { ...entry, playerAction: choice } : entry
        );
        updated.push({
          narration: response.narration || '',
          choices: response.choices || [],
          playerAction: null,
        });
        return updated;
      });

      setCurrentNarration(response.narration || '');
      setCurrentChoices(response.choices || []);
      setCharacterStats(response.characterStats);
      setInventory(response.inventory || []);
      setTurnCount(response.turnCount || 0);
      setStoryArc(response.storyArc || 'beginning');
      setIsGameEnding(response.isGameEnding || false);
      setIsGameOver(response.isGameOver || false);
      setGameOverReason(response.gameOverReason || null);

      const savedSession = localStorage.getItem('dungeonMasterSession');
      if (savedSession) {
        const session = JSON.parse(savedSession);
        session.responseId = response.responseId;
        session.timestamp = Date.now();
        localStorage.setItem('dungeonMasterSession', JSON.stringify(session));
      }

      if (response.achievements && response.achievements.length > 0) {
        setAchievements((prev) => Array.from(new Set([...prev, ...response.achievements])));
      }

      if (response.newAchievements && response.newAchievements.length > 0) {
        setNewAchievements(response.newAchievements);
        timersRef.current.achievements = setTimeout(() => setNewAchievements([]), 5000);
      }

      if (response.statChanges && Object.values(response.statChanges).some((v) => v !== 0)) {
        setStatChanges(response.statChanges);
        timersRef.current.stats = setTimeout(() => setStatChanges(null), 3000);
      }

      const hasItemChanges =
        (response.itemsFound && response.itemsFound.length > 0) ||
        (response.itemsUsed && response.itemsUsed.length > 0);

      if (hasItemChanges) {
        setItemChanges({
          found: response.itemsFound || [],
          used: response.itemsUsed || []
        });
        timersRef.current.items = setTimeout(() => setItemChanges(null), 4000);
      }

      setLastAction(null);
      setLoading(false);

      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to process action. Please try again.');
      setLastAction(null);
      setLoading(false);
      console.error(err);
    }
  };

  const handleNewGame = () => {
    clearNotificationTimers();
    localStorage.removeItem('dungeonMasterSession');

    setGameState('theme-selection');
    setSessionId(null);
    setSelectedTheme(null);
    setCurrentNarration('');
    setCurrentChoices([]);
    setCharacterStats(null);
    setInventory([]);
    setStoryHistory([]);
    setError(null);
    setStatChanges(null);
    setItemChanges(null);
    setTurnCount(0);
    setAchievements([]);
    setNewAchievements([]);
    setStoryArc('beginning');
    setIsGameEnding(false);
    setIsGameOver(false);
    setGameOverReason(null);
    setSavedSessionId(null);
    setLastAction(null);
  };

  return (
    <div className="app">
      {error && (
        <div className="error-banner">
          <span>{error}</span>
          {gameState === 'theme-selection' && themes.length === 0 && !themesLoading && (
            <button className="retry-button" onClick={() => loadThemes()}>
              Retry
            </button>
          )}
          <button onClick={() => setError(null)} aria-label="Dismiss error">✕</button>
        </div>
      )}

      {gameState === 'theme-selection' && (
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
      )}

      {gameState === 'playing' && (
        <div className="game-container">
          <div className="game-header">
            <h1>🎲 AI Dungeon Master</h1>
            <button className="new-game-button" onClick={handleNewGame}>
              New Game
            </button>
          </div>

          <div className="progress-container">
            <div className="progress-info">
              <span>📊 Turn {turnCount}/475 ({Math.floor((turnCount / 475) * 100)}%)</span>
              <span>📖 {storyArc.toUpperCase()}</span>
              <span>🏆 {achievements.length} Achievements</span>
            </div>
            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{ width: `${Math.min(100, (turnCount / 475) * 100)}%` }}
              />
            </div>
            {isGameEnding && (
              <div className="ending-warning">
                ⚠️ Story approaching conclusion...
              </div>
            )}
          </div>

          {newAchievements && newAchievements.length > 0 && (
            <div className="achievement-notification">
              🏆 Achievement Unlocked: {newAchievements.join(', ')}
            </div>
          )}

          <div className="game-layout">
            <div className="main-content">
              <StoryDisplay narration={currentNarration} loading={loading} lastAction={lastAction} />

              {statChanges && (
                <div className="stat-changes-notification">
                  {Object.entries(statChanges).map(([stat, change]) => {
                    if (change !== 0) {
                      return (
                        <div key={stat} className={change > 0 ? 'stat-gain' : 'stat-loss'}>
                          {stat}: {change > 0 ? '+' : ''}{change}
                        </div>
                      );
                    }
                    return null;
                  })}
                </div>
              )}

              {itemChanges && (
                <div className="item-changes-notification">
                  {itemChanges.found.length > 0 && (
                    <div className="items-found">
                      {itemChanges.found.map((item, index) => (
                        <div key={`found-${index}`} className="item-found">
                          ✨ Found: {item}
                        </div>
                      ))}
                    </div>
                  )}
                  {itemChanges.used.length > 0 && (
                    <div className="items-used">
                      {itemChanges.used.map((item, index) => (
                        <div key={`used-${index}`} className="item-used">
                          📦 Used: {item}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!loading && currentChoices.length > 0 && !isGameOver && (
                <ChoiceButtons
                  choices={currentChoices}
                  onChoice={handleChoice}
                  disabled={loading}
                />
              )}

              {isGameOver && (
                <div className="game-over-container">
                  <div className="game-over-badge">
                    {characterStats && characterStats.health <= 0 ? '💀' : '🎭'} GAME OVER
                  </div>
                  <div className="game-over-reason">
                    {gameOverReason || 'Your journey has ended'}
                  </div>
                  <div className="game-over-stats">
                    <h3>📊 Final Statistics</h3>
                    <p>🎯 Turns Survived: {turnCount}</p>
                    <p>⭐ Level Reached: {characterStats?.level || 1}</p>
                    <p>🏆 Achievements: {achievements.length}</p>
                    <p>📖 Story Phase: {storyArc}</p>
                  </div>
                  <button className="new-game-button-large" onClick={handleNewGame}>
                    Start New Adventure
                  </button>
                </div>
              )}
            </div>

            <div className="sidebar">
              {characterStats && (
                <CharacterStats
                  stats={characterStats}
                  inventory={inventory}
                  characterName={characterName}
                />
              )}
            </div>
          </div>

          {storyHistory.length > 1 && (
            <GameHistory history={storyHistory} />
          )}
        </div>
      )}
    </div>
  );
}

export default App;

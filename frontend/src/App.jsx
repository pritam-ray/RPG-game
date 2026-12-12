import React, { useState, useEffect, useRef } from 'react';
import ThemeSelector from './components/ThemeSelector';
import CharacterStats from './components/CharacterStats';
import ChoiceButtons from './components/ChoiceButtons';
import { BrandDieIcon, ChevronIcon, ThemeIcon, TrophyIcon } from './components/Icons';
import { WORLD_ART } from './assets/worldArt';
import { gameAPI } from './services/api';
import './styles/App.css';

const STORAGE_KEY = 'dungeonMasterSession';

function formatLabel(value) {
  if (!value) return 'Beginning';
  return String(value)
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function persistSave(nextSession) {
  if (!nextSession) return;
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      sessionId: nextSession.sessionId,
      snapshot: nextSession,
      timestamp: Date.now(),
    })
  );
}

function App() {
  const [themes, setThemes] = useState([]);
  const [themesLoading, setThemesLoading] = useState(true);
  const [wakingBackend, setWakingBackend] = useState(false);
  const [characterName, setCharacterName] = useState('');
  const [characterClass, setCharacterClass] = useState('adventurer');
  const [maxTurns, setMaxTurns] = useState(75);
  const [session, setSession] = useState(null);
  const [savedSessionId, setSavedSessionId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [lastAction, setLastAction] = useState(null);
  const [error, setError] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [dynamicImgState, setDynamicImgState] = useState({ url: null, loaded: false, failed: false });
  const [notices, setNotices] = useState({ achievements: [], stats: null, items: null, dice: null });

  const timersRef = useRef({});
  const sceneTopRef = useRef(null);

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
    setNotices({ achievements: [], stats: null, items: null, dice: null });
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
      if (saved.snapshot?.storyHistory?.length > 0) {
        setSavedSessionId(saved.sessionId);
      }
      const state = await gameAPI.getGameState(saved.sessionId);
      if (state) setSavedSessionId(saved.sessionId);
    } catch (err) {
      if (err instanceof SyntaxError) {
        localStorage.removeItem(STORAGE_KEY);
        return;
      }
      const raw = localStorage.getItem(STORAGE_KEY);
      const hasSnapshot = raw && JSON.parse(raw)?.snapshot?.storyHistory?.length > 0;
      if (err.status === 404 && !hasSnapshot) {
        localStorage.removeItem(STORAGE_KEY);
        setSavedSessionId(null);
      }
    }
  };

  const loadThemes = async (retries = 2) => {
    setThemesLoading(true);
    setWakingBackend(false);
    setError(null);
    const wakeTimer = setTimeout(() => setWakingBackend(true), 3500);

    try {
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
          setError('Failed to reach the backend server. Wait a moment and retry.');
          setThemesLoading(false);
        }
      }
    } finally {
      clearTimeout(wakeTimer);
      setWakingBackend(false);
    }
  };

  const handleResumeSession = async () => {
    if (!savedSessionId || loading) return;
    try {
      setLoading(true);
      setError(null);
      resetNotices();

      let state;
      try {
        state = await gameAPI.getGameState(savedSessionId);
      } catch (err) {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
        if (err.status === 404 && saved?.snapshot) {
          state = await gameAPI.restoreGame(saved.snapshot);
        } else {
          throw err;
        }
      }

      setCharacterName(state.characterName || 'Adventurer');
      const restored = { ...state, sessionId: state.sessionId || savedSessionId };
      setSession(restored);
      persistSave(restored);
      setHistoryOpen(false);
      setConfirmReset(false);
    } catch (err) {
      if (err.status === 404 || err.status === 400) {
        localStorage.removeItem(STORAGE_KEY);
        setSavedSessionId(null);
        setError('Saved adventure could not be restored. Start a new one below.');
      } else {
        setError(err.message || 'Could not resume your saved adventure.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDiscardSave = () => {
    localStorage.removeItem(STORAGE_KEY);
    setSavedSessionId(null);
  };

  const handleExportSave = () => {
    if (!session) return;
    const slug = (session.characterName || 'adventurer').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug}-${session.theme}-turn${session.turnCount}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSave = async (file) => {
    if (loading) return;
    try {
      setLoading(true);
      setError(null);
      resetNotices();
      const text = await file.text();
      const parsed = JSON.parse(text);
      const restored = await gameAPI.restoreGame(parsed);
      setCharacterName(restored.characterName || 'Adventurer');
      setSession(restored);
      persistSave(restored);
      setHistoryOpen(false);
      setConfirmReset(false);
    } catch (err) {
      setError(err instanceof SyntaxError ? 'Selected file is not valid JSON.' : err.message || 'Could not import save file.');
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
      const data = await gameAPI.startGame(themeId, finalName, characterClass, maxTurns);

      const nextSession = {
        sessionId: data.sessionId,
        theme: themeId,
        characterName: data.characterName || finalName,
        characterClass: data.characterClass || formatLabel(characterClass),
        maxTurns: data.maxTurns || maxTurns,
        characterStats: data.characterStats,
        inventory: data.inventory || [],
        relationships: data.relationships || {},
        majorChoices: data.majorChoices || [],
        turnCount: data.turnCount || 0,
        achievements: data.achievements || [],
        storyArc: data.storyArc || 'beginning',
        isGameOver: Boolean(data.isGameOver),
        gameOverReason: data.gameOverReason || null,
        storyHistory: [{
          narration: data.narration || '',
          scenePrompt: data.scenePrompt || null,
          imageUrl: data.imageUrl || null,
          choices: data.choices || [],
          playerAction: null,
        }],
      };

      setCharacterName(nextSession.characterName);
      setSession(nextSession);
      persistSave(nextSession);
      setHistoryOpen(false);
      setConfirmReset(false);
    } catch (err) {
      setError(err.message || 'Failed to start adventure. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleChoice = async (choice) => {
    if (loading || !session || session.isGameOver) return false;
    try {
      setLoading(true);
      setError(null);
      setConfirmReset(false);
      resetNotices();
      setLastAction(choice);

      let data;
      try {
        data = await gameAPI.sendAction(session.sessionId, choice);
      } catch (err) {
        if (err.status === 404) {
          // Transparently restore session on server restart (e.g. Render spin-down)
          await gameAPI.restoreGame(session);
          data = await gameAPI.sendAction(session.sessionId, choice);
        } else {
          throw err;
        }
      }

      const unlocked = data.newAchievements || [];
      const history = session.storyHistory.map((entry, idx) =>
        idx === session.storyHistory.length - 1 ? { ...entry, playerAction: choice } : entry
      );
      history.push({
        narration: data.narration || '',
        scenePrompt: data.scenePrompt || null,
        imageUrl: data.imageUrl || null,
        choices: data.choices || [],
        playerAction: null,
      });

      const nextSession = {
        ...session,
        characterStats: data.characterStats,
        inventory: data.inventory || [],
        relationships: data.relationships || session.relationships || {},
        majorChoices: data.majorChoices || session.majorChoices || [],
        turnCount: data.turnCount || 0,
        maxTurns: data.maxTurns || session.maxTurns || 75,
        storyArc: data.storyArc || session.storyArc,
        isGameOver: Boolean(data.isGameOver),
        gameOverReason: data.gameOverReason || null,
        achievements: Array.from(new Set([...(session.achievements || []), ...unlocked])),
        storyHistory: history,
      };

      setSession(nextSession);
      persistSave(nextSession);

      if (unlocked.length > 0) flashNotice('achievements', unlocked, 5000);
      if (data.diceRoll) flashNotice('dice', data.diceRoll, 5000);
      if (data.statChanges && Object.values(data.statChanges).some((v) => v !== 0)) {
        flashNotice('stats', data.statChanges, 4500);
      }
      if (data.itemsFound?.length || data.itemsUsed?.length) {
        flashNotice('items', { found: data.itemsFound || [], used: data.itemsUsed || [] }, 4500);
      }

      const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      sceneTopRef.current?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
      return true;
    } catch (err) {
      setError(err.message || 'Action failed. Try again.');
      return false;
    } finally {
      setLastAction(null);
      setLoading(false);
    }
  };

  const handleUseItem = (item) => {
    handleChoice(`Use ${item}`);
  };

  const handleNewGame = () => {
    if (session && session.turnCount > 0 && !session.isGameOver && !confirmReset) {
      setConfirmReset(true);
      timersRef.current.confirmReset = setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    resetNotices();
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
    setSavedSessionId(null);
    setConfirmReset(false);
    setHistoryOpen(false);
    setError(null);
  };

  const currentEntry = session?.storyHistory?.[session.storyHistory.length - 1];
  const currentNarration = currentEntry?.narration || '';
  const currentChoices = currentEntry?.choices || [];
  const currentImageUrl = currentEntry?.imageUrl || null;
  const fallbackWorldArt = WORLD_ART[session?.theme] || WORLD_ART['medieval-fantasy'];

  useEffect(() => {
    setDynamicImgState({ url: currentImageUrl, loaded: false, failed: false });
  }, [currentImageUrl]);
  const earlierTurns = session?.storyHistory?.slice(0, -1) || [];
  const sessionMaxTurns = session?.maxTurns || 75;
  const isGameEnding = (session?.turnCount || 0) >= Math.floor(sessionMaxTurns * 0.95);
  const activeThemeName =
    themes.find((t) => t.id === session?.theme)?.name || formatLabel(session?.theme);
  const progressPct = Math.min(100, ((session?.turnCount || 0) / sessionMaxTurns) * 100);

  return (
    <div className="app" data-theme={session?.theme || 'default'}>
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          {!session && themes.length === 0 && !themesLoading && (
            <button type="button" className="retry-button" onClick={() => loadThemes()}>
              Retry
            </button>
          )}
          <button type="button" className="dismiss-button" onClick={() => setError(null)} aria-label="Dismiss error">
            ×
          </button>
        </div>
      )}

      {!session ? (
        <ThemeSelector
          themes={themes}
          themesLoading={themesLoading}
          wakingBackend={wakingBackend}
          onSelectTheme={handleSelectTheme}
          onRetryThemes={() => loadThemes()}
          loading={loading}
          characterName={characterName}
          setCharacterName={setCharacterName}
          characterClass={characterClass}
          setCharacterClass={setCharacterClass}
          maxTurns={maxTurns}
          setMaxTurns={setMaxTurns}
          hasSavedSession={!!savedSessionId}
          onResumeSession={handleResumeSession}
          onDiscardSave={handleDiscardSave}
          onImportSave={handleImportSave}
        />
      ) : (
        <div className="game-container">
          <header className="game-header">
            <div className="header-left">
              <span className="header-brand">
                <BrandDieIcon size={20} />
              </span>
              <div>
                <div className="header-title-row">
                  <h1>AI Dungeon Master</h1>
                  <span className="world-badge">
                    <ThemeIcon themeId={session.theme} />
                    <span>{activeThemeName}</span>
                  </span>
                </div>
                <p className="header-meta tabular">
                  Turn {session.turnCount} of {sessionMaxTurns} · {formatLabel(session.storyArc)}
                  {isGameEnding ? ' · Final Chapter' : ''}
                </p>
              </div>
            </div>

            <div className="header-actions">
              <button type="button" className="ghost-button" onClick={handleExportSave} disabled={loading}>
                Export Save
              </button>
              {confirmReset ? (
                <>
                  <button type="button" className="danger-button" onClick={handleNewGame}>
                    Confirm Reset
                  </button>
                  <button type="button" className="ghost-button" onClick={() => setConfirmReset(false)}>
                    Keep Playing
                  </button>
                </>
              ) : (
                <button type="button" className="ghost-button" onClick={handleNewGame}>
                  New Adventure
                </button>
              )}
            </div>

            <div className="header-progress-track" aria-hidden="true">
              <div className="header-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </header>

          {notices.achievements.length > 0 && (
            <div className="achievement-toast" role="status" aria-live="polite">
              <TrophyIcon />
              <span>Milestone unlocked: {notices.achievements.join(', ')}</span>
            </div>
          )}

          <div className="game-layout">
            <main className="chronicle-column" ref={sceneTopRef}>
              {earlierTurns.length > 0 && (
                <section className="chronicle-drawer" aria-label="Earlier turns">
                  <button
                    type="button"
                    className="chronicle-toggle"
                    aria-expanded={historyOpen}
                    onClick={() => setHistoryOpen((open) => !open)}
                  >
                    <span>Earlier turns ({earlierTurns.length})</span>
                    <ChevronIcon open={historyOpen} />
                  </button>

                  {historyOpen && (
                    <div className="chronicle-entries">
                      {earlierTurns.map((entry, idx) => (
                        <article key={idx} className="chronicle-entry">
                          <p className="chronicle-narration">{entry.narration}</p>
                          {entry.playerAction && (
                            <p className="chronicle-action">You chose: {entry.playerAction}</p>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              <section className="scene-panel" aria-label="Current scene">
                <figure className="scene-visual">
                  <img
                    src={fallbackWorldArt}
                    alt={`${activeThemeName} backdrop`}
                    className="scene-img scene-img-base"
                  />
                  {currentImageUrl && !dynamicImgState.failed && (
                    <img
                      key={currentImageUrl}
                      src={currentImageUrl}
                      alt={currentEntry?.scenePrompt || `${activeThemeName} scene`}
                      className={`scene-img scene-img-dynamic ${dynamicImgState.loaded ? 'is-visible' : ''}`}
                      onLoad={() => setDynamicImgState({ url: currentImageUrl, loaded: true, failed: false })}
                      onError={() => setDynamicImgState({ url: currentImageUrl, loaded: false, failed: true })}
                    />
                  )}
                  <div className="scene-visual-scrim" aria-hidden="true" />
                  {currentImageUrl && !dynamicImgState.loaded && !dynamicImgState.failed && (
                    <span className="scene-painting-pill" aria-live="polite">
                      Illustrating scene...
                    </span>
                  )}
                </figure>

                <div className="scene-body">
                {currentNarration && (
                  <div className={`narration ${loading ? 'narration-loading' : ''}`}>
                    {currentNarration
                      .split('\n')
                      .filter((p) => p.trim() !== '')
                      .map((paragraph, idx) => (
                        <p key={idx}>{paragraph}</p>
                      ))}
                  </div>
                )}

                {lastAction && loading && (
                  <div className="pending-action" aria-live="polite">
                    <span className="pending-label">Your action</span>
                    <span className="pending-text">"{lastAction}"</span>
                  </div>
                )}

                {loading && (
                  <div className="story-loading-inline" aria-live="polite">
                    <span className="spinner-small" aria-hidden="true" />
                    <span>Weaving the next scene...</span>
                  </div>
                )}

                {(notices.dice || notices.stats || notices.items) && (
                  <div className="turn-deltas" aria-live="polite">
                    {notices.dice && (
                      <span className="delta-chip delta-dice tabular">
                        d20: {notices.dice.roll}
                        {notices.dice.modifier > 0 ? `+${notices.dice.modifier}` : ''} ({notices.dice.stat.slice(0, 3).toUpperCase()}) · {notices.dice.label}
                      </span>
                    )}

                    {notices.stats &&
                      Object.entries(notices.stats).map(([stat, change]) =>
                        change !== 0 ? (
                          <span
                            key={stat}
                            className={`delta-chip tabular ${change > 0 ? 'delta-gain' : 'delta-loss'}`}
                          >
                            {formatLabel(stat)} {change > 0 ? `+${change}` : change}
                          </span>
                        ) : null
                      )}

                    {notices.items?.found?.map((item, idx) => (
                      <span key={`found-${idx}`} className="delta-chip delta-item-found">
                        + {item}
                      </span>
                    ))}

                    {notices.items?.used?.map((item, idx) => (
                      <span key={`used-${idx}`} className="delta-chip delta-item-used">
                        − {item}
                      </span>
                    ))}
                  </div>
                )}
                </div>
              </section>

              {!loading && currentChoices.length > 0 && !session.isGameOver && (
                <ChoiceButtons choices={currentChoices} onChoice={handleChoice} disabled={loading} />
              )}

              {session.isGameOver && (
                <section className="game-over-panel" aria-label="Adventure complete">
                  <h2>{session.characterStats?.health <= 0 ? 'Fallen in the Realm' : 'Chronicle Complete'}</h2>
                  <p className="game-over-reason">{session.gameOverReason || 'Your journey has ended.'}</p>

                  <dl className="game-over-summary">
                    <div>
                      <dt>Turns</dt>
                      <dd className="tabular">{session.turnCount}</dd>
                    </div>
                    <div>
                      <dt>Level</dt>
                      <dd className="tabular">{session.characterStats?.level || 1}</dd>
                    </div>
                    <div>
                      <dt>Milestones</dt>
                      <dd className="tabular">{session.achievements.length}</dd>
                    </div>
                    <div>
                      <dt>Final Arc</dt>
                      <dd>{formatLabel(session.storyArc)}</dd>
                    </div>
                  </dl>

                  <button type="button" className="primary-button" onClick={handleNewGame}>
                    Start New Adventure
                  </button>
                </section>
              )}
            </main>

            {session.characterStats && (
              <CharacterStats
                stats={session.characterStats}
                inventory={session.inventory}
                characterName={session.characterName}
                characterClass={session.characterClass}
                achievements={session.achievements}
                relationships={session.relationships}
                onUseItem={handleUseItem}
                disabled={loading}
                isGameOver={session.isGameOver}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

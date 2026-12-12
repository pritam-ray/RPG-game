import React from 'react';
import { BrandDieIcon, QuillIcon, ThemeIcon } from './Icons';

function ThemeSelector({
  themes,
  themesLoading,
  onSelectTheme,
  onRetryThemes,
  loading,
  characterName,
  setCharacterName,
  hasSavedSession,
  onResumeSession,
  onDiscardSave
}) {
  return (
    <main className="theme-selector">
      <header className="theme-header">
        <div className="theme-title-row">
          <span className="brand-mark">
            <BrandDieIcon size={24} />
          </span>
          <h1>AI Dungeon Master</h1>
        </div>
        <p>Name your protagonist, pick a world, and shape an evolving chronicle across every choice.</p>
      </header>

      <section className="setup-bar" aria-label="Character setup">
        <div className="name-field">
          <label htmlFor="character-name">Protagonist name</label>
          <div className="name-input-wrapper">
            <span className="input-icon">
              <QuillIcon />
            </span>
            <input
              id="character-name"
              type="text"
              className="character-name-input"
              placeholder="Adventurer"
              value={characterName}
              onChange={(e) => setCharacterName(e.target.value)}
              disabled={loading}
              maxLength={25}
              autoComplete="off"
            />
          </div>
        </div>

        {hasSavedSession && (
          <div className="resume-strip">
            <div className="resume-meta">
              <strong>Saved adventure ready</strong>
              <span>Pick up right where you left off</span>
            </div>
            <div className="resume-actions">
              <button type="button" className="resume-button" onClick={onResumeSession} disabled={loading}>
                Resume
              </button>
              <button
                type="button"
                className="discard-button"
                onClick={onDiscardSave}
                disabled={loading}
                aria-label="Discard saved adventure"
                title="Discard saved adventure"
              >
                ×
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="worlds-section" aria-label="Choose a world">
        <div className="section-head">
          <h2>Choose a world</h2>
          {loading && (
            <span className="status-pill" aria-live="polite">
              Forging opening scene...
            </span>
          )}
        </div>

        {themesLoading ? (
          <div className="empty-state" aria-live="polite">Loading worlds...</div>
        ) : themes.length === 0 ? (
          <div className="empty-state">
            <p>Unable to reach the game server right now.</p>
            {onRetryThemes && (
              <button type="button" className="primary-button" onClick={onRetryThemes}>
                Retry Connection
              </button>
            )}
          </div>
        ) : (
          <div className="themes-grid">
            {themes.map((theme) => (
              <button
                type="button"
                key={theme.id}
                data-theme={theme.id}
                className="theme-card"
                onClick={() => onSelectTheme(theme.id)}
                disabled={loading}
              >
                <div className="theme-card-top">
                  <span className="theme-emblem">
                    <ThemeIcon themeId={theme.id} />
                  </span>
                  <h3>{theme.name}</h3>
                </div>
                <p>{theme.description}</p>
              </button>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export default ThemeSelector;

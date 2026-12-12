import React, { useRef } from 'react';
import { BrandDieIcon, QuillIcon, ThemeIcon } from './Icons';
import { WORLD_ART } from '../assets/worldArt';

const CLASS_OPTIONS = [
  { id: 'adventurer', label: 'Adventurer', hint: 'Balanced' },
  { id: 'vanguard', label: 'Vanguard', hint: '+STR / HP' },
  { id: 'arcanist', label: 'Arcanist', hint: '+INT / MP' },
  { id: 'envoy', label: 'Envoy', hint: '+CHA' },
];

const LENGTH_OPTIONS = [
  { turns: 25, label: 'Short (25)' },
  { turns: 75, label: 'Standard (75)' },
  { turns: 450, label: 'Epic (450)' },
];

function ThemeSelector({
  themes,
  themesLoading,
  wakingBackend,
  onSelectTheme,
  onRetryThemes,
  loading,
  characterName,
  setCharacterName,
  characterClass,
  setCharacterClass,
  maxTurns,
  setMaxTurns,
  hasSavedSession,
  onResumeSession,
  onDiscardSave,
  onImportSave,
}) {
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportSave(file);
      e.target.value = '';
    }
  };

  return (
    <main className="theme-selector">
      <header className="theme-header">
        <div className="theme-title-row">
          <span className="brand-mark">
            <BrandDieIcon size={24} />
          </span>
          <h1>AI Dungeon Master</h1>
        </div>
        <p>Name your protagonist, choose an archetype and campaign length, then step into a world.</p>
      </header>

      <section className="setup-panel" aria-label="Character setup">
        <div className="setup-row">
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

          <div className="setup-actions">
            {hasSavedSession && (
              <div className="resume-strip">
                <div className="resume-meta">
                  <strong>Saved adventure ready</strong>
                  <span>Pick up where you left off</span>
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

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              hidden
            />
            <button
              type="button"
              className="ghost-button"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
            >
              Import Save (.json)
            </button>
          </div>
        </div>

        <div className="setup-options">
          <div className="option-group" role="group" aria-label="Archetype">
            <span className="option-label">Archetype</span>
            <div className="pill-group">
              {CLASS_OPTIONS.map((cls) => (
                <button
                  type="button"
                  key={cls.id}
                  className="pill-option"
                  aria-pressed={characterClass === cls.id}
                  onClick={() => setCharacterClass(cls.id)}
                  disabled={loading}
                >
                  <span>{cls.label}</span>
                  <span className="pill-hint">{cls.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="option-group" role="group" aria-label="Campaign length">
            <span className="option-label">Campaign pace</span>
            <div className="pill-group">
              {LENGTH_OPTIONS.map((opt) => (
                <button
                  type="button"
                  key={opt.turns}
                  className="pill-option"
                  aria-pressed={maxTurns === opt.turns}
                  onClick={() => setMaxTurns(opt.turns)}
                  disabled={loading}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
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
          <div className="empty-state" aria-live="polite">
            {wakingBackend
              ? 'Waking free-tier backend (first load can take 30–60s)...'
              : 'Loading worlds...'}
          </div>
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
                <div className="theme-art-wrap">
                  {WORLD_ART[theme.id] && (
                    <img
                      src={WORLD_ART[theme.id]}
                      alt={`${theme.name} landscape`}
                      className="theme-art"
                    />
                  )}
                </div>
                <div className="theme-card-body">
                  <div className="theme-card-top">
                    <span className="theme-emblem">
                      <ThemeIcon themeId={theme.id} />
                    </span>
                    <h3>{theme.name}</h3>
                  </div>
                  <p>{theme.description}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export default ThemeSelector;

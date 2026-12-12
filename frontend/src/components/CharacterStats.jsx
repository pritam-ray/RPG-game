import React from 'react';
import { BagIcon, HeartIcon, SparkIcon, TrophyIcon, UsersIcon } from './Icons';

function CharacterStats({
  stats,
  inventory,
  characterName,
  characterClass,
  achievements,
  relationships,
  onUseItem,
  disabled,
  isGameOver,
}) {
  const maxHealth = stats.maxHealth || 100;
  const maxMana = stats.maxMana || 50;
  const healthPct = Math.min(100, Math.max(0, (stats.health / maxHealth) * 100));
  const manaPct = Math.min(100, Math.max(0, (stats.mana / maxMana) * 100));
  const level = stats.level || 1;
  const xpTarget = level * 100;
  const xpPct = Math.min(100, Math.max(0, ((stats.experience || 0) / xpTarget) * 100));
  const relationshipList = Object.entries(relationships || {});

  const healthColor = healthPct > 65 ? '#4ade80' : healthPct > 30 ? '#f59e0b' : '#f87171';

  return (
    <aside className="character-stats" aria-label="Character sheet">
      <div className="sheet-section sheet-identity">
        <div className="identity-row">
          <div>
            <h2>{characterName || 'Adventurer'}</h2>
            {characterClass && <span className="class-label">{characterClass}</span>}
          </div>
          <span className="level-pill">Level {level}</span>
        </div>
        <div className="xp-row">
          <div className="xp-meta">
            <span>Experience</span>
            <span className="tabular">{stats.experience || 0} / {xpTarget}</span>
          </div>
          <div className="meter-track thin">
            <div className="meter-fill xp-fill" style={{ width: `${xpPct}%` }} />
          </div>
        </div>
      </div>

      <div className="sheet-section sheet-vitals">
        <div className="vital-row">
          <div className="vital-label">
            <HeartIcon />
            <span>Health</span>
            <span className="vital-value tabular">{stats.health} / {maxHealth}</span>
          </div>
          <div className="meter-track">
            <div className="meter-fill" style={{ width: `${healthPct}%`, backgroundColor: healthColor }} />
          </div>
        </div>

        <div className="vital-row">
          <div className="vital-label">
            <SparkIcon />
            <span>Mana</span>
            <span className="vital-value tabular">{stats.mana} / {maxMana}</span>
          </div>
          <div className="meter-track">
            <div className="meter-fill mana-fill" style={{ width: `${manaPct}%` }} />
          </div>
        </div>
      </div>

      <div className="sheet-section sheet-attributes">
        <div className="attr-cell">
          <span className="attr-name">Strength</span>
          <span className="attr-val tabular">{stats.strength}</span>
        </div>
        <div className="attr-cell">
          <span className="attr-name">Intellect</span>
          <span className="attr-val tabular">{stats.intelligence}</span>
        </div>
        <div className="attr-cell">
          <span className="attr-name">Charisma</span>
          <span className="attr-val tabular">{stats.charisma}</span>
        </div>
      </div>

      <div className="sheet-section">
        <div className="sheet-heading-row">
          <h3 className="sheet-heading">
            <BagIcon />
            <span>Inventory ({inventory?.length || 0})</span>
          </h3>
          {inventory?.length > 0 && !isGameOver && (
            <span className="sheet-subhint">Click to use</span>
          )}
        </div>
        {inventory && inventory.length > 0 ? (
          <div className="tag-list">
            {inventory.map((item, idx) => (
              <button
                type="button"
                key={`${item}-${idx}`}
                className="tag-item tag-action"
                onClick={() => onUseItem?.(item)}
                disabled={disabled || isGameOver}
                title={`Use ${item}`}
              >
                {item}
              </button>
            ))}
          </div>
        ) : (
          <p className="sheet-empty">Your pack is empty.</p>
        )}
      </div>

      {relationshipList.length > 0 && (
        <div className="sheet-section">
          <h3 className="sheet-heading">
            <UsersIcon />
            <span>Relationships</span>
          </h3>
          <ul className="relationship-list">
            {relationshipList.map(([npc, standing]) => (
              <li key={npc} className="relationship-row">
                <span className="npc-name">{npc}</span>
                <span className={`standing-pill standing-${String(standing).toLowerCase()}`}>
                  {standing}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {achievements && achievements.length > 0 && (
        <div className="sheet-section">
          <h3 className="sheet-heading">
            <TrophyIcon />
            <span>Milestones ({achievements.length})</span>
          </h3>
          <ul className="tag-list">
            {achievements.map((ach, idx) => (
              <li key={`${ach}-${idx}`} className="tag-item milestone-item">{ach}</li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}

export default CharacterStats;

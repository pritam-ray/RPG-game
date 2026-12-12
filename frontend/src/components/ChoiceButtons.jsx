import React, { useEffect, useRef, useState } from 'react';

function ChoiceButtons({ choices, onChoice, disabled }) {
  const [customAction, setCustomAction] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (disabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;

      const num = Number(e.key);
      if (num >= 1 && num <= choices.length) {
        e.preventDefault();
        onChoice(choices[num - 1]);
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [choices, onChoice, disabled]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = customAction.trim();
    if (!trimmed || disabled) return;
    const succeeded = await onChoice(trimmed);
    if (succeeded) {
      setCustomAction('');
    }
  };

  return (
    <section className="choice-buttons" aria-label="Available choices">
      <div className="choices-header">
        <h2>What do you do?</h2>
        <span className="shortcut-hint">Keys 1–{choices.length} or C for custom</span>
      </div>

      <div className="choices-grid">
        {choices.map((choice, index) => (
          <button
            type="button"
            key={index}
            className="choice-button"
            onClick={() => onChoice(choice)}
            disabled={disabled}
          >
            <kbd className="choice-key tabular">{index + 1}</kbd>
            <span className="choice-text">{choice}</span>
          </button>
        ))}
      </div>

      <form className="custom-action-form" onSubmit={handleSubmit}>
        <label htmlFor="custom-action-input" className="visually-hidden">
          Describe a custom action
        </label>
        <input
          ref={inputRef}
          id="custom-action-input"
          type="text"
          className="custom-input"
          placeholder="Or write your own action..."
          value={customAction}
          onChange={(e) => setCustomAction(e.target.value)}
          maxLength={500}
          disabled={disabled}
        />
        {customAction.length > 350 && (
          <span className="char-count tabular">{customAction.length}/500</span>
        )}
        <button
          type="submit"
          className="submit-custom"
          disabled={disabled || !customAction.trim()}
        >
          Act
        </button>
      </form>
    </section>
  );
}

export default ChoiceButtons;

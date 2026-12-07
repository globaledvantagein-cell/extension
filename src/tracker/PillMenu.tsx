import React, { useEffect, useRef, useState } from 'react';

export interface PillMenuItem<TValue extends string> {
  value: TValue;
  label: string;
  /** Colours the pill and the item, e.g. 'ok', 'warn', 'accent', 'error'. */
  tone?: string;
  count?: number;
}

interface PillMenuProps<TValue extends string> {
  items: PillMenuItem<TValue>[];
  value: TValue | '';
  onChange: (value: TValue) => void;
  /** Shown on the button instead of the chosen item's label (e.g. "Set status"). */
  placeholder?: string;
  className?: string;
  ariaLabel: string;
}

/** A small pill that opens a list: replaces native dropdowns, closes on a click outside or Escape. */
export function PillMenu<TValue extends string>({ items, value, onChange, placeholder, className = '', ariaLabel }: PillMenuProps<TValue>) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen) return undefined;
    const handlePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => event.key === 'Escape' && setIsOpen(false);
    document.addEventListener('pointerdown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);
  const current = items.find((item) => item.value === value);
  return (
    <div className={`pill-menu ${className}`} ref={rootRef}>
      <button
        type="button"
        className="pill"
        data-tone={current?.tone}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        onClick={() => setIsOpen(!isOpen)}
      >
        {placeholder ?? current?.label ?? ''}
        <span className="caret" aria-hidden="true">▾</span>
      </button>
      {isOpen && (
        <ul className="menu" role="listbox">
          {items.map((item) => (
            <li key={item.value}>
              <button
                type="button"
                role="option"
                aria-selected={item.value === value}
                data-tone={item.tone}
                onClick={() => {
                  setIsOpen(false);
                  if (item.value !== value) onChange(item.value);
                }}
              >
                <span className="dot" aria-hidden="true" />
                {item.label}
                {item.count !== undefined && <span className="menu-count">{item.count}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

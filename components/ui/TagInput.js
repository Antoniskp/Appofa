'use client';

import { useState, useEffect, useRef, useId, useCallback } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';

// Debounce delay for server-side search (ms)
const SEARCH_DEBOUNCE_MS = 300;

/**
 * Lightweight tag input with autocomplete and comma-separated tag creation.
 *
 * @param {string[]} value - Current array of tags
 * @param {Function} onChange - Called with updated tag array
 * @param {string[]} [suggestions=[]] - Autocomplete suggestions
 * @param {Function} [onSearch] - Called with search query string for dynamic suggestions
 * @param {string} [label] - Field label
 * @param {string} [placeholder='Add tag…'] - Input placeholder
 * @param {string} [helpText] - Help text shown below the input
 */
export default function TagInput({
  value = [],
  onChange,
  suggestions = [],
  onSearch,
  label,
  placeholder = 'Add tag\u2026',
  helpText = 'Separate tags with commas.',
}) {
  const [inputValue, setInputValue] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef(null);
  const inputId = useId();
  const listboxId = useId();
  const debounceRef = useRef(null);

  // Debounced server-side search when onSearch is provided
  const debouncedSearch = useCallback(
    (query) => {
      if (!onSearch) return;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        onSearch(query);
      }, SEARCH_DEBOUNCE_MS);
    },
    [onSearch]
  );

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  // Filter suggestions: match input text, exclude already-added tags
  const filtered = suggestions.filter(
    (s) =>
      s.toLowerCase().includes(inputValue.toLowerCase()) &&
      !value.some((t) => t.toLowerCase() === s.toLowerCase())
  );

  const commitTags = (rawTags) => {
    const seen = new Set(value.map((tag) => tag.toLowerCase()));
    const additions = [];
    for (const raw of rawTags) {
      const tag = raw.trim().replace(/\s+/g, ' ');
      const key = tag.toLowerCase();
      if (!tag || seen.has(key)) continue;
      seen.add(key);
      additions.push(tag);
    }
    if (additions.length > 0) onChange([...value, ...additions]);
  };

  const removeTag = (index) => {
    onChange(value.filter((_, i) => i !== index));
  };

  const handleKeyDown = (e) => {
    if (e.nativeEvent.isComposing) return;
    // Backspace with empty input removes the last tag
    if (e.key === 'Backspace' && !inputValue && value.length > 0) {
      onChange(value.slice(0, -1));
      return;
    }

    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (activeIndex >= 0 && filtered[activeIndex]) {
        commitTags([filtered[activeIndex]]);
      } else if (inputValue) {
        commitTags([inputValue]);
      }
      setInputValue('');
      setShowDropdown(false);
      setActiveIndex(-1);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, -1));
      return;
    }

    if (e.key === 'Escape') {
      setShowDropdown(false);
      setActiveIndex(-1);
    }
  };

  const handleChange = (e) => {
    const val = e.target.value;
    if (val.includes(',')) {
      // Commit everything before the last comma as separate tags
      const parts = val.split(',');
      commitTags(parts.slice(0, -1));
      const remaining = parts[parts.length - 1];
      setInputValue(remaining);
      debouncedSearch(remaining.trim());
    } else {
      setInputValue(val);
      debouncedSearch(val.trim());
    }
    setShowDropdown(true);
    setActiveIndex(-1);
  };

  const handleSuggestionMouseDown = (suggestion) => {
    commitTags([suggestion]);
    setInputValue('');
    setShowDropdown(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  };

  return (
    <div className="mb-4">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-gray-700 mb-1">
          {label}
        </label>
      )}

      {/* Tag chips + text input */}
      <div
        role="group"
        className="relative flex flex-wrap gap-1.5 items-center px-3 py-2 border border-gray-300 rounded-md bg-white focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500 cursor-text min-h-[42px]"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((tag, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-100 text-blue-800 text-sm rounded-full"
          >
            {tag}
            <button
              type="button"
              onClick={() => removeTag(i)}
              className="hover:text-blue-600 focus:outline-none"
              aria-label={`Remove tag ${tag}`}
            >
              <XMarkIcon className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}

        <input
          id={inputId}
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            setShowDropdown(true);
            // Trigger an initial search to populate suggestions on focus
            if (onSearch && !inputValue) onSearch('');
          }}
          onBlur={() => {
            commitTags([inputValue]);
            setInputValue('');
            setShowDropdown(false);
            setActiveIndex(-1);
          }}
          className="flex-1 min-w-[120px] outline-none text-sm py-0.5 bg-transparent"
          placeholder={value.length === 0 ? placeholder : ''}
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={showDropdown && filtered.length > 0}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-describedby={helpText ? `${inputId}-help` : undefined}
          aria-activedescendant={
            activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
          }
        />

        {/* Autocomplete dropdown */}
        {showDropdown && filtered.length > 0 && (
          <ul
            id={listboxId}
            role="listbox"
            className="absolute left-0 right-0 top-full z-10 mt-1 bg-white border border-gray-300 rounded-md shadow-lg max-h-48 overflow-y-auto"
          >
            {filtered.map((s, i) => (
              <li
                key={s}
                id={`${listboxId}-opt-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSuggestionMouseDown(s);
                }}
                className={`px-3 py-2 cursor-pointer text-sm ${
                  i === activeIndex ? 'bg-blue-100 text-blue-900' : 'hover:bg-gray-100'
                }`}
              >
                {s}
              </li>
            ))}
          </ul>
        )}
      </div>

      {helpText && (
        <p id={`${inputId}-help`} className="mt-1 text-sm text-gray-500">{helpText}</p>
      )}
    </div>
  );
}

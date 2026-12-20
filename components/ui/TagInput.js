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
 * @param {Object} [mentions] - Optional profile choices, selected chips, labels and callbacks for @ entries
 * @param {boolean} [disabled] - Lock entries and removals during submission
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
  mentions,
  disabled = false,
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

  // The prefix changes the search source, never the stored tag name.
  const isMention = Boolean(mentions && inputValue.trimStart().startsWith('@'));
  const tagText = (text) => mentions ? text.trimStart().replace(/^#+/, '').trimStart() : text;
  const query = tagText(inputValue).toLowerCase();
  const filtered = isMention ? mentions.options : suggestions.filter(
    (s) => (!mentions || !tagText(s).startsWith('@')) &&
      tagText(s).toLowerCase().includes(query) &&
      !value.some((t) => tagText(t).toLowerCase() === tagText(s).toLowerCase())
  );

  const updateInput = (text) => {
    setInputValue(text);
    setActiveIndex(-1);
    const mention = mentions && text.trimStart().startsWith('@');
    mentions?.onQuery(mention ? text.trimStart().slice(1).trim() : '');
    if (mention) clearTimeout(debounceRef.current);
    else debouncedSearch(tagText(text).trim());
    setShowDropdown(!mentions || Boolean(text.trim()));
  };

  const resetInput = () => {
    setInputValue('');
    mentions?.onQuery('');
    setShowDropdown(false);
    setActiveIndex(-1);
  };

  useEffect(() => {
    if (activeIndex >= 0) {
      document.getElementById(`${listboxId}-opt-${activeIndex}`)?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [activeIndex, listboxId]);

  const commitTags = (rawTags) => {
    const seen = new Set(value.map((tag) => tagText(tag).toLowerCase()));
    const additions = [];
    for (const raw of rawTags) {
      const tag = tagText(raw).trim().replace(/\s+/g, ' ');
      const key = tag.toLowerCase();
      if (!tag || (mentions && tag.startsWith('@')) || seen.has(key)) continue;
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
    if (e.key === 'Backspace' && !inputValue) {
      if (mentions?.selected.length) mentions.onRemove(mentions.selected.at(-1));
      else if (value.length) onChange(value.slice(0, -1));
      return;
    }

    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (showDropdown && filtered[activeIndex]) {
        selectSuggestion(filtered[activeIndex]);
      } else if (!isMention) {
        commitTags([inputValue]);
        resetInput();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      setShowDropdown(true);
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
    const parts = e.target.value.split(',');
    const remaining = parts.pop();
    if (parts.length) commitTags(parts);
    updateInput(remaining);
  };

  const selectSuggestion = (suggestion) => {
    if (isMention) mentions.onAdd(suggestion);
    else commitTags([suggestion]);
    resetInput();
    inputRef.current?.focus();
  };

  const startEntry = (prefix) => {
    inputRef.current?.focus();
    updateInput(prefix);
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
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-sm rounded-full ${mentions ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'}`}
          >
            {mentions && !tag.startsWith('#') && '#'}{tag}
            <button
              type="button"
              disabled={disabled}
              onClick={() => removeTag(i)}
              className="hover:text-blue-600 focus:outline-none"
              aria-label={mentions ? mentions.removeLabel(tag) : `Remove tag ${tag}`}
            >
              <XMarkIcon className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}

        {mentions?.selected.map((item) => (
          <button type="button" key={item.key} disabled={disabled}
            aria-label={mentions.removeLabel('@' + item.name)}
            onClick={() => mentions.onRemove(item)}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm ${item.color}`}>
            @{item.name}
            <XMarkIcon aria-hidden="true" className="size-3.5" />
          </button>
        ))}

        <input
          disabled={disabled}
          id={inputId}
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (mentions && !inputValue) return;
            setShowDropdown(true);
            // Trigger an initial search to populate suggestions on focus
            if (onSearch && !inputValue) onSearch('');
          }}
          onBlur={() => {
            commitTags([inputValue]);
            resetInput();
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
                key={isMention ? s.key : s}
                id={`${listboxId}-opt-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectSuggestion(s)}
                className={`px-3 py-2 cursor-pointer text-sm ${
                  i === activeIndex ? 'bg-blue-100 text-blue-900' : 'hover:bg-gray-100'
                }`}
              >
                {isMention ? mentions.renderOption(s) : s}
              </li>
            ))}
          </ul>
        )}
      </div>

      {mentions && (
        <>
          {showDropdown && isMention && mentions.status && (
            <p role="status" className="mt-1 text-sm text-gray-600">{mentions.status}</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2 text-sm font-medium">
            <button type="button" disabled={disabled} onClick={() => startEntry('#')}
              className="rounded-md bg-purple-50 px-3 py-1.5 text-purple-800 hover:bg-purple-100">
              + # {mentions.tagLabel}
            </button>
            <button type="button" disabled={disabled} onClick={() => startEntry('@')}
              className="rounded-md bg-blue-50 px-3 py-1.5 text-blue-800 hover:bg-blue-100">
              + @ {mentions.profileLabel}
            </button>
          </div>
        </>
      )}

      {helpText && (
        <p id={`${inputId}-help`} className="mt-1 text-sm text-gray-500">{helpText}</p>
      )}
    </div>
  );
}

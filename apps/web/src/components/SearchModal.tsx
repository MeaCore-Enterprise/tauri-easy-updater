import { useEffect, useMemo, useRef, useState } from 'react';
import { searchDocs } from '../content/docsRegistry';
import type { SearchHit } from '../content/docsRegistry';
import { useApp } from '../context/AppContext';

export function SearchModal() {
  const { searchOpen, setSearchOpen, locale, t, navigate } = useApp();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const results = useMemo(() => searchDocs(query, locale), [query, locale]);

  useEffect(() => {
    if (searchOpen) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 10);
    }
  }, [searchOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, locale]);

  const openHit = (hit: SearchHit) => {
    setSearchOpen(false);
    const target = `/docs/${hit.slug}${hit.anchor ? `#${hit.anchor}` : ''}`;
    navigate(target);
  };

  useEffect(() => {
    if (!searchOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSearchOpen(false);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) =>
          results.length > 0 ? (prev - 1 + results.length) % results.length : 0,
        );
      } else if (event.key === 'Enter' && results[activeIndex]) {
        event.preventDefault();
        openHit(results[activeIndex]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!searchOpen) return null;

  return (
    <div
      className="search-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          setSearchOpen(false);
        }
      }}
    >
      <div
        className="search-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t.search.placeholder}
      >
        <div className="search-input-row">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            id="docs-search-input"
            type="search"
            className="search-input"
            placeholder={t.search.placeholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
          />
          <kbd className="kbd-hint">Esc</kbd>
        </div>

        <div className="search-results" role="listbox" aria-label={t.docs.allDocs}>
          {results.length === 0 ? (
            <div className="search-empty">{t.search.noResults}</div>
          ) : (
            results.map((hit, idx) => (
              <button
                key={`${hit.slug}-${hit.anchor ?? 'root'}-${idx}`}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`search-item${idx === activeIndex ? ' active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => openHit(hit)}
              >
                <div className="search-item-head">
                  <span className="search-item-title">{hit.title}</span>
                  <span className="search-item-cat">{hit.category}</span>
                </div>
                <span className="search-item-snippet">{hit.snippet}</span>
              </button>
            ))
          )}
        </div>

        <div className="search-footer">
          <span>{t.search.navigateHint}</span>
          <span>{t.search.selectHint}</span>
          <span>{t.search.closeHint}</span>
        </div>
      </div>
    </div>
  );
}

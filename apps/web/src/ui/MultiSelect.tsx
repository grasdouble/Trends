import type { KeyboardEvent, ReactNode } from 'react';
import { useId, useState } from 'react';

import { Cluster, FormField, Icon, Input } from '@grasdouble/lufa_design-system';

import styles from './MultiSelect.module.css';
import { Tag } from './Tag.tsx';

const MAX_VISIBLE_OPTIONS = 50;

export type MultiSelectProps = {
  label: string;
  description?: ReactNode;
  placeholder: string;
  options: readonly string[];
  selected: readonly string[];
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
  /** Shown when there is no option at all. */
  emptyText: string;
  /** Turns the search into a value to offer when no option equals it; an empty string offers nothing. */
  toCustomValue: (search: string) => string;
};

type Item = { value: string; label: string; isSelected: boolean };

/** Searchable multi-select, comparing values case-insensitively. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/129 */
export function MultiSelect(props: MultiSelectProps) {
  const { label, description, placeholder, options, selected, onAdd, onRemove, emptyText, toCustomValue } = props;
  const listId = useId();
  const [search, setSearch] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const query = search.trim().toLowerCase();
  const custom = toCustomValue(search);
  const customKey = custom.toLowerCase();
  const exactOption = options.find((option) => option.toLowerCase() === customKey);
  const partialMatches = options.filter((option) => option !== exactOption && option.toLowerCase().includes(query));
  const matches = exactOption === undefined ? partialMatches : [exactOption, ...partialMatches];
  const selectedValues = new Set(selected.map((value) => value.toLowerCase()));
  const items = matches.slice(0, MAX_VISIBLE_OPTIONS).map((value): Item => {
    return { value, label: value, isSelected: selectedValues.has(value.toLowerCase()) };
  });
  if (custom && !exactOption && !selectedValues.has(customKey)) {
    items.push({ value: custom, label: `Add “${custom}”`, isSelected: false });
  }
  const note =
    items.length === 0 ? getEmptyListText() : matches.length > MAX_VISIBLE_OPTIONS ? 'Type to see more' : null;

  function getEmptyListText(): string {
    if (selectedValues.has(customKey)) return 'Already added';
    return options.length === 0 ? emptyText : 'No match';
  }

  const close = () => {
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const toggle = (item: Item) => {
    if (item.isSelected) removeSelected(item.value);
    else onAdd(item.value);
    setSearch('');
    setActiveIndex(-1);
  };

  /** The selection may have been written in another case. */
  const removeSelected = (value: string) => {
    const match = selected.find((candidate) => candidate.toLowerCase() === value.toLowerCase());
    if (match !== undefined) onRemove(match);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setIsOpen(true);
      if (items.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const start = activeIndex === -1 && step === -1 ? 0 : activeIndex;
      setActiveIndex((start + step + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const item = items[activeIndex] ?? findImplicitItem(items, customKey);
      if (isOpen && item) toggle(item);
    } else if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      close();
    }
  };

  return (
    <div className={styles.multiSelect}>
      <FormField label={label} description={description}>
        <div className={styles.control}>
          <Input
            size="sm"
            className={styles.input}
            role="combobox"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={placeholder}
            aria-expanded={isOpen}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={isOpen && items[activeIndex] ? `${listId}-${activeIndex}` : undefined}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setIsOpen(true);
              setActiveIndex(-1);
            }}
            onClick={() => setIsOpen(true)}
            onKeyDown={handleKeyDown}
            onBlur={close}
          />
          {/* Pressing the list must not take the focus away from the input. */}
          <div className={styles.popup} hidden={!isOpen} onMouseDown={(event) => event.preventDefault()}>
            <ul id={listId} role="listbox" aria-label={label} aria-multiselectable="true" className={styles.list}>
              {isOpen &&
                items.map((item, index) => (
                  <li
                    key={item.label}
                    id={`${listId}-${index}`}
                    ref={index === activeIndex ? scrollIntoView : undefined}
                    role="option"
                    aria-selected={item.isSelected}
                    className={index === activeIndex ? `${styles.option} ${styles.active}` : styles.option}
                    onClick={() => toggle(item)}
                  >
                    {item.label}
                    {item.isSelected && <Icon name="check" size="xs" />}
                  </li>
                ))}
            </ul>
            {note && (
              <p role="status" className={styles.note}>
                {note}
              </p>
            )}
          </div>
        </div>
      </FormField>
      {selected.length > 0 && (
        <Cluster as="ul" spacing="compact" className={styles.selection} aria-label={`${label}: selection`}>
          {selected.map((value) => (
            <li key={value}>
              <Tag label={value} onRemove={() => onRemove(value)} />
            </li>
          ))}
        </Cluster>
      )}
    </div>
  );
}

/** Enter without a highlighted option adds the one spelled like the search, or the only one left. */
function findImplicitItem(items: readonly Item[], key: string): Item | undefined {
  if (key === '') return undefined;
  const item = items.find(({ value }) => value.toLowerCase() === key) ?? (items.length === 1 ? items[0] : undefined);
  return item?.isSelected ? undefined : item;
}

function scrollIntoView(element: HTMLElement | null) {
  element?.scrollIntoView({ block: 'nearest' });
}

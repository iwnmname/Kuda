import { useEffect, useRef, useState, type RefObject } from 'react';
import { api, type MapConfig, type PlaceDraft, type Point, type Suggestion } from './api';
import { suggestBranches } from './suggest';

type Props = {
  config?: MapConfig;
  center: RefObject<Point>;
  draft: PlaceDraft;
  onChange: (draft: PlaceDraft) => void;
  submitting: boolean;
};

export function PlaceSearch({ config, center, draft, onChange, submitting }: Props) {
  const enabled = config?.search;
  const browserKey = config?.browserSearch ? config.mapKey : '';
  const [focused, setFocused] = useState(false);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [index, setIndex] = useState(-1);
  const [status, setStatus] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const located = draft.latitude !== null;
  const query = enabled && focused && !located && !submitting ? draft.name.trim() : '';

  useEffect(() => {
    setItems([]);
    setStatus('');
    setIndex(-1);
    if (Array.from(query).length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus('Ищем в 2ГИС…');
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
        const results = browserKey
          ? await suggestBranches(browserKey, query, center.current, signal)
          : await api.suggest(query, center.current, signal);
        if (controller.signal.aborted) return;
        setItems(results);
        setStatus(results.length ? '' : 'Не нашли заведение. Уточните город или введите адрес вручную.');
      } catch {
        if (!controller.signal.aborted) setStatus('Подсказки недоступны. Можно ввести адрес вручную.');
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, center, browserKey]);

  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  function select(item: Suggestion) {
    onChange({ ...draft, ...item });
    setFocused(false);
  }

  let hint = 'Введите от трёх символов и выберите заведение из подсказок 2ГИС.';
  if (browserKey) hint = 'Когда вы введёте три символа, браузер отправит запрос и центр карты в 2ГИС.';
  if (!enabled || draft.address) hint = 'Сохраним в списке без отметки на карте.';
  if (located) hint = 'Место на карте 2ГИС';

  return <>
    <div className="field place-search">
      <label htmlFor="place-name"><span>Название заведения</span></label>
      <input id="place-name" autoFocus role="combobox" aria-autocomplete="list" autoComplete="off"
        aria-expanded={items.length > 0} aria-controls="suggestions"
        aria-activedescendant={index >= 0 ? 'branch-' + index : undefined}
        placeholder={enabled ? 'Название или город и название' : 'Например, Большекофе!'}
        value={draft.name} maxLength={60} readOnly={submitting} required
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onChange={event => {
          setFocused(true);
          onChange({ ...draft, name: event.target.value, address: located ? '' : draft.address, latitude: null, longitude: null, branchId: '' });
        }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape' && (items.length || status)) {
            event.preventDefault();
            setFocused(false);
          } else if (items.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault();
            setIndex(event.key === 'ArrowDown' ? (index + 1) % items.length : index <= 0 ? items.length - 1 : index - 1);
          } else if (event.key === 'Enter' && items[index]) {
            event.preventDefault();
            select(items[index]);
          }
        }} />
      <ul role="listbox" aria-label="Заведения 2ГИС" id="suggestions" ref={list} hidden={!items.length}>
        {items.map((item, i) => <li role="option" key={i} id={'branch-' + i} aria-selected={index === i}
          onMouseDown={event => event.preventDefault()} onClick={() => select(item)}>
          <strong>{item.name}</strong><small>{item.address}</small>
        </li>)}
      </ul>
      <small role="status">{status || hint}</small>
    </div>
    <label className="field"><span>Район или адрес</span>
      <input value={draft.address} maxLength={80} readOnly={submitting} required
        onChange={event => onChange({ ...draft, address: event.target.value, latitude: null, longitude: null, branchId: '' })} />
    </label>
  </>;
}

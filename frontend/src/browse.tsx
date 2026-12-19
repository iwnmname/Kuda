import { useMemo, useState, type RefObject } from 'react';
import { type Account, type Place, type Point, APIError, api, errorMessage } from './api';
import { Avatar } from './people';
import { PlacesMap, type Bounds } from './places-map';

type Props = {
  places: Place[];
  user?: Account;
  mapKey?: string;
  center: RefObject<Point>;
  contextual: boolean;
  onRefresh: () => void;
  loading: boolean;
  selection?: number;
};

function distance(place: Place, origin: Point) {
  if (place.latitude === null || place.longitude === null) return Infinity;
  const rad = Math.PI / 180;
  const a = Math.sin((place.latitude - origin.latitude) * rad / 2) ** 2 +
    Math.cos(origin.latitude * rad) * Math.cos(place.latitude * rad) *
    Math.sin((place.longitude - origin.longitude) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function CardActions({ place, user, refresh }: { place: Place; user: Account; refresh: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(place.comment);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function change(action: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await action(); setEditing(false); refresh(); }
    catch (e) { setError(errorMessage(e)); if (e instanceof APIError && [401, 404].includes(e.status)) refresh(); }
    finally { setBusy(false); }
  }
  return <>
    <div className="row card-actions">
      {place.authorId !== user.id && <button className="action" disabled={busy} aria-pressed={place.saved}
        onClick={() => change(() => api.save(place.id, !place.saved))}>{place.saved ? '♥ В закладках' : '♡ Хочу сходить'}</button>}
      {place.editable && !editing && <button className="action" disabled={busy} onClick={() => {
        setText(place.comment); setEditing(true);
      }}>Изменить</button>}
      {place.removable && <button className="action danger" disabled={busy} onClick={() => {
        if (confirm('Удалить рекомендацию «' + place.name + '» и все закладки на неё?')) void change(() => api.deletePlace(place.id));
      }}>Удалить</button>}
    </div>
    {editing && <form className="inline-edit" onSubmit={e => { e.preventDefault(); void change(() => api.editPlace(place.id, text)); }}>
      <label className="field"><span>Комментарий</span>
        <textarea autoFocus value={text} onChange={e => setText(e.target.value)} maxLength={220} required /></label>
      <div className="row"><button className="primary-button" disabled={busy}>Сохранить</button>
        <button type="button" className="action" onClick={() => setEditing(false)}>Отмена</button></div>
    </form>}
    {error && <p className="notice" role="alert">{error}</p>}
  </>;
}

export function Browse({ places, user, mapKey, center, contextual, onRefresh, loading, selection }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sources, setSources] = useState<number[]>([]);
  const [origin, setOrigin] = useState<Point>();
  const [area, setArea] = useState<Bounds>();
  const [finding, setFinding] = useState(false);
  const [notice, setNotice] = useState('');
  const [active, setActive] = useState<Place | undefined>(() => places.find(p => p.id === selection));
  const groups = new Map(places.filter(p => p.source).map(p => [p.circleId,
    p.kind === 'public' ? p.author + ' · ' + p.source : p.source]));
  const categories = [...new Set(places.map(p => p.category))].sort();
  const shown = useMemo(() => {
    const term = query.toLowerCase().trim();
    const filtered = places.filter(p =>
      (!sources.length || sources.includes(p.circleId)) &&
      (!category || p.category === category) &&
      (!term || [p.name,p.address,p.author,p.comment].some(v => v.toLowerCase().includes(term))) &&
      (!origin || distance(p, origin) <= 3) &&
      (!area || (p.longitude !== null && p.latitude !== null && area.containsPoint([p.longitude, p.latitude]))));
    if (origin) filtered.sort((a,b) => distance(a,origin) - distance(b,origin));
    return filtered;
  }, [places, sources, category, query, origin, area]);
  const selected = useMemo(() => active && shown.some(p => p.id === active.id) ? active : undefined, [shown, active]);
  function nearby() {
    const fail = () => { setFinding(false); setNotice('Геопозиция недоступна. Передвиньте карту и нажмите «Искать здесь».'); };
    if (!navigator.geolocation) { fail(); return; }
    setFinding(true); setNotice('');
    navigator.geolocation.getCurrentPosition(({coords}) => {
      setActive(undefined); setArea(undefined); setFinding(false);
      setOrigin({ latitude: coords.latitude, longitude: coords.longitude });
    }, fail, { timeout: 8000, maximumAge: 60000 });
  }
  function reset() {
    setSources([]); setQuery(''); setCategory(''); setOrigin(undefined); setArea(undefined);
    setNotice(''); setActive(undefined);
  }
  return <>
    {!!places.length && <section className="filters" aria-label="Фильтры">
      <div className="row">
        <input type="search" aria-label="Найти среди рекомендаций" placeholder="Место, автор или адрес"
          value={query} onChange={e => { setQuery(e.target.value); setActive(undefined); }} />
        <select aria-label="Фильтр по категории" value={category} onChange={e => { setCategory(e.target.value); setActive(undefined); }}>
          <option value="">Все категории</option>
          {categories.map(c => <option key={c}>{c}</option>)}
        </select>
        <button className="chip" disabled={finding} aria-pressed={!!origin} onClick={nearby}>
          {finding ? 'Ищем…' : origin ? 'В радиусе 3 км' : 'Рядом со мной'}
        </button>
        {(area || query || category || origin || notice || sources.length > 0) &&
          <button className="action" onClick={reset}>Сбросить фильтры</button>}
      </div>
      {contextual && groups.size > 1 && <div className="row sources">
        {[...groups].map(([id, name]) => <button key={id} className="chip" aria-pressed={sources.includes(id)}
          onClick={() => { setActive(undefined); setSources(sources.includes(id) ? sources.filter(s => s !== id) : [...sources, id]); }}>
          {name}</button>)}
      </div>}
      {notice && <small role="status">{notice}</small>}
      {area && <small>Показаны места в выбранной области карты</small>}
    </section>}
    <div className={'content' + (!mapKey ? ' list-only' : '')}>
      <section className="panel recommendations" aria-labelledby="places-title">
        <div className="panel-heading">
          <h2 id="places-title">Рекомендации <small id="place-count">{shown.length}</small></h2>
          <button className="secondary-button" disabled={loading} onClick={onRefresh}>Обновить</button>
        </div>
        {!shown.length && <p id="list-status">{places.length ? 'Ничего не нашли. Попробуйте снять фильтры.' : 'Здесь пока нет мест.'}</p>}
        <div className="place-list">
          {shown.map((place, index) => <article id={'place-' + place.id}
            className={'place-card' + (selected?.id === place.id ? ' is-active' : '')} key={place.id}>
            <span className="place-number">{String(index + 1).padStart(2, '0')}</span>
            <div>
              <h3>{place.name}</h3>
              <span className="place-category">{place.category}</span>
              <p className="place-address">{place.address}{origin && ' · ' + distance(place, origin).toFixed(1) + ' км'}</p>
              <p className="place-comment">«{place.comment}»</p>
              <div className="place-author"><Avatar name={place.author} avatar={place.avatar} />
                {place.kind === 'public' ? <a href={'/?author=' + place.authorId}>{place.author}</a> : 'Советует ' + place.author}
              </div>
              {contextual && <small className="source-name">{place.source || 'Бывший круг'} · {new Date(place.posted).toLocaleDateString('ru-RU')}</small>}
              {user && <CardActions place={place} user={user} refresh={onRefresh} />}
            </div>
            {mapKey && place.latitude !== null && <a className="map-link" aria-label={'Показать ' + place.name + ' на карте'}
              href="#map-section" onClick={() => setActive({ ...place })}>
              <svg viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M9 15.5s5.5-4 5.5-8.7a5.5 5.5 0 1 0-11 0C3.5 11.5 9 15.5 9 15.5Z" stroke="currentColor"/><circle cx="9" cy="6.8" r="1.8" stroke="currentColor"/></svg>
            </a>}
          </article>)}
        </div>
      </section>
      {mapKey && <section className="panel map-panel" id="map-section" aria-label="Места на карте">
        <PlacesMap mapKey={mapKey} places={shown} active={selected} onSelect={setActive} center={center}
          onArea={bounds => { setActive(undefined); setNotice(''); setOrigin(undefined); setArea(bounds); }} />
      </section>}
    </div>
  </>;
}

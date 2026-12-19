import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import { api, APIError, errorMessage, type Account, type Author, type Circle, type Library, type MapConfig,
  type Place, type PlaceDraft, type Publication } from './api';
import { HeroArt } from './graphics';
import { PlaceSearch } from './place-search';
import { defaultCenter } from './places-map';
import { Manage } from './manage';
import { Browse } from './browse';
import { Avatar, Follow } from './people';

const emptyDraft = { name: '', address: '', comment: '', branchId: '', category: 'Другое', latitude: null, longitude: null };
const titles = {
  saved: ['Хочу сходить', 'Нажмите «♡ Хочу сходить» под советом друга или автора.'],
  feed: ['Лента', 'Подпишитесь на автора, чтобы увидеть его рекомендации.'],
  mine: ['Мои рекомендации', 'Здесь появятся места, которые вы добавите в круги и подборки.'],
  map: ['Все места', 'Добавьте место в свой круг или подпишитесь на автора.'],
};

type Props = { circle?: Circle; library?: Library; authorID?: number; user?: Account };

export function CirclePage({ circle, library, authorID, user }: Props) {
  const [places, setPlaces] = useState<Place[]>();
  const [publication, setPublication] = useState<Publication>();
  const [author, setAuthor] = useState<Author>();
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [selection, setSelection] = useState<number>();
  const [config, setConfig] = useState<MapConfig>();
  const center = useRef(defaultCenter);
  const [saved, setSaved] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [draft, setDraft] = useState<PlaceDraft>(emptyDraft);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const lastRequest = useRef<{ payload: string; key: string } | null>(null);
  const group = circle?.kind === 'circle';
  const title = circle?.name || (library && titles[library][0]) || publication?.author.name;

  const revision = useRef(0);
  async function loadPlaces(quiet = false) {
    const current = ++revision.current;
    if (!quiet) {
      setLoading(true);
      setSaved(false);
      setListError('');
    }
    try {
      if (circle) {
        const next = await api.places(circle.id);
        if (current !== revision.current) return;
        // Keeping the same array also preserves the current map position.
        setPlaces(previous => quiet && JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
        setListError('');
      }
      else if (library) setPlaces(await api.library(library));
      else if (authorID) {
        const page = await api.author(authorID);
        setPublication(page);
        setPlaces(page.places);
      }
    } catch (failure) {
      if (current !== revision.current) return;
      if (failure instanceof APIError && [401,404].includes(failure.status)) {
        setPublication(undefined);
        setPlaces(undefined);
        setSharing(false);
        if (failure.status === 401 || circle) location.replace('/');
      }
      setListError(errorMessage(failure));
    } finally {
      if (!quiet && current === revision.current) setLoading(false);
    }
  }

  useEffect(() => {
    void loadPlaces();
    if (user) {
      api.mapConfig().then(setConfig).catch(() => setConfig({ mapKey: '', search: false }));
      if (authorID && user.id !== authorID) {
        api.authors().then(list => setAuthor(list.find(a => a.id === authorID))).catch(e => setListError(errorMessage(e)));
      }
    }
  }, [circle, library, authorID, user]);

  const refreshCircle = useEffectEvent(() => {
    if (!document.hidden && !loading && !submitting && !dialog.current?.open) void loadPlaces(true);
  });

  useEffect(() => {
    if (!group) return;
    const timer = window.setInterval(refreshCircle, 8000);
    document.addEventListener('visibilitychange', refreshCircle);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshCircle);
      revision.current++;
    };
  }, [group]);

  useEffect(() => { if (title) document.title = title + ' · Kuda'; }, [title]);

  async function savePlace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!circle || submitting) return;
    const input = {
      ...draft,
      name: draft.name.trim(),
      address: draft.address.trim(),
      comment: draft.comment.trim(),
    };
    if (!input.name || !input.address || !input.comment) {
      if (!input.name) setFormError('Введите название заведения.');
      else if (!input.address) setFormError('Укажите район или адрес.');
      else setFormError('Напишите комментарий.');
      return;
    }
    const payload = JSON.stringify(input);
    setFormError('');
    setSaved(false);
    setSubmitting(true);
    try {
      if (lastRequest.current?.payload !== payload) {
        lastRequest.current = { payload, key: crypto.randomUUID() };
      }
      const place = await api.createPlace(circle.id, input, lastRequest.current.key);
      revision.current++;
      setLoading(false);
      setPlaces(current => [place, ...(current || []).filter(item => item.id !== place.id)]);
      setSelection(place.id);
      setDraft(emptyDraft);
      lastRequest.current = null;
      dialog.current?.close();
      setSaved(true);
    } catch (failure) {
      setFormError(errorMessage(failure));
    } finally {
      setSubmitting(false);
    }
  }

  return <>
    {circle && <section className="hero" aria-labelledby="circle-title">
      <div>
        <p className="eyebrow">{group ? 'Общий круг' : circle.kind === 'public' ? 'Открытая подборка' : 'Только я'}</p>
        <h1 id="circle-title">{circle.name}</h1>
        {circle.kind === 'public' && <a className="hero-copy" href={'/?author=' + user?.id}>Открыть страницу автора ↗</a>}
      </div>
      <div className="hero-actions">
        <button className="primary-button" disabled={!places || loading} onClick={() => dialog.current?.showModal()}>Добавить место</button>
        <button className="secondary-button" disabled={!places} aria-expanded={sharing} onClick={() => setSharing(!sharing)}>
          {group ? (circle.invitePath ? 'Участники и приглашения' : 'Участники') : 'Настройки подборки'}
        </button>
      </div>
      <div className="hero-art" aria-hidden="true">
        <HeroArt />
        {places?.[0] && <div className="hero-note">
          <span>Советует {places[0].author}</span><strong>{places[0].name}</strong><small>{places[0].address}</small>
        </div>}
      </div>
    </section>}
    {circle && sharing && <Manage circle={circle} />}
    {library && <div className="page-title"><div><p className="eyebrow">Мои места</p><h1>{title}</h1></div>
      {library === 'feed' && <a className="chip" href="/?tab=authors">Найти авторов ↗</a>}
    </div>}
    {publication && <section className="page-title">
      <div><div className="row"><Avatar {...publication.author} /><h1>{title}</h1></div>
        <p>{publication.author.bio}</p>
        <small>{publication.collections.map(c => c.name).join(' · ')}</small>
        {!user && <p><a href="/">Войдите</a>, чтобы открыть карту и сохранить места.</p>}
      </div>
      {author && <Follow author={author} />}
    </section>}
    {saved && <p role="status">Место сохранено</p>}
    {loading && <p role="status">Загружаем места…</p>}
    {listError && <p className="notice" role="alert">{listError} <button className="action" disabled={loading} onClick={() => loadPlaces()}>Повторить загрузку</button></p>}
    {config && !config.mapKey && <p>Карта 2ГИС не подключена. Места доступны в списке.</p>}
    {library && places?.length === 0 && <p>{titles[library][1]}</p>}
    {places && <Browse key={selection} places={places} user={user} mapKey={config?.mapKey} center={center}
      contextual={!circle} onRefresh={() => loadPlaces()} loading={loading} selection={selection} />}
    <dialog ref={dialog} id="place-dialog" aria-labelledby="dialog-title" onCancel={event => { if (submitting) event.preventDefault(); }}>
      <div className="dialog-head"><h2 id="dialog-title">Новое место</h2><button className="close-button" disabled={submitting} aria-label="Закрыть форму" onClick={() => dialog.current?.close()}>×</button></div>
      <form className="place-form" onSubmit={savePlace}>
        <PlaceSearch enabled={!!config?.search} draft={draft} onChange={setDraft} center={center} submitting={submitting} />
        <label className="field"><span>Категория</span>
          <select value={draft.category} disabled={submitting} onChange={e => setDraft({ ...draft, category: e.target.value })}>
            {['Кофейня','Ресторан','Бар','Пекарня','Музей','Парк','Книжный магазин','Другое'].map(c => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="field"><span>Почему советуете</span><textarea value={draft.comment} onChange={event => setDraft({ ...draft, comment: event.target.value })} maxLength={220} readOnly={submitting} required /></label>
        {formError && <p className="notice" role="alert">{formError}</p>}
        <div className="form-actions"><button type="button" className="secondary-button" disabled={submitting} onClick={() => dialog.current?.close()}>Отмена</button><button className="primary-button" disabled={submitting}>{submitting ? 'Сохраняем…' : 'Добавить место'}</button></div>
      </form>
    </dialog>
  </>;
}

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, APIError, errorMessage, type Circle, type Place, type PlaceDraft } from './api';
import { BaseMap, HeroArt } from './graphics';

const plurals = new Intl.PluralRules('ru');
const emptyDraft = { name: '', address: '', comment: '' };

export function CirclePage({ circle }: { circle: Circle }) {
  const [places, setPlaces] = useState<Place[]>();
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [active, setActive] = useState<number>();
  const [saved, setSaved] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const [draft, setDraft] = useState<PlaceDraft>(emptyDraft);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const inviteField = useRef<HTMLInputElement>(null);
  const lastRequest = useRef<{ payload: string; key: string } | null>(null);
  const inviteURL = location.origin + circle.invitePath;

  async function loadPlaces() {
    setLoading(true);
    setSaved(false);
    setListError('');
    try {
      setPlaces(await api.places(circle.id));
    } catch (failure) {
      if (places && failure instanceof APIError && (failure.status === 401 || failure.status === 404)) {
        location.reload();
        return;
      }
      setListError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    document.title = circle.name + ' · Kuda';
    void loadPlaces();
  }, [circle.id, circle.name]);

  async function savePlace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const input = {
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
      setPlaces(current => [place, ...(current || []).filter(item => item.id !== place.id)]);
      setActive(place.id);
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

  async function copyInvitation() {
    try {
      await navigator.clipboard.writeText(inviteURL);
      setCopyStatus('Ссылка скопирована');
    } catch {
      inviteField.current?.select();
      setCopyStatus('Скопируйте выделенную ссылку.');
    }
  }

  const count = places?.length;
  const plural = plurals.select(count ?? 0);
  const unit = plural === 'one' ? 'место' : plural === 'few' ? 'места' : 'мест';
  return <>
    <section className="hero" aria-labelledby="circle-title">
      <div>
        <p className="eyebrow">Общий круг рекомендаций</p>
        <h1 id="circle-title">{circle.name}</h1>
        <p className="hero-copy">Сохраняйте любимые находки и выбирайте, куда отправиться вместе.</p>
      </div>
      <div className="hero-actions">
        <button className="primary-button" disabled={!places || loading} onClick={() => dialog.current?.showModal()}>Добавить место</button>
        <button className="secondary-button" aria-expanded={sharing} onClick={() => setSharing(!sharing)}>Пригласить друзей</button>
      </div>
      <div className="hero-art" aria-hidden="true">
        <HeroArt />
        {places?.[0] && <div className="hero-note">
          <span>Советует {places[0].author}</span><strong>{places[0].name}</strong><small>{places[0].address}</small>
        </div>}
      </div>
    </section>
    {sharing && <section className="workspace">
      <label className="field"><span>Ссылка для приглашения</span><input id="invite-link" ref={inviteField} value={inviteURL} readOnly onFocus={event => event.currentTarget.select()} /></label>
      <button className="secondary-button" onClick={copyInvitation}>Скопировать ссылку</button>
      {copyStatus && <p role="status">{copyStatus}</p>}
      <p>Получатель ссылки сможет вступить в круг после входа.</p>
    </section>}
    <div className="summary">
      {count !== undefined && <span className="summary-item"><strong id="place-count">{count}</strong> {unit}</span>}
      {saved && <span role="status">Место сохранено в круге</span>}
    </div>
    <div className="content">
      <section className="panel recommendations" aria-labelledby="places-title">
        <div className="panel-heading">
          <h2 id="places-title">Рекомендации круга</h2>
          <button className="secondary-button" disabled={loading || submitting} onClick={loadPlaces}>
            {listError ? 'Повторить загрузку' : 'Обновить'}
          </button>
        </div>
        {loading && <p id="list-status" role="status">Загружаем места…</p>}
        {listError && <p className="notice" role="alert">{places && 'Не удалось обновить список. '}{listError}</p>}
        {!loading && !listError && places?.length === 0 && <p id="list-status">Здесь пока нет мест. Добавьте первую рекомендацию.</p>}
        <div className="place-list">
          {places?.map((place, index) => <article id={`place-${place.id}`} className={`place-card${active === place.id ? ' is-active' : ''}`} key={place.id}>
            <span className="place-number">{String(index + 1).padStart(2, '0')}</span>
            <div>
              <h3>{place.name}</h3>
              <span className="place-category">{place.category}</span>
              <p className="place-address">{place.address}</p>
              <p className="place-comment">«{place.comment}»</p>
              <div className="place-author"><span className="author-dot" aria-hidden="true">{Array.from(place.author)[0]?.toUpperCase()}</span>Советует {place.author}</div>
            </div>
            <a className="map-link" aria-label={`Показать ${place.name} на схеме карты`} href={`#marker-${place.id}`} onClick={() => setActive(place.id)}>
              <svg viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M9 15.5s5.5-4 5.5-8.7a5.5 5.5 0 1 0-11 0C3.5 11.5 9 15.5 9 15.5Z" stroke="currentColor"/><circle cx="9" cy="6.8" r="1.8" stroke="currentColor"/></svg>
            </a>
          </article>)}
        </div>
      </section>
      <section className="panel map-panel" id="map-section" aria-labelledby="map-title">
        <div className="panel-heading map-heading"><div><h2 id="map-title">Места на карте</h2><p>Выберите отметку, чтобы увидеть рекомендацию</p></div></div>
        <div className="map" role="group" aria-label="Схема мест круга">
          <BaseMap />
          {places?.map((place, index) => <a id={`marker-${place.id}`} key={place.id} href={`#place-${place.id}`}
            className={`map-marker${active === place.id ? ' is-active' : ''}`}
            style={{ left: place.x + '%', top: place.y + '%' }} onClick={() => setActive(place.id)}
            aria-label={`${index + 1}. ${place.name}, ${place.address}. Показать рекомендацию`}>
            <svg viewBox="0 0 34 42" fill="none" aria-hidden="true"><path d="M17 1.5C8.45 1.5 1.5 8.45 1.5 17c0 11.15 15.5 23.5 15.5 23.5S32.5 28.15 32.5 17C32.5 8.45 25.55 1.5 17 1.5Z" fill="#376B4D" stroke="#fff" strokeWidth="2"/></svg><span>{index + 1}</span>
          </a>)}
        </div>
        <div className="map-footer">Это схема. Отметки не привязаны к реальным адресам.</div>
      </section>
    </div>
    <dialog ref={dialog} id="place-dialog" aria-labelledby="dialog-title" onCancel={event => { if (submitting) event.preventDefault(); }}>
      <div className="dialog-head"><h2 id="dialog-title">Новое место в круге</h2><button className="close-button" disabled={submitting} aria-label="Закрыть форму" onClick={() => dialog.current?.close()}>×</button></div>
      <form className="place-form" onSubmit={savePlace}>
        <label className="field"><span>Название заведения</span><input value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} maxLength={60} readOnly={submitting} required /></label>
        <label className="field"><span>Район или адрес</span><input value={draft.address} onChange={event => setDraft({ ...draft, address: event.target.value })} maxLength={80} readOnly={submitting} required /></label>
        <label className="field"><span>Почему советуете</span><textarea value={draft.comment} onChange={event => setDraft({ ...draft, comment: event.target.value })} maxLength={220} readOnly={submitting} required /></label>
        {formError && <p className="notice" role="alert">{formError}</p>}
        <div className="form-actions"><button type="button" className="secondary-button" disabled={submitting} onClick={() => dialog.current?.close()}>Отмена</button><button className="primary-button" disabled={submitting}>{submitting ? 'Сохраняем…' : 'Добавить в круг'}</button></div>
      </form>
    </dialog>
  </>;
}

import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { api, APIError, errorMessage, type Account, type Circle, type Library } from './api';
import { BrandMark } from './graphics';
import { CirclePage } from './places';
import { Authors, Avatar, Profile } from './people';
import './styles.css';
import './social.css';

const params = new URLSearchParams(location.search);
const circleID = params.get('circle');
const authorID = Number(params.get('author'));
const tab = params.get('tab') || '';
const navigation = [['', 'Мои места'], ['map', 'На карте'], ['saved', 'Хочу сходить'], ['feed', 'Лента'], ['authors', 'Авторы']];
const library = ['map','saved','mine','feed'].includes(tab) ? tab as Library : undefined;
const circleURL = (circle: Circle) => '/?circle=' + circle.id;
const inviteToken = () => new URLSearchParams(location.hash.slice(1)).get('invite');
function watchInvitation(notify: () => void) {
  window.addEventListener('hashchange', notify);
  return () => window.removeEventListener('hashchange', notify);
}

function Auth({ invitation }: { invitation: string | null }) {
  const [signup, setSignup] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.authenticate(signup, Object.fromEntries(new FormData(event.currentTarget)));
      location.reload();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return <section className="workspace">
    <h1>{signup ? 'Регистрация' : 'Вход'}</h1>
    <p>{invitation ? 'Вас пригласили в круг. Зарегистрируйтесь или войдите, чтобы принять приглашение.'
      : 'Создайте свой круг и пригласите друзей обмениваться местами.'}</p>
    {error && <p className="notice" role="alert">{error}</p>}
    <form onSubmit={submit}>
      {signup && <label className="field"><span>Ваше имя</span><input name="name" autoComplete="given-name" maxLength={60} required /></label>}
      <label className="field"><span>Логин</span><input name="login" autoComplete="username" pattern="[A-Za-z0-9_]{3,32}" maxLength={32} required aria-describedby="login-hint" /></label>
      <small id="login-hint">3–32 латинские буквы, цифры или знак подчёркивания</small>
      <label className="field"><span>Пароль</span><input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} minLength={8} required /></label>
      <button className="primary-button" disabled={busy}>{signup ? 'Зарегистрироваться' : 'Войти'}</button>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => { setSignup(!signup); setError(''); }}>
        {signup ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт'}
      </button>
    </form>
  </section>;
}

function Dashboard({ circles, invitation }: { circles: Circle[]; invitation: string | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [personal, setPersonal] = useState(false);
  const [inviteName, setInviteName] = useState('');
  const [inviteError, setInviteError] = useState('');

  function loadInvitation() {
    if (!invitation) return;
    setInviteError('');
    api.invitation(invitation).then(result => setInviteName(result.name)).catch(failure => {
      setInviteError(errorMessage(failure));
    });
  }

  useEffect(loadInvitation, []);

  async function open(action: () => Promise<Circle>) {
    setBusy(true);
    setError('');
    try {
      location.assign(circleURL(await action()));
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return <section className="hub">
    <div className="page-title"><div><p className="eyebrow">Мои места</p><h1>Мои круги</h1></div>
      <a className="chip" href="/?tab=mine">Мои рекомендации ↗</a></div>
    {(error || circleID) && <p className="notice" role="alert">{error || 'Этот круг недоступен. Попросите у друга ссылку-приглашение.'}</p>}
    {invitation && <div className="invitation">
      {inviteName ? <>
        <p>Вас пригласили в круг «{inviteName}». После вступления вы увидите его рекомендации.</p>
        <button className="primary-button" disabled={busy} onClick={() => open(() => api.join(invitation))}>Вступить в круг</button>
      </> : inviteError ? <>
        <p className="notice" role="alert">{inviteError}</p>
        <button className="secondary-button" onClick={loadInvitation}>Проверить ещё раз</button>
      </> : <p role="status">Проверяем приглашение…</p>}
      {' '}<a href="/">Пропустить</a>
    </div>}
    <div className="tiles" id="circle-links">
      {circles.filter(c => c.kind === 'circle').map(c => <Tile key={c.id} circle={c} />)}
      {!circles.some(c => c.kind === 'circle') && <p id="empty-circles">Создайте первый круг или откройте приглашение от друга.</p>}
    </div>
    <h2 className="section-title">Личные подборки</h2>
    <div className="tiles">
      {circles.filter(c => c.kind !== 'circle').map(c => <Tile key={c.id} circle={c} />)}
      {!circles.some(c => c.kind !== 'circle') && <p>Соберите места для себя. Подборку можно опубликовать на странице автора.</p>}
    </div>
    <form className="new-list" onSubmit={event => {
      event.preventDefault();
      const name = String(new FormData(event.currentTarget).get('name'));
      void open(() => api.createCircle(name, personal ? 'private' : 'circle'));
    }}>
      <div className="row">
        <button type="button" className="chip" aria-pressed={!personal} onClick={() => setPersonal(false)}>Общий круг</button>
        <button type="button" className="chip" aria-pressed={personal} onClick={() => setPersonal(true)}>Личная подборка</button>
      </div>
      <label className="field"><span>{personal ? 'Название подборки' : 'Название нового круга'}</span>
        <input name="name" maxLength={80} required placeholder="Например, Завтраки на Петроградской" /></label>
      <button className="primary-button" disabled={busy}>{personal ? 'Создать подборку' : 'Создать круг'}</button>
    </form>
  </section>;
}

function Tile({ circle }: { circle: Circle }) {
  return <a className={'tile cover ' + circle.kind} href={circleURL(circle)}>
    <small>{circle.kind === 'public' ? 'Опубликовано' : circle.kind === 'private' ? 'Только я' : circle.invitePath ? 'Я владелец' : 'Участник'}</small>
    <h2>{circle.name}</h2><span aria-hidden="true">↗</span>
  </a>;
}

type Session = { user: Account; circles: Circle[] } | null;

function App() {
  const invitation = useSyncExternalStore(watchInvitation, inviteToken);
  const [session, setSession] = useState<Session | undefined>();
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    api.me().then(async user => setSession({ user, circles: await api.circles() })).catch(failure => {
      if (failure instanceof APIError && failure.status === 401) setSession(null);
      else setError(errorMessage(failure));
    });
  }, []);

  const circle = invitation ? undefined : session?.circles.find(item => String(item.id) === circleID);

  async function logout() {
    setLeaving(true);
    setError('');
    try {
      await api.logout();
      location.replace('/');
    } catch (failure) {
      setError(errorMessage(failure));
      setLeaving(false);
    }
  }

  return <div className="page">
    <header className="topbar">
      <a className="brand" href="/" aria-label="Kuda — главная"><BrandMark /><span className="brand-name">Kuda</span></a>
      {session && <div className="topbar-right">
        <a className="row identity" href="/?tab=profile" aria-label="Мой профиль"><Avatar {...session.user} /><span className="topbar-label">{session.user.name}</span></a>
        <button className="secondary-button" disabled={leaving} onClick={logout}>Выйти</button>
      </div>}
      {session === null && authorID > 0 && <a href="/">Войти в Kuda</a>}
    </header>
    {session && <nav className="navigation" aria-label="Разделы">
      {navigation.map(([key,label]) => <a key={key} href={key ? '/?tab=' + key : '/'}
        aria-current={(authorID ? key === 'authors' : key === tab) ? 'page' : undefined}>{label}</a>)}
    </nav>}
    {error && <p className="notice" role="alert">{error} {!session && <a href={location.href}>Обновить страницу</a>}</p>}
    <main>
      {session === undefined && !error && <p role="status">Загружаем…</p>}
      {session !== undefined && (authorID > 0 && !invitation
        ? <CirclePage authorID={authorID} user={session?.user} />
        : !session ? <Auth invitation={invitation} />
        : invitation ? <Dashboard key={invitation} circles={session.circles} invitation={invitation} />
        : circle || library ? <CirclePage circle={circle} library={library} user={session.user} />
        : tab === 'profile' ? <Profile user={session.user} />
        : tab === 'authors' ? <Authors user={session.user} />
        : <Dashboard circles={session.circles} invitation={null} />)}
    </main>
  </div>;
}

createRoot(document.getElementById('root')!).render(<App />);

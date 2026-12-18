import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { api, APIError, errorMessage, type Account, type Circle } from './api';
import { BrandMark } from './graphics';
import { CirclePage } from './places';
import './styles.css';

const circleID = new URLSearchParams(location.search).get('circle');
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

  return <section className="workspace">
    <h1>Мои круги</h1>
    {(error || circleID) && <p className="notice" role="alert">{error || 'Этот круг недоступен. Попросите у друга ссылку-приглашение.'}</p>}
    {invitation && <div>
      {inviteName ? <>
        <p>Вас пригласили в круг «{inviteName}». После вступления вы увидите его рекомендации.</p>
        <button className="primary-button" disabled={busy} onClick={() => open(() => api.join(invitation))}>Вступить в круг</button>
      </> : inviteError ? <>
        <p className="notice" role="alert">{inviteError}</p>
        <button className="secondary-button" onClick={loadInvitation}>Проверить ещё раз</button>
      </> : <p role="status">Проверяем приглашение…</p>}
      {' '}<a href="/">Пропустить</a>
    </div>}
    {circles.length ? <ul id="circle-links">{circles.map(circle =>
      <li key={circle.id}><a href={circleURL(circle)}>{circle.name}</a></li>)}</ul>
      : <p id="empty-circles">Пока нет кругов. Создайте первый или откройте приглашение от друга.</p>}
    <form onSubmit={event => {
      event.preventDefault();
      const name = String(new FormData(event.currentTarget).get('name'));
      void open(() => api.createCircle(name));
    }}>
      <label className="field"><span>Название нового круга</span><input name="name" maxLength={80} required placeholder="Например, Кофе с друзьями" /></label>
      <button className="primary-button" disabled={busy}>Создать круг</button>
    </form>
  </section>;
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
        <span className="topbar-label">{session.user.name}</span>
        {circle && <a href="/">Мои круги</a>}
        <button className="secondary-button" disabled={leaving} onClick={logout}>Выйти</button>
      </div>}
    </header>
    {error && <p className="notice" role="alert">{error} {!session && <a href={location.href}>Обновить страницу</a>}</p>}
    <main>
      {session === undefined && !error && <p role="status">Загружаем…</p>}
      {session === null && <Auth invitation={invitation} />}
      {session && (circle ? <CirclePage circle={circle} /> : <Dashboard key={invitation} circles={session.circles} invitation={invitation} />)}
    </main>
  </div>;
}

createRoot(document.getElementById('root')!).render(<App />);

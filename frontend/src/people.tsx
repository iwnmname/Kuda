import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage, type Account, type Author } from './api';

export function Avatar({ name, avatar }: { name: string; avatar: string }) {
  return <span className="avatar" aria-hidden="true">
    {avatar.startsWith('data:image/jpeg;base64,') ? <img src={avatar} alt="" /> : avatar || Array.from(name)[0]?.toUpperCase()}
  </span>;
}

async function thumbnail(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw Error();
  const image = await createImageBitmap(file);
  const size = Math.min(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 72;
  canvas.getContext('2d')!.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 72, 72);
  image.close();
  return canvas.toDataURL('image/jpeg', .72);
}

export function Profile({ user }: { user: Account }) {
  const [avatar, setAvatar] = useState(user.avatar);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await api.profile(String(data.get('name')), String(data.get('bio')), avatar);
      location.assign('/');
    } catch (e) { setError(errorMessage(e)); setBusy(false); }
  }
  return <section className="workspace profile">
    <h1>Мой профиль</h1>
    <form onSubmit={submit}>
      <div className="row">
        <Avatar name={user.name} avatar={avatar} />
        {['🌿','🍒','☕','🌻','⛵','🍋',''].map(icon =>
          <button key={icon} type="button" className="chip" aria-pressed={icon === avatar} disabled={busy}
            onClick={() => setAvatar(icon)}>{icon || 'Инициалы'}</button>)}
      </div>
      <label className="field"><span>Фото профиля · JPG, PNG или WebP до 8 МБ</span>
        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async event => {
          const file = event.target.files?.[0];
          if (!file) return;
          setError(''); setBusy(true);
          try { setAvatar(await thumbnail(file)); }
          catch { setError('Не удалось прочитать фото. Выберите JPG, PNG или WebP до 8 МБ.'); }
          finally { setBusy(false); }
        }} />
      </label>
      <label className="field"><span>Имя</span><input name="name" defaultValue={user.name} required maxLength={60} /></label>
      <label className="field"><span>О себе</span><textarea name="bio" defaultValue={user.bio} maxLength={200} /></label>
      <small>После публикации подборки имя, фото и описание будут видны всем по ссылке.</small>
      {error && <p className="notice" role="alert">{error}</p>}
      <button className="primary-button" disabled={busy}>Сохранить профиль</button>
    </form>
  </section>;
}

export function Follow({ author }: { author: Author }) {
  const [following, setFollowing] = useState(author.following);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <>
    <button className={following ? 'secondary-button' : 'primary-button'} disabled={busy} onClick={async () => {
      setError(''); setBusy(true);
      try { await api.follow(author.id, !following); setFollowing(!following); }
      catch (e) { setError(errorMessage(e)); }
      finally { setBusy(false); }
    }}>{following ? 'Отписаться' : 'Подписаться'}</button>
    {error && <span className="notice" role="alert">{error}</span>}
  </>;
}

export function Authors({ user }: { user: Account }) {
  const [authors, setAuthors] = useState<Author[]>();
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { api.authors().then(setAuthors).catch(e => setError(errorMessage(e))); }, []);
  const list = authors?.filter(a => a.name.toLowerCase().includes(search.trim().toLowerCase()));
  return <section className="hub">
    <div className="page-title"><div><p className="eyebrow">Люди и места</p><h1>Авторы</h1></div>
      <label className="field"><span>Поиск по имени</span>
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} />
      </label>
    </div>
    {error && <p role="alert">{error}</p>}
    {!authors && !error && <p role="status">Загружаем авторов…</p>}
    {list?.length === 0 && <p>{search ? 'Никого не нашли.' : 'Опубликуйте первую подборку, чтобы стать автором.'}</p>}
    <div className="tiles">{list?.map(a => <article className="tile person" key={a.id}>
      <Avatar {...a} />
      <h2>{a.publications ? <a href={'/?author=' + a.id}>{a.name}</a> : a.name}</h2>
      <p>{a.publications ? a.bio || 'Открытые подборки' : 'Пока нет открытых подборок'}</p>
      {user.id !== a.id && <Follow author={a} />}
    </article>)}</div>
  </section>;
}

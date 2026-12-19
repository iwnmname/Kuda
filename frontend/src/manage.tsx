import { useEffect, useState } from 'react';
import { api, errorMessage, type Circle, type Member } from './api';
import { Avatar } from './people';

export function Manage({ circle }: { circle: Circle }) {
  const [members, setMembers] = useState<Member[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copy, setCopy] = useState('');
  const [name, setName] = useState(circle.name);
  const [publish, setPublish] = useState(circle.kind === 'public');
  const link = location.origin + circle.invitePath;

  useEffect(() => {
    if (circle.kind === 'circle') api.members(circle.id).then(setMembers).catch(e => setError(errorMessage(e)));
  }, [circle]);

  async function change(action: () => Promise<unknown>, message?: string, goHome = false) {
    if (busy || (message && !confirm(message))) return;
    setBusy(true);
    try {
      await action();
      if (goHome) location.assign('/');
      else location.reload();
    } catch (e) { setError(errorMessage(e)); setBusy(false); }
  }

  return <section className="workspace manage">
    {circle.kind === 'circle' ? <>
      {circle.invitePath && <>
        <label className="field"><span>Ссылка для приглашения</span>
          <input id="invite-link" value={link} readOnly onFocus={e => e.currentTarget.select()} />
        </label>
        <div className="row">
          <button className="primary-button" onClick={async () => {
            try { await navigator.clipboard.writeText(link); setCopy('Ссылка скопирована'); }
            catch { document.getElementById('invite-link')?.focus(); setCopy('Скопируйте выделенную ссылку.'); }
          }}>Скопировать ссылку</button>
          <button className="secondary-button" disabled={busy} onClick={() =>
            change(() => api.revoke(circle.id), 'Заменить ссылку? Старая перестанет работать. Участники останутся в круге.')}>Отозвать ссылку</button>
        </div>
        <small role="status">{copy}</small>
      </>}
      <h2>Участники</h2>
      {members?.map(member => <div className="row member" key={member.id}>
        <Avatar {...member} /><strong>{member.name}</strong>
        <small>{member.id === circle.ownerId ? 'Владелец' : 'Участник'}</small>
        {circle.invitePath && member.id !== circle.ownerId &&
          <button className="action danger" disabled={busy} onClick={() => change(() => api.remove(circle.id, member.id),
            'Исключить участника «' + member.name + '»? Советы останутся. Ссылка для приглашения изменится.')}>Исключить</button>}
      </div>)}
    </> : <form onSubmit={e => {
      e.preventDefault();
      void change(() => api.updateCollection(circle.id, name, publish ? 'public' : 'private'),
        publish && circle.kind === 'private' ? 'Опубликовать все места и профиль для всех, у кого есть ссылка?' : undefined);
    }}>
      <label className="field"><span>Название подборки</span><input value={name} onChange={e => setName(e.target.value)} required maxLength={80} /></label>
      <label><input type="checkbox" checked={publish} onChange={e => setPublish(e.target.checked)} /> Показывать всем на странице автора</label>
      <div className="row"><button className="primary-button" disabled={busy}>Сохранить</button>
        <button type="button" className="action danger" disabled={busy} onClick={() =>
          change(() => api.deleteCollection(circle.id), 'Удалить подборку вместе со всеми рекомендациями?', true)}>Удалить подборку</button>
      </div>
    </form>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}

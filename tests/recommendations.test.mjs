import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

const project = 'kuda-test-' + randomUUID();
const root = new URL('../', import.meta.url);
const env = { ...process.env, COMPOSE_PROJECT_NAME: project, APP_PORT: '0', TWOGIS_MAP_KEY: '', TWOGIS_SEARCH_KEY: '' };
function compose(...args) {
  return execFileSync('docker', ['compose', '-f', 'compose.yaml', '-p', project, ...args], {
    cwd: root, env,
    encoding: 'utf8',
    stdio: 'pipe',
  }).trim();
}

function demo() {
  try {
    execFileSync('make', ['demo'], { cwd: root, env, stdio: 'pipe' });
  } finally {
    // Compose can reassign the ephemeral port even when the seed rejects a login.
    base = 'http://' + compose('port', 'frontend', '80') + '/api';
  }
}

let base;
async function start(...args) {
  compose('up', '-d', ...args);
  base = 'http://' + compose('port', 'frontend', '80') + '/api';
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await fetch(base + '/health', { signal: AbortSignal.timeout(2000) }).catch(() => null);
    if (response?.ok) {
      assert.deepEqual(await response.json(), { status: 'ok', database: 'ok' });
      return;
    }
    await sleep(500);
  }
  assert.fail('API did not start');
}

function forMember(circle) {
  return { ...circle, invite: '', invitePath: '' };
}

function content(places) {
  return places.map(({ editable, removable, saved, ...rest }) => rest);
}

function client() {
  let cookie = '';
  return async (path, status, body, key) => {
    const headers = { cookie, 'Content-Type': 'application/json', Connection: 'close' };
    if (key) headers['Idempotency-Key'] = key;
    const method = body === undefined ? 'GET' : 'POST';
    const response = await fetch(base + path, {
      method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(data)}`);
    const session = response.headers.get('set-cookie');
    if (session) cookie = session.split(';')[0];
    return data;
  };
}

test('circle recommendations survive container recreation', async t => {
  t.after(() => compose('down', '--volumes', '--rmi', 'local'));
  await start('--build');
  const owner = client();
  const friend = client();
  await owner('/signup', 200, { name: 'Ира', login: 'ira', password: randomUUID() });
  assert.deepEqual(await owner('/circles', 200), []);
  const circle = await owner('/circles', 201, { name: 'Друзья' });
  const other = await owner('/circles', 201, { name: 'Семья' });
  const places = `/circles/${circle.id}/places`;
  const privatePlaces = `/circles/${other.id}/places`;
  assert.deepEqual(await owner(places, 200), []);
  const draft = { name: 'Кофейня', address: 'Центр', comment: 'Попробуйте фильтр' };
  const key = randomUUID();
  await friend(places, 401);
  await friend('/2gis', 401);
  await friend('/2gis/suggest', 401, {});
  assert.deepEqual(await owner('/2gis', 200), { mapKey: '', search: false });
  const point = { latitude: 59.954552, longitude: 30.320638 };
  await owner('/2gis/suggest', 400, { query: 'ко', ...point });
  await owner('/2gis/suggest', 503, { query: 'кофе', ...point });
  for (const invalid of [{ latitude: 1 }, { longitude: 1 }, { ...point, latitude: 91 }, { ...point, longitude: -181 }]) {
    await owner(places, 400, { ...draft, ...invalid }, key);
  }
  await friend('/signup', 200, { name: 'Саша', login: 'sasha', password: randomUUID() });
  assert.deepEqual(await friend('/invitations/' + circle.invite, 200), { name: circle.name });
  await friend(places, 404);
  await friend(places, 404, draft, key);
  await friend('/join', 200, { token: circle.invite });
  assert.deepEqual(await friend('/circles', 200), [forMember(circle)]);
  await friend(privatePlaces, 404);

  await owner(places, 400, draft);
  await owner(places, 400, { ...draft, author: 'Саша' }, key);
  const limits = { name: 60, address: 80, comment: 220 };
  const maxDraft = {};
  for (const [field, limit] of Object.entries(limits)) {
    maxDraft[field] = 'я'.repeat(limit);
    for (const value of ['   ', 'a\0b', 'я'.repeat(limit + 1)]) {
      const error = await owner(places, 400, { ...draft, [field]: value }, key);
      assert.match(error, new RegExp(String(limit)));
    }
  }
  assert.deepEqual(await owner(places, 200), []);
  const first = await owner(places, 201, { ...draft, name: ' Кофейня ' }, key);
  assert.equal(first.name, draft.name);
  assert.equal(first.address, draft.address);
  assert.equal(first.comment, draft.comment);
  assert.equal(first.author, 'Ира');
  assert.equal(first.latitude, null);
  assert.equal(first.longitude, null);
  await owner(places, 409, { ...draft, ...point }, key);
  assert.deepEqual(await owner(places, 201, draft, key), first);
  await owner(places, 409, maxDraft, key);
  assert.deepEqual(await friend(places, 200), [{ ...first, editable: false, removable: false }]);
  assert.deepEqual(await owner(privatePlaces, 200), []);
  const located = { ...maxDraft, ...point };
  const secondKey = randomUUID();
  const second = await friend(places, 201, located, secondKey);
  assert.equal(second.latitude, point.latitude);
  assert.equal(second.longitude, point.longitude);
  assert.deepEqual(await friend(places, 201, located, secondKey), second);
  await friend(places, 409, { ...located, longitude: 0 }, secondKey);
  assert.equal(second.author, 'Саша');
  for (const field of Object.keys(limits)) assert.equal(second[field], maxDraft[field]);
  assert.deepEqual(await owner(places, 200), [{ ...second, editable: false }, first]);

  compose('down');
  await start();
  assert.deepEqual(await friend(places, 200), [second, { ...first, editable: false, removable: false }]);
  assert.deepEqual(await owner(privatePlaces, 200), []);
  await friend(privatePlaces, 404);
});

test('make demo preserves personal circles and shares new places between two logins', async t => {
  t.after(() => compose('down', '--volumes', '--rmi', 'local'));
  await start('--build');
  const visitor = client();
  await visitor('/signup', 200, { name: 'Ира', login: 'ira', password: randomUUID() });
  const personal = await visitor('/circles', 201, { name: 'Кофейни Питера' });

  demo();
  const ilya = client();
  const anya = client();
  assert.equal((await ilya('/login', 200, { login: 'ilya', password: 'IlyaDemo2026' })).name, 'Илья');
  assert.equal((await anya('/login', 200, { login: 'anya_demo', password: 'KudaDemo2026' })).name, 'Аня');
  const all = await ilya('/circles', 200);
  const circles = all.filter(c => c.kind === 'circle');
  const personalList = all.find(c => c.kind === 'private');
  assert.equal(personalList.name, 'Вечер у воды');
  const ownPlaces = '/circles/' + personalList.id + '/places';
  assert.equal((await ilya(ownPlaces, 200)).length, 2);
  await anya(ownPlaces, 404);
  const feed = await ilya('/library/feed', 200);
  assert.equal(feed.length, 2);
  assert.ok(feed.every(p => p.author === 'Катя'));
  const saved = await ilya('/library/saved', 200);
  assert.equal(saved.length, 2);
  assert.equal((await ilya('/library/map', 200)).length, 13);
  assert.equal((await ilya('/authors', 200)).length, 2);
  await ilya('/authors/' + feed[0].authorId + '/follow', 200, { following: false });
  await ilya('/places/' + saved[0].id + '/save', 200, { saved: false });
  assert.deepEqual(circles.map(c => c.name).sort(), ['Кофейни Питера', 'Куда сходить в Питере']);
  assert.deepEqual(await anya('/circles', 200), circles.map(forMember));
  await anya('/circles/' + personal.id + '/places', 404);
  assert.deepEqual(await visitor('/circles', 200), [personal]);
  assert.deepEqual(await visitor('/circles/' + personal.id + '/places', 200), []);

  const snapshots = new Map();
  for (const circle of circles) {
    const path = '/circles/' + circle.id + '/places';
    const places = await ilya(path, 200);
    assert.equal(places.length, circle.name === 'Кофейни Питера' ? 4 : 5);
    assert.ok(places.every(p => p.latitude > 59 && p.latitude < 60 && p.longitude > 30 && p.longitude < 31));
    assert.deepEqual(content(await anya(path, 200)), content(places));
    snapshots.set(path, places);
  }
  const [path, places] = snapshots.entries().next().value;
  const added = await ilya(path, 201, { name: 'Тест', address: 'Центр', comment: 'Новый совет' }, randomUUID());
  places.unshift(added);
  assert.deepEqual(content(await anya(path, 200)), content(places));
  demo();
  assert.deepEqual(await ilya('/circles', 200), all);
  assert.deepEqual(await ilya('/library/feed', 200), []);
  assert.equal((await ilya('/library/saved', 200)).length, 1);
  await ilya('/circles/' + personalList.id + '/delete', 200, {});
  demo();
  assert.deepEqual(await ilya('/circles', 200), circles);
  for (const [url, expected] of snapshots) assert.deepEqual(content(await anya(url, 200)), content(expected));
});

test('make demo refuses to take over an existing login', async t => {
  t.after(() => compose('down', '--volumes', '--rmi', 'local'));
  await start('--build');
  const user = client();
  const credentials = { login: 'ilya', password: randomUUID() };
  await user('/signup', 200, { name: 'Илья', ...credentials });
  assert.throws(demo, /Логин ilya уже занят/);
  await user('/login', 200, credentials);
  assert.deepEqual(await user('/circles', 200), []);
  await client()('/login', 401, { login: 'anya_demo', password: 'KudaDemo2026' });
});

test('membership, author identity and visibility follow the original recommendation', async t => {
  t.after(() => compose('down', '--volumes', '--rmi', 'local'));
  await start('--build');
  const owner = client(), reader = client(), guest = client();
  const signup = (request, login) => request('/signup', 200, { name: 'Саша', login, password: randomUUID() });
  const a = await signup(owner, 'alice');
  const b = await signup(reader, 'bob');
  const group = await owner('/circles', 201, { name: 'Круг' });
  assert.equal(group.ownerId, a.id);
  const c = '/circles/' + group.id;
  const join = token => reader('/join', 200, { token });
  assert.deepEqual(await join(group.invite), forMember(group));
  await reader(c + '/revoke', 404, {});
  await owner(c + '/revoke', 200, {});
  await reader('/join', 404, { token: group.invite });
  const token = (await owner('/circles', 200))[0].invite;
  assert.notEqual(token, group.invite);
  assert.equal((await reader(c + '/members', 200)).length, 2);
  await reader(c + '/remove/' + a.id, 404, {});
  await owner(c + '/remove/' + a.id, 404, {});
  await owner(c + '/edit', 404, { kind: 'public', name: 'Утечка' });
  const draft = { name: 'Кофе', address: 'Невский', comment: 'Фильтр', category: 'Кофейня',
    branchId: '12345', latitude: 59.93, longitude: 30.32 };
  const add = (request, path) => request(path + '/places', 201, draft, randomUUID());
  const first = await add(owner, c);
  const second = await add(reader, c);
  const path = id => '/places/' + id;
  const save = id => reader(path(id) + '/save', 200, { saved: true });
  assert.equal(first.branchId, '12345');
  await reader(path(first.id) + '/edit', 404, { comment: 'Чужой' });
  await reader(path(first.id) + '/delete', 404, {});
  await owner(path(second.id) + '/edit', 404, { comment: 'Чужой' });
  await save(first.id);
  await save(first.id);
  await owner(path(first.id) + '/edit', 200, { comment: 'Новый совет' });
  await owner('/me', 200, { name: 'Александра', bio: 'Гид', avatar: '🌿' });
  const saved = await reader('/library/saved', 200);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].author, 'Александра');
  assert.equal(saved[0].comment, 'Новый совет');
  await owner(c + '/remove/' + b.id, 200, {});
  await reader('/join', 404, { token });
  await reader(c + '/members', 404);
  await reader(c + '/places', 404);
  assert.deepEqual(await reader('/library/saved', 200), []);
  const mine = await reader('/library/mine', 200);
  assert.deepEqual(mine.map(p => p.id), [second.id]);
  assert.equal(mine[0].editable, false);
  await reader(path(second.id) + '/edit', 404, { comment: 'Нет прав' });
  await reader(path(second.id) + '/delete', 200, {});
  await join((await owner('/circles', 200))[0].invite);
  await owner(path((await add(reader, c)).id) + '/delete', 200, {});
  const privateList = await owner('/circles', 201, { name: 'Гид', kind: 'private' });
  assert.equal(privateList.invite, '');
  const list = '/circles/' + privateList.id;
  const post = await add(owner, list);
  const author = '/authors/' + a.id;
  await guest(author, 404);
  await reader(list + '/places', 404);
  await reader(path(post.id) + '/save', 404, { saved: true });
  await owner(list + '/edit', 200, { name: 'Прогулка', kind: 'public' });
  const profile = await guest(author, 200);
  assert.deepEqual(profile.places.map(p => p.id), [post.id]);
  assert.equal(profile.collections[0].name, 'Прогулка');
  assert.equal(profile.author.bio, 'Гид');
  assert.equal(profile.author.avatar, '🌿');
  const follow = following => reader(author + '/follow', 200, { following });
  await follow(true);
  await follow(true);
  assert.equal((await reader('/authors', 200))[0].following, true);
  assert.deepEqual((await reader('/library/feed', 200)).map(p => p.id), [post.id]);
  assert.deepEqual((await reader('/library/map', 200)).map(p => p.id), [post.id, first.id]);
  await save(post.id);
  await follow(false);
  assert.deepEqual(await reader('/library/feed', 200), []);
  assert.equal((await reader('/library/saved', 200)).length, 2);
  await reader(path(first.id) + '/save', 200, { saved: false });
  await follow(true);
  await owner(list + '/edit', 200, { name: 'Моё', kind: 'private' });
  await guest(author, 404);
  for (const scope of ['feed', 'saved']) assert.deepEqual(await reader('/library/' + scope, 200), []);
  await owner(list + '/delete', 200, {});
  await owner(list + '/places', 404);
});

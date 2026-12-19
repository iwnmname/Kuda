import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestBranches } from '../frontend/src/suggest.ts';

const center = { longitude: 30.32, latitude: 59.94 };

test('browser suggestions use the map key and return only usable branches', async t => {
  const signal = new AbortController().signal;
  const branch = { id: '123', type: 'branch', name: 'Кофе, кафе', name_ex: { primary: ' Кофе ' },
    point: { lat: 0, lon: 30 }, full_address_name: 'а'.repeat(81), address_name: ' Парк ' };
  t.mock.method(globalThis, 'fetch', (url, options) => {
    assert.equal(url.origin + url.pathname, 'https://catalog.api.2gis.com/3.0/suggests');
    assert.equal(url.searchParams.get('key'), 'map');
    assert.equal(url.searchParams.get('q'), 'Кофе & чай');
    assert.equal(url.searchParams.get('location'), '30.320000,59.940000');
    assert.equal(options.signal, signal);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return Response.json({ meta: { code: 200 }, result: { items: [
      branch, { ...branch, type: 'building' }, { ...branch, point: { lat: 91, lon: 30 } },
      { ...branch, point: null }, { ...branch, id: 'oops' }, { ...branch, address_name: '' },
    ] } });
  });
  assert.deepEqual(await suggestBranches('map', 'Кофе & чай', center, signal),
    [{ branchId: '123', name: 'Кофе', address: 'Парк', latitude: 0, longitude: 30 }]);
});

test('browser suggestions distinguish no matches from errors', async t => {
  const search = () => suggestBranches('map', 'Кофе', center, new AbortController().signal);
  let code = 404;
  t.mock.method(globalThis, 'fetch', () => Response.json({ meta: { code } }));
  assert.deepEqual(await search(), []);
  code = 403;
  await assert.rejects(search());
});

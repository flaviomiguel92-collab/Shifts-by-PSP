const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');

const json = (value, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { 'content-type': 'application/json' },
});
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
function runtime({ disk = { value: null }, userId = 'user-a', fetch = async () => json([]), failWrite = false, failOwnerWrite = false } = {}) {
  const values = new Map([['session_token', 'token-' + userId], ['session_owner', userId]]);
  const modules = new Map();
  const context = vm.createContext({
    console: { warn() {}, error() {} }, process: { env: { EXPO_PUBLIC_API_URL: 'https://example.test' } },
    setTimeout, clearTimeout, AbortController, Response, URLSearchParams, fetch,
  });
  function load(file) {
    file = path.resolve(__dirname, '..', file);
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} };
    modules.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const requireModule = (name) => {
      if (name === 'zustand') return { create: (initializer) => createStore(initializer) };
      if (name.endsWith('/helpers')) return { getCurrentMonth: () => '2026-11', getCurrentYear: () => '2026' };
      if (name.endsWith('/storage')) return { storage: {
        getItem: async (key) => values.get(key) ?? null,
        setItem: async (key, value) => {
          if (failOwnerWrite && key === 'session_owner') throw Error('quota');
          values.set(key, value);
        },
        removeItem: async (key) => values.delete(key),
      } };
      if (name.endsWith('/cacheStorage')) return { cacheStorage: {
        read: async () => disk.value,
        write: async (value) => { if (failWrite) throw Error('quota'); disk.value = value; },
        clear: async () => { disk.value = null; },
      } };
      return load(path.resolve(path.dirname(file), name + '.ts'));
    };
    vm.runInContext(`(function(require,module,exports){${code}\n})`, context)(requireModule, module, module.exports);
    return module.exports;
  }
  const cache = load('src/services/dataCache.ts');
  return { cache: cache.dataCache, status: cache.useCacheStatus, disk, values,
    api: load('src/services/api.ts'), auth: load('src/store/authStore.ts').useAuthStore,
    data: load('src/store/dataStore.ts').useDataStore };
}
const shift = { id: 'shift-1', user_id: 'user-a', date: '2026-11-10', shift_type: 'Diurno' };

const annualPage = (year, page) => `/api/gratified-entries?year=${year}&per_page=500&page=${page}`;
test('annual gratified entries include every page and restore separately from the calendar month', async () => {
  const entries = Array.from({ length: 573 }, (_, i) => ({ id: `entry-${i}`, date: i % 2 ? '2026-01-01' : '2026-11-01', value: 10 }));
  const requests = [];
  const a = runtime({ fetch: async (url) => {
    const query = new URL(url).searchParams;
    assert.equal(query.get('year'), '2026');
    assert.equal(query.get('per_page'), '500');
    const page = Number(query.get('page'));
    requests.push(page);
    return json(entries.slice((page - 1) * 500, page * 500));
  } });
  await a.cache.activate('user-a');
  await a.data.getState().fetchGratifiedYearEntries('2026');
  assert.deepEqual(requests, [1, 2]);
  assert.equal(a.data.getState().gratifiedEntriesByYear['2026'].length, 573);
  assert.equal(a.api.readCachedGratifiedYearEntries('2026').length, 573);
  await a.cache.put('/api/gratified-entries?month=2026-11', [entries[0]]);
  a.data.getState().hydrateCache();
  assert.equal(a.data.getState().gratifiedEntries.length, 1);
  assert.equal(a.data.getState().gratifiedEntriesByYear['2026'].length, 573);
  a.data.getState().clearSyncedCollections();
  assert.equal(Object.keys(a.data.getState().gratifiedEntriesByYear).length, 0);
});

test('monthly and incomplete annual caches are never treated as a complete year', async () => {
  const a = runtime();
  await a.cache.activate('user-a');
  const firstPage = Array.from({ length: 500 }, (_, i) => ({ id: `entry-${i}`, date: '2026-11-01', value: 1 }));
  await a.cache.put('/api/gratified-entries?month=2026-11', firstPage);
  assert.equal(a.api.readCachedGratifiedYearEntries('2026'), undefined);
  await a.cache.put(annualPage('2026', 1), firstPage);
  assert.equal(a.api.readCachedGratifiedYearEntries('2026'), undefined);
  await a.cache.put(annualPage('2026', 2), []);
  assert.equal(a.api.readCachedGratifiedYearEntries('2026').length, 500);
});

test('annual reads exclude other years even when an older server ignores the year filter', async () => {
  const a = runtime({ fetch: async () => json([
    { id: 'prior-year', date: '2025-12-31', value: 900 },
    { id: 'selected-year', date: '2026-01-01', value: 10 },
    { id: 'next-year', date: '2027-01-01', value: 800 },
  ]) });
  await a.cache.activate('user-a');
  const entries = await a.api.getGratifiedYearEntries('2026');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].id, 'selected-year');
  assert.equal(a.api.readCachedGratifiedYearEntries('2026').length, 1);
});

test('a failed later annual page preserves the last complete year in the store', async () => {
  const a = runtime({ fetch: async (url) => new URL(url).searchParams.get('page') === '1'
    ? json(Array.from({ length: 500 }, (_, i) => ({ id: `entry-${i}`, date: '2026-01-01', value: 1 })))
    : json({}, 503) });
  await a.cache.activate('user-a');
  a.data.setState({ gratifiedEntriesByYear: { '2026': [{ id: 'confirmed', value: 42 }] } });
  await assert.rejects(a.data.getState().fetchGratifiedYearEntries('2026'));
  assert.equal(a.data.getState().gratifiedEntriesByYear['2026'][0].id, 'confirmed');
  assert.equal(a.api.readCachedGratifiedYearEntries('2026'), undefined);
});

test('a failed annual refresh preserves the complete cached year instead of mixing page versions', async () => {
  const previous = Array.from({ length: 505 }, (_, i) => ({ id: `old-${i}`, date: '2026-01-01', value: 1 }));
  const a = runtime({ fetch: async (url) => new URL(url).searchParams.get('page') === '1'
    ? json(Array.from({ length: 500 }, (_, i) => ({ id: `new-${i}`, date: '2026-01-01', value: 10 })))
    : json({}, 503) });
  await a.cache.activate('user-a');
  await a.cache.put(annualPage('2026', 1), previous.slice(0, 500));
  await a.cache.put(annualPage('2026', 2), previous.slice(500));
  await assert.rejects(a.data.getState().fetchGratifiedYearEntries('2026'));
  assert.equal(a.api.readCachedGratifiedYearEntries('2026').reduce((sum, entry) => sum + entry.value, 0), 505);
  assert.equal(a.data.getState().gratifiedEntriesByYear['2026'][0].id, 'old-0');
});

test('a mutation during annual pagination prevents a mixed or stale annual result', async () => {
  const started = deferred(); const laterPage = deferred();
  const a = runtime({ fetch: async (url, init) => {
    if (init.method === 'DELETE') return json({ message: 'deleted' });
    const query = new URL(url).searchParams;
    if (query.get('page') === '1') return json(Array.from({ length: 500 }, (_, i) => ({ id: `entry-${i}`, date: '2026-01-01', value: 1 })));
    if (query.get('page') === '2') { started.resolve(); return laterPage.promise; }
    return json([]);
  } });
  await a.cache.activate('user-a');
  const request = a.api.getGratifiedYearEntries('2026');
  const rejected = assert.rejects(request, /alterad/);
  await started.promise;
  await a.api.deleteGratifiedEntryApi('entry-0');
  laterPage.resolve(json([]));
  await rejected;
});

test('logout while committing an annual copy cannot publish that year to the store', async () => {
  const a = runtime({ fetch: async () => json([{ id: 'private', date: '2026-01-01', value: 10 }]) });
  await a.cache.activate('user-a');
  const started = deferred(); const commit = deferred();
  const putPages = a.cache.putPages.bind(a.cache);
  a.cache.putPages = async (...args) => { started.resolve(); await commit.promise; return putPages(...args); };
  const request = a.data.getState().fetchGratifiedYearEntries('2026');
  const rejected = assert.rejects(request, /alterad/);
  await started.promise;
  await a.auth.getState().logout();
  commit.resolve();
  await rejected;
  assert.equal(Object.keys(a.data.getState().gratifiedEntriesByYear).length, 0);
  assert.equal(a.cache.peek(annualPage('2026', 1)), undefined);
});

test('mutation background refresh cannot repopulate annual pages individually', async () => {
  const requests = [];
  const a = runtime({ fetch: async (url) => { requests.push(url); return json([]); } });
  await a.cache.activate('user-a');
  await a.cache.putPages('/api/gratified-entries?year=2026&', [{
    key: annualPage('2026', 1), data: [{ id: 'entry-1', date: '2026-01-01', value: 10 }],
  }]);
  await a.api.deleteGratifiedEntryApi('entry-1');
  await new Promise(setImmediate);
  assert.ok(requests.every((url) => !url.includes('year=')));
  assert.equal(a.api.readCachedGratifiedYearEntries('2026'), undefined);
});

test('a new app restores scoped data and photographs before the server responds', async () => {
  const disk = { value: null };
  const old = runtime({ disk });
  await old.cache.activate('user-a');
  await old.cache.put('/api/shifts?month=2026-11', [shift]);
  await old.cache.put('/api/events', [{ id: 'older', date: '2026-11-10' }]);
  await old.cache.put('/api/events?month=2026-11', []);
  await old.cache.put('/api/occurrences', [{ id: 'occ-1', photos: ['data:image/png;base64,example'], witnesses: [] }]);
  const started = deferred(); const response = deferred();
  const reopened = runtime({ disk, fetch: () => { started.resolve(); return response.promise; } });
  const validation = reopened.auth.getState().checkAuth();
  await started.promise;
  assert.equal(reopened.auth.getState().isAuthenticated, true);
  assert.equal(reopened.data.getState().shifts[0].id, shift.id);
  assert.equal(reopened.data.getState().occurrences[0].photos.length, 1);
  assert.equal(reopened.data.getState().events.length, 0, 'an empty month must not fall back to stale all-month events');
  response.resolve(json({ user_id: 'user-a', name: 'Test', email: 'test@example.test' }));
  await validation;
});
test('a different account never receives the previous account snapshot', async () => {
  const a = runtime();
  await a.cache.activate('user-a');
  await a.cache.put('/api/occurrences', [{ id: 'private' }]);
  const b = runtime({ disk: a.disk, userId: 'user-b' });
  await b.cache.activate('user-b');
  assert.equal(b.cache.peek('/api/occurrences'), undefined);
  assert.equal(b.disk.value, null);
});
test('a credential changed in another tab cannot write a different user into this cache', async () => {
  const a = runtime();
  await a.cache.activate('user-a');
  await a.cache.put('/api/shifts', [shift]);
  const snapshot = a.disk.value;
  a.values.set('session_token', 'token-user-b');
  a.values.set('session_owner', 'user-b');
  await assert.rejects(a.api.getShifts(), /sessão mudou/);
  assert.equal(a.disk.value, snapshot);
});
test('logout clears snapshots, their owner binding and in-memory data', async () => {
  const a = runtime();
  await a.cache.activate('user-a');
  await a.cache.put('/api/shifts?month=2026-11', [shift]);
  a.data.getState().hydrateCache();
  await a.auth.getState().logout();
  assert.equal(a.disk.value, null);
  assert.equal(a.values.has('session_owner'), false);
  assert.equal(a.data.getState().shifts.length, 0);
});
test('successful deletion removes all cached scopes before returning to the UI', async () => {
  const a = runtime({ fetch: async (_, init) => {
    if (init.method === 'DELETE') return json({ message: 'deleted' });
    throw Error('offline during background refresh');
  } });
  await a.cache.activate('user-a');
  await a.cache.put('/api/occurrences', [{ id: 'occ-1', photos: ['large-photo'] }]);
  await a.cache.put('/api/occurrences/occ-1', { id: 'occ-1', photos: ['large-photo'] });
  await a.api.deleteOccurrence('occ-1');
  assert.equal(a.cache.peek('/api/occurrences'), undefined);
  assert.equal(a.cache.peek('/api/occurrences/occ-1'), undefined);
  assert.equal(a.disk.value, null);
});

test('occurrence validation errors expose the reason without the submitted input', async () => {
  const a = runtime({ fetch: async () => json({ detail: [{ msg: 'Data inválida', input: 'private-value' }] }, 422) });
  await assert.rejects(a.api.createOccurrence({ date: 'invalid' }), (error) => {
    assert.match(error.message, /Data inválida/);
    assert.ok(!error.message.includes('private-value'));
    return true;
  });
});

test('occurrence deletion exposes server errors and handles responses without JSON', async () => {
  const missing = runtime({ fetch: async () => json({ detail: 'Occurrence not found' }, 404) });
  await assert.rejects(missing.api.deleteOccurrence('missing'), /Occurrence not found/);
  const unavailable = runtime({ fetch: async () => new Response('Unavailable', { status: 503 }) });
  await assert.rejects(unavailable.api.deleteOccurrence('occ-1'), /503/);
});
test('an authoritative empty response replaces the last populated copy', async () => {
  const a = runtime({ fetch: async () => json([]) });
  await a.cache.activate('user-a');
  await a.cache.put('/api/shifts?month=2026-11', [shift]);
  const result = await a.api.getShifts('2026-11');
  assert.equal(result.length, 0);
  assert.equal(a.cache.peek('/api/shifts?month=2026-11').length, 0);
});
test('cached shift types deleted on the server are not uploaded again', async () => {
  const methods = [];
  const a = runtime({ fetch: async (_, init) => { methods.push(init.method || 'GET'); return json([]); } });
  await a.cache.activate('user-a');
  await a.cache.put('/api/shift-types', [{ id: 'server-type', name: 'Old', color: '#000' }]);
  a.data.getState().hydrateCache();
  await a.data.getState().fetchShiftTypes();
  assert.equal(a.data.getState().shiftTypes.length, 0);
  assert.equal(methods.includes('POST'), false);
});
test('a queued old-owner write cannot populate a new account snapshot', async () => {
  const a = runtime();
  await a.cache.activate('user-a');
  const oldEpoch = a.cache.epoch;
  await a.cache.activate('user-b');
  await a.cache.put('/api/occurrences', [{ id: 'private-a' }], oldEpoch);
  assert.equal(a.cache.peek('/api/occurrences'), undefined);
  assert.equal(a.disk.value, null);
});
for (const failure of [async () => { throw Error('offline'); }, async () => json({}, 503)]) {
  test('network/server failure keeps the last confirmed data and timestamp', async () => {
    const a = runtime({ fetch: failure });
    await a.cache.activate('user-a');
    await a.cache.put('/api/shifts?month=2026-11', [shift]);
    const updated = a.status.getState().lastUpdated;
    const result = await a.api.getShifts('2026-11');
    assert.equal(result[0].id, shift.id);
    assert.equal(a.status.getState().lastUpdated, updated);
  });
}
test('401 never falls back to cached private data and removes the durable copy', async () => {
  const a = runtime({ fetch: async () => json({}, 401) });
  await a.cache.activate('user-a');
  await a.cache.put('/api/shifts?month=2026-11', [shift]);
  await assert.rejects(a.api.getShifts('2026-11'));
  assert.equal(a.disk.value, null);
  assert.equal(a.auth.getState().isAuthenticated, false);
});
test('disk quota failure does not fail a successful server request', async () => {
  const a = runtime({ failWrite: true, fetch: async () => json([shift]) });
  await a.cache.activate('user-a');
  assert.equal((await a.api.getShifts('2026-11'))[0].id, shift.id);
  assert.ok(a.status.getState().error);
  assert.equal(a.disk.value, null);
});
test('failure to persist cache ownership does not block an otherwise valid session', async () => {
  const a = runtime({ failOwnerWrite: true, fetch: async () => json({ user_id: 'user-a', name: 'Test', email: 'test@example.test' }) });
  a.values.delete('session_owner');
  assert.equal(await a.auth.getState().checkAuth(), true);
  assert.equal(a.auth.getState().status, 'authenticated');
  assert.equal(a.cache.owner, null);
  assert.ok(a.status.getState().error);
});
test('corrupt/expired snapshots are ignored', async () => {
  for (const value of ['{broken', JSON.stringify({ version: 1, owner: 'user-a', entries: [
    { key: '/api/shifts', data: [shift], updatedAt: Date.now() - 31 * 86400_000 },
  ] })]) {
    const a = runtime({ disk: { value } });
    await a.cache.activate('user-a');
    assert.equal(a.cache.peek('/api/shifts'), undefined);
  }
});
test('oversized entries and old scopes do not exceed the storage budget', async () => {
  const a = runtime();
  await a.cache.activate('user-a');
  await a.cache.put('/api/occurrences', ['x'.repeat(14 * 1024 * 1024)]);
  assert.equal(a.cache.peek('/api/occurrences'), undefined);
  for (let i = 0; i < 65; i++) await a.cache.put('/api/shifts?scope=' + i, [shift]);
  assert.equal(a.cache.keys().length, 60);
  assert.ok(a.disk.value.length * 2 <= 25 * 1024 * 1024);
});
test('a delayed response cannot recreate a snapshot invalidated by a mutation', async () => {
  const started = deferred(); const response = deferred(); let first = true;
  const a = runtime({ fetch: async (_, init) => {
    if (init.method === 'DELETE') return json({ message: 'deleted' });
    if (first) { first = false; started.resolve(); return response.promise; }
    return json([]);
  } });
  await a.cache.activate('user-a');
  await a.cache.put('/api/shifts?month=2026-11', [shift]);
  const request = a.api.getShifts('2026-11');
  await started.promise;
  await a.api.deleteShift(shift.id);
  response.resolve(json([shift]));
  await assert.rejects(request, /alterados/);
  assert.notEqual(a.cache.peek('/api/shifts?month=2026-11')?.[0]?.id, shift.id);
});
test('the last visited month is restored and switching month displays its cache immediately', async () => {
  const response = deferred();
  const a = runtime({ fetch: () => response.promise });
  await a.cache.activate('user-a');
  await a.cache.put('/api/shifts?month=2026-11', [shift]);
  await a.cache.put('/api/shifts?month=2026-12', [{ ...shift, id: 'dec', date: '2026-12-01' }]);
  a.data.getState().hydrateCache();
  assert.equal(a.data.getState().currentMonth, '2026-12');
  a.data.getState().setCurrentMonth('2026-11');
  const request = a.data.getState().fetchShifts('2026-11');
  assert.equal(a.data.getState().shifts[0].id, shift.id);
  response.resolve(json([shift]));
  await request;
});
test('clearing the local copy does not delete server data and permits future caching', async () => {
  let requests = 0;
  const a = runtime({ fetch: async () => { requests++; return json([shift]); } });
  await a.cache.activate('user-a');
  await a.cache.put('/api/shifts', [shift]);
  await a.cache.clearCopy();
  assert.equal(a.disk.value, null);
  assert.equal(requests, 0);
  assert.equal(a.cache.owner, 'user-a');
  await a.api.getShifts();
  assert.equal(a.cache.peek('/api/shifts')[0].id, shift.id);
});
test('failed writes are never queued for offline replay', async () => {
  const methods = [];
  const a = runtime({ fetch: async (_, init) => { methods.push(init.method); throw Error('offline'); } });
  await a.cache.activate('user-a');
  await a.cache.put('/api/shifts?month=2026-11', [shift]);
  await assert.rejects(a.api.createShift({ date: '2026-11-12', shift_type: 'Diurno' }));
  assert.equal(methods.length, 1);
  assert.equal(methods[0], 'POST');
  assert.equal(a.cache.peek('/api/shifts?month=2026-11').length, 1);
});
test('failed edits/deletes leave confirmed store data intact', async () => {
  const a = runtime({ fetch: async () => { throw Error('offline'); } });
  await a.cache.activate('user-a');
  a.data.setState({ cycles: [{ id: 'cycle-1', name: 'Original', pattern: [] }],
    shiftTypes: [{ id: 'type-1', name: 'Original', color: '#000' }],
    gratifiedEntries: [{ id: 'entry-1', date: '2026-11-14' }] });
  await assert.rejects(a.data.getState().deleteCycle('cycle-1'));
  await assert.rejects(a.data.getState().updateCycle('cycle-1', { name: 'Changed' }));
  await assert.rejects(a.data.getState().deleteShiftType('type-1'));
  await assert.rejects(a.data.getState().updateShiftType('type-1', { name: 'Changed' }));
  await assert.rejects(a.data.getState().deleteGratifiedEntry('entry-1'));
  assert.equal(a.data.getState().cycles[0].name, 'Original');
  assert.equal(a.data.getState().shiftTypes[0].name, 'Original');
  assert.equal(a.data.getState().gratifiedEntries.length, 1);
});

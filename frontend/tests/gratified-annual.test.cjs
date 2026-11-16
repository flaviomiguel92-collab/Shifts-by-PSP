const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');

const copy = (value) => JSON.parse(JSON.stringify(value));
const settle = () => new Promise(setImmediate);
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
const entry = (id, date, value) => ({ id, date, value, name: `Gratificado ${id}` });
const january = entry('jan', '2026-01-12', 100);
const november = entry('nov', '2026-11-09', 75);
const december = entry('dec', '2026-12-19', 25);
const previous = entry('previous', '2025-12-31', 999);
const next = entry('next', '2027-01-01', 300);

// Render the real screen and execute its event handlers with persistent hooks.
// The real store owns both monthly and annual data; only native UI and API I/O
// are replaced, so a month-only annual source fails these regressions.
function runtime({ monthly = [november], annual = [january, november, december, previous, next], savedYears = {}, yearResponse } = {}) {
  const modules = new Map();
  const values = new Map();
  const calls = { years: [], exports: [], success: [], errors: [] };
  let server = copy(annual);
  let annualResponse = yearResponse;
  let active;
  const react = {
    createElement(type, props, ...children) {
      return { type, props: { ...props, children: children.flat(Infinity) } };
    },
    useState(initial) {
      const frame = active; const index = frame.index++;
      if (!(index in frame.hooks)) frame.hooks[index] = typeof initial === 'function' ? initial() : initial;
      return [frame.hooks[index], (value) => {
        frame.hooks[index] = typeof value === 'function' ? value(frame.hooks[index]) : value;
      }];
    },
    useRef(initial) {
      const frame = active; const index = frame.index++;
      if (!(index in frame.hooks)) frame.hooks[index] = { current: initial };
      return frame.hooks[index];
    },
    useMemo(factory, dependencies) {
      const frame = active; const index = frame.index++;
      const old = frame.hooks[index];
      if (!old || dependencies.some((value, i) => !Object.is(value, old.dependencies[i]))) {
        frame.hooks[index] = { value: factory(), dependencies };
      }
      return frame.hooks[index].value;
    },
    useEffect(effect, dependencies) {
      const frame = active; const index = frame.index++;
      const old = frame.hooks[index];
      if (!old || !dependencies || dependencies.some((value, i) => !Object.is(value, old.dependencies[i]))) {
        frame.hooks[index] = { dependencies, cleanup: old?.cleanup };
        frame.effects.push(() => {
          frame.hooks[index].cleanup?.();
          frame.hooks[index].cleanup = effect();
        });
      }
    },
  };
  const api = {
    readCachedData: () => undefined,
    readCachedGratifiedYearEntries: () => undefined,
    getGratifiedYearEntries: async (year) => {
      calls.years.push(year);
      return annualResponse ? annualResponse(year) : copy(server.filter((item) => item.date.startsWith(`${year}-`)));
    },
    getGratifiedEntries: async (month) => copy(server.filter((item) => !month || item.date.startsWith(month))),
    createGratifiedEntryApi: async (data) => {
      const created = { id: 'created', ...copy(data) };
      server.push(created);
      return created;
    },
    deleteGratifiedEntryApi: async (id) => { server = server.filter((item) => item.id !== id); },
    resetGratifiedEntries: async () => { server = []; },
  };
  const context = vm.createContext({ console: { warn() {}, error() {} } });
  const native = Object.fromEntries(['View', 'Text', 'ScrollView', 'TouchableOpacity', 'TextInput', 'SafeAreaView'].map((name) => [name, name]));
  Object.assign(native, { Platform: { OS: 'web' }, StyleSheet: { create: (styles) => styles } });
  function load(relative) {
    const file = path.resolve(__dirname, '..', relative);
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} };
    modules.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
    }).outputText;
    const requireModule = (name) => {
      if (name === 'react') return react;
      if (name === 'react-native') return native;
      if (name === '@expo/vector-icons') return { Ionicons: 'Ionicons' };
      if (name === 'zustand') return { create(initializer) {
        const store = createStore(initializer);
        return Object.assign((selector) => selector ? selector(store.getState()) : store.getState(), store);
      } };
      if (name.endsWith('/services/api')) return api;
      if (name.endsWith('/store/authStore')) return { useAuthStore: (selector) => selector({ status: 'authenticated' }) };
      if (name.endsWith('/services/dataCache')) return { dataCache: { keys: () => [], clearCopy: async () => {}, epoch: 1, generation: () => 0 } };
      if (name.endsWith('/theme/themes')) return { useTheme: () => ({ isDark: true }) };
      if (name.endsWith('/utils/helpers')) return {
        getCurrentMonth: () => '2026-11', getCurrentYear: () => '2026',
        formatCurrency: (value) => `${Number(value).toFixed(2)} €`, formatMonth: (month) => month,
      };
      if (name.endsWith('/utils/storage')) return { storage: {
        getItem: async (key) => values.get(key) ?? null,
        setItem: async (key, value) => { values.set(key, value); },
        removeItem: async (key) => { values.delete(key); },
      } };
      if (name.endsWith('/utils/holidays')) return { getHolidaysMap: () => new Map() };
      if (name.endsWith('/utils/toast')) return { toast: {
        success: (message) => calls.success.push(message), error: (message) => calls.errors.push(message),
      } };
      if (name.endsWith('/utils/exportUtils')) return { exportGratifiedToXLSX: async (entries, year) => calls.exports.push({ entries: copy(entries), year }) };
      if (name.endsWith('/GratifiedModal')) return { GratifiedModal: 'GratifiedModal' };
      if (name.endsWith('/ui/FAB')) return { FAB: 'FAB' };
      const resolved = path.resolve(path.dirname(file), name);
      return load(fs.existsSync(resolved + '.tsx') ? resolved + '.tsx' : resolved + '.ts');
    };
    vm.runInContext(`(function(require,module,exports){${code}\n})`, context)(requireModule, module, module.exports);
    return module.exports;
  }
  const data = load('src/store/dataStore.ts').useDataStore;
  data.setState({ gratifiedEntries: copy(monthly), gratifiedEntriesByYear: copy(savedYears) });
  const Screen = load('app/(tabs)/gratificados.tsx').default;
  function mount() {
    const frame = { hooks: [], index: 0, effects: [] };
    return { render() {
      active = frame; frame.index = 0;
      const tree = Screen();
      active = undefined;
      for (const effect of frame.effects.splice(0)) effect();
      return tree;
    } };
  }
  return { calls, data, mount, api, respond: (response) => { annualResponse = response; } };
}

function nodes(tree, predicate = () => true) {
  if (!tree || typeof tree !== 'object' || tree.props?.visible === false) return [];
  return [...(predicate(tree) ? [tree] : []), ...(tree.props?.children || []).flatMap((child) => nodes(child, predicate))];
}
function textOf(tree) {
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree);
  return (tree?.props?.children || []).map(textOf).join('');
}
function one(view, predicate, label) {
  const found = nodes(view.render(), predicate);
  assert.equal(found.length, 1, `Expected one ${label}; found ${found.length}`);
  return found[0];
}
function kpi(view, label) {
  const box = one(view, (node) => node.type === 'View'
    && node.props.children.some((child) => child?.type === 'Text' && textOf(child) === label), `KPI ${label}`);
  const labels = box.props.children.filter((child) => child?.type === 'Text');
  return textOf(labels[labels.findIndex((node) => textOf(node) === label) + 1]);
}
const button = (view, label) => one(view,
  (node) => node.type === 'TouchableOpacity' && textOf(node) === label, `button ${label}`);
const iconButton = (view, name) => one(view,
  (node) => node.type === 'TouchableOpacity' && nodes(node, (child) => child.type === 'Ionicons' && child.props.name === name).length,
  `button with ${name}`);
const errors = (view) => nodes(view.render(), (node) => node.props.accessibilityRole === 'alert').map(textOf).join(' ');
async function screen(r) { const view = r.mount(); view.render(); await settle(); return view; }

test('annual total includes every month of the selected year while monthly data stays scoped', async () => {
  const r = runtime();
  const view = await screen(r);
  assert.equal(kpi(view, 'Total ganho'), '75.00 €');
  assert.equal(kpi(view, 'Total anual'), '200.00 €');
  assert.equal(kpi(view, 'Qtd. anual'), '3');
  assert.ok(textOf(view.render()).includes('2026-01'), 'annual chart includes a different month from the calendar');
  assert.ok(!textOf(view.render()).includes('2025-12'), 'the previous year is excluded');
  assert.deepEqual(r.calls.years, ['2026']);
  assert.deepEqual(r.data.getState().gratifiedEntries.map((item) => item.id), ['nov']);
  r.data.setState({ currentMonth: '2026-12', gratifiedEntries: [december] });
  view.render(); await settle();
  assert.equal(kpi(view, 'Total ganho'), '25.00 €');
  assert.equal(kpi(view, 'Total anual'), '200.00 €');
  assert.equal(kpi(view, 'Qtd. anual'), '3');
});

test('December to January navigation changes the annual year even when global currentYear is stale', async () => {
  const r = runtime({ monthly: [december] });
  r.data.setState({ currentMonth: '2026-12', currentYear: '2026' });
  const view = await screen(r);
  iconButton(view, 'chevron-forward').props.onPress();
  view.render(); await settle();
  assert.equal(r.data.getState().currentMonth, '2027-01');
  assert.equal(kpi(view, 'Total anual'), '300.00 €');
  assert.equal(kpi(view, 'Qtd. anual'), '1');
  assert.ok(r.calls.years.includes('2027'));
});

test('a pending annual query shows no partial monthly amount as the annual total', async () => {
  const pending = deferred();
  const r = runtime({ yearResponse: () => pending.promise });
  const view = await screen(r);
  assert.equal(kpi(view, 'Total ganho'), '75.00 €');
  assert.equal(kpi(view, 'Total anual'), '—');
  assert.equal(kpi(view, 'Qtd. anual'), '—');
  assert.ok(textOf(view.render()).includes('A carregar resumo anual'));
  pending.resolve([january, november]); await settle();
  assert.equal(kpi(view, 'Total anual'), '175.00 €');
});

test('an annual error remains visible and retry loads the complete year without changing monthly rows', async () => {
  const r = runtime({ yearResponse: async () => { throw Error('offline'); } });
  const view = await screen(r);
  assert.equal(kpi(view, 'Total anual'), '—');
  assert.ok(errors(view));
  r.respond(async () => [january, november]);
  button(view, 'Tentar novamente').props.onPress();
  view.render(); await settle();
  assert.equal(kpi(view, 'Total anual'), '175.00 €');
  assert.equal(kpi(view, 'Total ganho'), '75.00 €');
  assert.equal(errors(view), '');
});

test('a failed refresh keeps the last complete annual result and a confirmed empty year displays zero', async () => {
  const r = runtime({ savedYears: { '2026': [january, november] }, yearResponse: async () => { throw Error('offline'); } });
  const view = await screen(r);
  assert.equal(kpi(view, 'Total anual'), '175.00 €');
  assert.ok(errors(view));
  r.respond(async () => []);
  button(view, 'Tentar novamente').props.onPress();
  view.render(); await settle();
  assert.equal(kpi(view, 'Total anual'), '0.00 €');
  assert.equal(kpi(view, 'Qtd. anual'), '0');
});

test('a delayed previous-year query cannot replace the selected year total', async () => {
  const pending = deferred();
  const r = runtime({ yearResponse: (year) => year === '2026' ? pending.promise : Promise.resolve([next]) });
  const view = await screen(r);
  r.data.getState().setCurrentMonth('2027-01');
  view.render(); await settle();
  assert.equal(kpi(view, 'Total anual'), '300.00 €');
  pending.resolve([january, november]); await settle();
  assert.equal(kpi(view, 'Total anual'), '300.00 €');
});

test('confirmed creation and deletion update loaded annual years independently of the monthly collection', async () => {
  const r = runtime({ savedYears: { '2026': [january, november], '2025': [previous] } });
  await r.data.getState().createGratifiedEntry({ date: '2026-12-20', name: 'Novo', value: 40 });
  assert.equal(r.data.getState().gratifiedEntriesByYear['2026'].reduce((sum, item) => sum + item.value, 0), 215);
  assert.deepEqual(r.data.getState().gratifiedEntriesByYear['2025'].map((item) => item.id), ['previous']);
  await r.data.getState().deleteGratifiedEntry('created');
  assert.equal(r.data.getState().gratifiedEntriesByYear['2026'].reduce((sum, item) => sum + item.value, 0), 175);
  r.api.deleteGratifiedEntryApi = async () => { throw Error('offline'); };
  await assert.rejects(r.data.getState().deleteGratifiedEntry('nov'));
  assert.equal(r.data.getState().gratifiedEntriesByYear['2026'].length, 2);
});

test('logout/reset paths clear annual server data along with monthly data', async () => {
  for (const action of ['clearSyncedCollections', 'resetGratifiedData', 'resetData']) {
    const r = runtime({ savedYears: { '2026': [january, november] } });
    await r.data.getState()[action]();
    assert.deepEqual(Object.keys(r.data.getState().gratifiedEntriesByYear), [], action);
    assert.equal(r.data.getState().gratifiedEntries.length, 0, action);
  }
});

test('Excel receives complete selected-year rows rather than the loaded monthly subset', async () => {
  const r = runtime({ yearResponse: async () => [january, november, december, previous] });
  const view = await screen(r);
  await button(view, 'Excel').props.onPress();
  assert.equal(r.calls.exports.length, 1);
  assert.equal(r.calls.exports[0].year, '2026');
  assert.deepEqual(r.calls.exports[0].entries.map((item) => item.id).sort(), ['dec', 'jan', 'nov']);
  r.respond(async () => { throw Error('offline'); });
  await button(view, 'Excel').props.onPress();
  assert.equal(r.calls.exports.length, 1, 'a failed annual fetch must not export partial monthly data');
  assert.ok(r.calls.errors.includes('Erro ao exportar Excel'));
});

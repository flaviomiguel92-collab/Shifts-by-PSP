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
const occurrence = (data = {}) => ({
  id: 'occ-1', user_id: 'user-a', date: '2026-11-16', time: '09:30',
  location: 'Local de teste', description: 'Descrição de teste', classification: 'Teste',
  status: 'rascunho', photos: [], suspects: [], witnesses: [], victims: [], ...data,
});

// Execute the real JSX components and store with only the native UI, hooks and
// network boundary substituted. Each render preserves hooks; events below are
// the handlers returned by the components, not copies of their implementation.
function runtime({ initial = [], classifications = [], create, remove, platform = 'web' } = {}) {
  const modules = new Map();
  const values = new Map([['occurrence_classifications', JSON.stringify(classifications)]]);
  const calls = { create: [], remove: [], browserConfirm: 0 };
  let server = copy(initial);
  let active;
  const react = {
    createElement(type, props, ...children) {
      return { type, props: { ...props, children: children.flat(Infinity) } };
    },
    useState(initialValue) {
      const frame = active;
      const index = frame.index++;
      if (!(index in frame.hooks)) {
        frame.hooks[index] = typeof initialValue === 'function' ? initialValue() : initialValue;
      }
      return [frame.hooks[index], (next) => {
        frame.hooks[index] = typeof next === 'function' ? next(frame.hooks[index]) : next;
      }];
    },
    useRef(initialValue) {
      const frame = active;
      const index = frame.index++;
      if (!(index in frame.hooks)) frame.hooks[index] = { current: initialValue };
      return frame.hooks[index];
    },
    useEffect(effect, dependencies) {
      const frame = active;
      const index = frame.index++;
      const previous = frame.hooks[index];
      if (!previous || !dependencies || dependencies.some((value, i) => !Object.is(value, previous[i]))) {
        frame.hooks[index] = dependencies;
        frame.effects.push(effect);
      }
    },
  };
  const api = {
    async createOccurrence(data) {
      calls.create.push(copy(data));
      const result = create ? await create(data) : occurrence(data);
      server.unshift(copy(result));
      return result;
    },
    async deleteOccurrence(id) {
      calls.remove.push(id);
      if (remove) await remove(id);
      server = server.filter((item) => item.id !== id);
    },
    getOccurrences: async () => copy(server),
    getOccurrence: async (id) => copy(server.find((item) => item.id === id)),
    apiFetch() { throw Error('Occurrence creation must use the shared store/API path'); },
  };
  const context = vm.createContext({
    console: { error() {}, warn() {} },
    process: { env: { EXPO_PUBLIC_API_URL: 'https://example.test' } },
    window: { confirm() { calls.browserConfirm++; throw Error('Use the in-app confirmation'); } },
  });
  const native = Object.fromEntries([
    'View', 'Text', 'ScrollView', 'TouchableOpacity', 'TextInput', 'Modal', 'SafeAreaView', 'RefreshControl',
  ].map((name) => [name, name]));
  Object.assign(native, {
    Platform: { OS: platform }, StyleSheet: { create: (styles) => styles },
    Alert: { alert() {}, prompt() {} },
  });
  function load(relative) {
    const file = path.resolve(__dirname, '..', relative);
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} };
    modules.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React, esModuleInterop: true,
      },
    }).outputText;
    const requireModule = (name) => {
      if (name === 'react') return react;
      if (name === 'react-native') return native;
      if (name === '@expo/vector-icons') return { Ionicons: 'Ionicons' };
      if (name === 'expo-print' || name === 'expo-sharing') return {};
      if (name === 'zustand') return { create(initializer) {
        const store = createStore(initializer);
        return Object.assign((selector) => selector(store.getState()), store);
      } };
      if (name.endsWith('/services/api')) return api;
      if (name.endsWith('/store/authStore')) return { useAuthStore: (selector) => selector({ status: 'authenticated' }) };
      if (name.endsWith('/services/dataCache')) return { dataCache: { keys: () => [] } };
      if (name.endsWith('/theme/themes')) return { useTheme: () => ({ isDark: true }) };
      if (name.endsWith('/utils/helpers')) return {
        getCurrentMonth: () => '2026-11', getCurrentYear: () => '2026', formatDate: (date) => date,
      };
      if (name.endsWith('/utils/storage')) return { storage: {
        getItem: async (key) => values.get(key) ?? null,
        setItem: async (key, value) => { values.set(key, value); },
      } };
      if (name.endsWith('/PhotoGallery')) return { PhotoGallery: 'PhotoGallery' };
      if (name.endsWith('/PersonFormModal')) return { PersonFormModal: 'PersonFormModal' };
      if (name.endsWith('/HeaderWithBack')) return { HeaderWithBack: 'HeaderWithBack' };
      const resolved = path.resolve(path.dirname(file), name);
      return load(fs.existsSync(resolved + '.tsx') ? resolved + '.tsx' : resolved + '.ts');
    };
    vm.runInContext(`(function(require,module,exports){${code}\n})`, context)(requireModule, module, module.exports);
    return module.exports;
  }
  const data = load('src/store/dataStore.ts').useDataStore;
  data.setState({ occurrences: copy(initial) });
  const CreateOccurrenceModal = load('src/components/occurrence/CreateOccurrenceModal.tsx').CreateOccurrenceModal;
  const Screen = load('app/(tabs)/patrulha/ocorrencias.tsx').default;
  function mount(Component, props = {}) {
    const frame = { hooks: [], index: 0, effects: [], props };
    return {
      render() {
        frame.index = 0;
        active = frame;
        const tree = Component(frame.props);
        active = undefined;
        for (const effect of frame.effects.splice(0)) effect();
        return tree;
      },
    };
  }
  return { calls, data, mount, CreateOccurrenceModal, Screen };
}

function nodes(tree, predicate = () => true) {
  if (!tree || typeof tree !== 'object' || tree.props?.visible === false) return [];
  return [ ...(predicate(tree) ? [tree] : []),
    ...(tree.props?.children || []).flatMap((child) => nodes(child, predicate)) ];
}
function textOf(tree) {
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree);
  return (tree?.props?.children || []).map(textOf).join('');
}
function one(view, predicate, description) {
  const found = nodes(view.render(), predicate);
  assert.equal(found.length, 1, `Expected one ${description}; found ${found.length}`);
  return found[0];
}
const button = (view, label) => one(view,
  (node) => node.type === 'TouchableOpacity' && textOf(node) === label, `button '${label}'`);
const iconButton = (view, name) => one(view,
  (node) => node.type === 'TouchableOpacity' && nodes(node, (child) => child.type === 'Ionicons' && child.props.name === name).length,
  `button with '${name}' icon`);
const field = (view, placeholder) => one(view,
  (node) => node.type === 'TextInput' && node.props.placeholder === placeholder, `input '${placeholder}'`);
const errors = (view) => nodes(view.render(), (node) => node.props.accessibilityRole === 'alert').map(textOf).join(' ');
const detailIsOpen = (view) => nodes(view.render(), (node) => node.type === 'Modal' && textOf(node).includes('Boletim')).length === 1;
function fill(view, { location = ' Local preenchido ', description = ' Descrição preenchida ', classification = ' Tipificação escrita ' } = {}) {
  field(view, 'Endereço ou descrição do local').props.onChangeText(location);
  field(view, 'Descreva a ocorrência...').props.onChangeText(description);
  field(view, 'Adicionar tipificação').props.onChangeText(classification);
}
async function createForm(runtime, callbacks = {}) {
  const view = runtime.mount(runtime.CreateOccurrenceModal, { visible: true, onClose() {}, onCreated() {}, ...callbacks });
  view.render();
  await settle();
  return view;
}
async function openDetail(runtime) {
  const view = runtime.mount(runtime.Screen);
  view.render();
  await settle();
  one(view, (node) => node.type === 'TouchableOpacity' && node.props.key === 'occ-1', 'occurrence card').props.onPress();
  assert.ok(detailIsOpen(view));
  return view;
}

test('typed classification creates through the store and closes before notifying the screen', async () => {
  const r = runtime({ classifications: ['Tipificação anterior'] });
  const order = [];
  const view = await createForm(r, { onClose: () => order.push('close'), onCreated: () => order.push('created') });
  button(view, 'Tipificação anterior').props.onPress();
  fill(view);
  field(view, 'YYYY-MM-DD').props.onChangeText(' 2026-11-16 ');
  field(view, 'HH:MM').props.onChangeText(' 09:30 ');
  await button(view, 'Criar Ocorrência').props.onPress();
  assert.equal(r.calls.create.length, 1);
  assert.equal(r.calls.create[0].classification, 'Tipificação escrita');
  assert.equal(r.calls.create[0].location, 'Local preenchido');
  assert.equal(r.calls.create[0].description, 'Descrição preenchida');
  assert.equal(r.calls.create[0].date, '2026-11-16');
  assert.equal(r.calls.create[0].time, '09:30');
  assert.deepEqual(order, ['close', 'created']);
  assert.equal(r.data.getState().occurrences.length, 1);
});

test('missing required values show an inline error and keep form values', async () => {
  const r = runtime();
  let closed = false;
  const view = await createForm(r, { onClose: () => { closed = true; } });
  fill(view, { location: '   ' });
  await button(view, 'Criar Ocorrência').props.onPress();
  assert.equal(r.calls.create.length, 0);
  assert.ok(errors(view), 'validation must be visible without a browser alert');
  assert.equal(field(view, 'Descreva a ocorrência...').props.value, ' Descrição preenchida ');
  assert.equal(field(view, 'Adicionar tipificação').props.value, ' Tipificação escrita ');
  assert.equal(closed, false);
});

test('failed creation displays the error and preserves every entered field for retry', async () => {
  const r = runtime({ create: async () => { throw Error('Servidor indisponível'); } });
  let closed = false;
  const view = await createForm(r, { onClose: () => { closed = true; } });
  fill(view);
  const before = nodes(view.render(), (node) => node.type === 'TextInput').map((node) => node.props.value);
  await button(view, 'Criar Ocorrência').props.onPress();
  assert.equal(r.calls.create.length, 1);
  assert.ok(errors(view));
  assert.deepEqual(nodes(view.render(), (node) => node.type === 'TextInput').map((node) => node.props.value), before);
  assert.equal(r.data.getState().occurrences.length, 0);
  assert.equal(closed, false);
  assert.equal(button(view, 'Criar Ocorrência').props.disabled, false);
});

test('a pending creation disables submission and prevents another request', async () => {
  const pending = deferred();
  const r = runtime({ create: () => pending.promise });
  const view = await createForm(r);
  fill(view);
  const submit = button(view, 'Criar Ocorrência').props.onPress;
  const request = submit();
  await submit(); // A second tap can arrive before React renders the disabled state.
  const submitting = one(view, (node) => node.type === 'TouchableOpacity' && node.props.disabled && textOf(node).includes('criar'), 'disabled create button');
  await submitting.props.onPress();
  assert.equal(r.calls.create.length, 1);
  assert.equal(r.data.getState().occurrences.length, 0);
  pending.resolve(occurrence());
  await request;
  assert.equal(r.data.getState().occurrences.length, 1);
});

test('creating from Patrulha displays the stored occurrence once and opens its detail', async () => {
  const r = runtime();
  const screen = r.mount(r.Screen);
  screen.render();
  await settle();
  const snapshots = [];
  r.data.subscribe((state) => snapshots.push(state.occurrences.map((item) => item.id)));
  iconButton(screen, 'add').props.onPress();
  const modal = one(screen, (node) => node.type === r.CreateOccurrenceModal, 'create modal');
  const form = await createForm(r, modal.props);
  fill(form);
  await button(form, 'Criar Ocorrência').props.onPress();
  await settle();
  assert.equal(r.calls.create.length, 1);
  assert.ok(snapshots.every((ids) => new Set(ids).size === ids.length), 'creation callback must not prepend a duplicate');
  assert.equal(r.data.getState().occurrences.length, 1);
  assert.ok(detailIsOpen(screen));
  assert.equal(nodes(screen.render(), (node) => node.type === r.CreateOccurrenceModal).length, 0, 'creation form is closed');
});

test('iOS waits for native create-modal dismissal before opening the new detail, once', async () => {
  const r = runtime({ platform: 'ios' });
  const screen = r.mount(r.Screen);
  screen.render();
  await settle();
  iconButton(screen, 'add').props.onPress();
  const modal = one(screen, (node) => node.type === r.CreateOccurrenceModal, 'create modal');
  const form = await createForm(r, modal.props);
  const nativeModal = one(form, (node) => node.type === 'Modal', 'native create modal');
  assert.equal(typeof nativeModal.props.onDismiss, 'function', 'screen handoff reaches the native Modal');
  fill(form);
  await button(form, 'Criar Ocorrência').props.onPress();
  assert.equal(r.calls.create.length, 1);
  assert.equal(r.data.getState().occurrences.length, 1);
  assert.equal(detailIsOpen(screen), false, 'native create sheet must finish dismissing first');
  assert.equal(nodes(screen.render(), (node) => node.type === r.CreateOccurrenceModal).length, 0);
  nativeModal.props.onDismiss();
  assert.ok(detailIsOpen(screen));
  iconButton(screen, 'arrow-back').props.onPress();
  nativeModal.props.onDismiss();
  assert.equal(detailIsOpen(screen), false, 'the pending result is consumed by the first dismissal');
  assert.equal(r.calls.create.length, 1);
  assert.equal(r.data.getState().occurrences.length, 1);
});

test('cancelling the iOS create sheet does not open an occurrence after native dismissal', async () => {
  const r = runtime({ platform: 'ios' });
  const screen = r.mount(r.Screen);
  screen.render();
  await settle();
  iconButton(screen, 'add').props.onPress();
  const modal = one(screen, (node) => node.type === r.CreateOccurrenceModal, 'create modal');
  const form = await createForm(r, modal.props);
  const nativeModal = one(form, (node) => node.type === 'Modal', 'native create modal');
  iconButton(form, 'close').props.onPress();
  nativeModal.props.onDismiss();
  assert.equal(r.calls.create.length, 0);
  assert.equal(detailIsOpen(screen), false);
  assert.equal(nodes(screen.render(), (node) => node.type === r.CreateOccurrenceModal).length, 0);
});

test('deletion requires inline confirmation, supports cancel and updates the store after success', async () => {
  const r = runtime({ initial: [occurrence()] });
  const screen = await openDetail(r);
  iconButton(screen, 'trash-outline').props.onPress();
  assert.equal(r.calls.remove.length, 0);
  assert.ok(textOf(screen.render()).includes('Eliminar esta ocorrência?'));
  button(screen, 'Cancelar').props.onPress();
  assert.equal(r.calls.remove.length, 0);
  assert.ok(!textOf(screen.render()).includes('Eliminar esta ocorrência?'));
  assert.ok(detailIsOpen(screen));
  iconButton(screen, 'trash-outline').props.onPress();
  await button(screen, 'Eliminar ocorrência').props.onPress();
  assert.deepEqual(r.calls.remove, ['occ-1']);
  assert.equal(r.calls.browserConfirm, 0);
  assert.equal(r.data.getState().occurrences.length, 0);
  assert.equal(detailIsOpen(screen), false);
  assert.ok(textOf(screen.render()).includes('Sem ocorrências registadas'));
});

test('failed deletion keeps the occurrence and detail, shows an inline error and clears it on close', async () => {
  const r = runtime({ initial: [occurrence()], remove: async () => { throw Error('Falha de rede'); } });
  const screen = await openDetail(r);
  iconButton(screen, 'trash-outline').props.onPress();
  await button(screen, 'Eliminar ocorrência').props.onPress();
  assert.deepEqual(r.calls.remove, ['occ-1']);
  assert.equal(r.data.getState().occurrences.length, 1);
  assert.ok(detailIsOpen(screen));
  assert.ok(errors(screen));
  iconButton(screen, 'arrow-back').props.onPress();
  one(screen, (node) => node.type === 'TouchableOpacity' && node.props.key === 'occ-1', 'occurrence card').props.onPress();
  assert.ok(detailIsOpen(screen));
  assert.equal(errors(screen), '');
  assert.ok(!textOf(screen.render()).includes('Eliminar esta ocorrência?'));
});

test('a pending deletion disables confirmation and sends only one request', async () => {
  const pending = deferred();
  const r = runtime({ initial: [occurrence()], remove: () => pending.promise });
  const screen = await openDetail(r);
  iconButton(screen, 'trash-outline').props.onPress();
  const confirm = button(screen, 'Eliminar ocorrência').props.onPress;
  const request = confirm();
  await confirm();
  const deleting = one(screen, (node) => node.type === 'TouchableOpacity' && node.props.disabled && /[Ee]liminar/.test(textOf(node)), 'disabled delete button');
  await deleting.props.onPress();
  assert.equal(r.calls.remove.length, 1);
  assert.equal(r.data.getState().occurrences.length, 1);
  assert.ok(detailIsOpen(screen));
  pending.resolve();
  await request;
  assert.equal(r.data.getState().occurrences.length, 0);
  assert.equal(detailIsOpen(screen), false);
});

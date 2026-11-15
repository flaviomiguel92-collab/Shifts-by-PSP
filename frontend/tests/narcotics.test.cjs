const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');
function runtime(values = new Map(), failWrite = false) {
  const modules = new Map();
  function load(file) {
    file = path.resolve(__dirname, '..', file);
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} }; modules.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const req = (name) => {
      if (name === 'zustand') return { create: (initializer) => createStore(initializer) };
      if (name === 'react') return { useEffect() {} };
      if (name.endsWith('/authStore')) return {};
      if (name.endsWith('/dataCache')) return {};
      if (name.endsWith('/storage')) return { storage: {
        getItem: async (key) => values.get(key) ?? null,
        setItem: async (key, value) => { if (failWrite) throw Error('Armazenamento cheio'); values.set(key, value); },
      } };
      return load(path.resolve(path.dirname(file), name + '.ts'));
    };
    vm.runInNewContext(`(function(require,module,exports){${code}\n})`)(req, module, module.exports);
    return module.exports;
  }
  return { math: load('src/utils/narcotics.ts'), store: load('src/store/narcoticsStore.ts').useNarcoticsStore };
}
const { math } = runtime();
const { DEFAULT_DRUGS: drugs, calculateFormula, calculateTotal, formatDays, validateDrug } = math;

test('initial substances have the declared gram-to-day equivalents', () => {
  for (const [id, result] of [['heroin','10'],['cocaine','5'],['resin','2'],['herbal','0,4'],['oil','4'],['mdma','10'],['amphetamine','10']]) {
    assert.equal(formatDays(calculateFormula(drugs.find((drug) => drug.id === id).formula, '1')), result);
  }
});
test('comma and point work identically and formulas have operator precedence', () => {
  assert.equal(formatDays(calculateFormula('g / 0,1', '0,5')), '5');
  assert.equal(formatDays(calculateFormula('g / 0.1', '0.5')), '5');
  assert.equal(formatDays(calculateFormula('g * (10 + 2) / 2', '1')), '6');
});
test('different substances are summed and zero entries do not affect the result', () => {
  const result = calculateTotal(drugs, { resin: '5', cocaine: '0.2' });
  assert.equal(formatDays(result.total), '11');
  assert.equal(result.status, 'Tráfico');
});
test('the supplied workbook example gives 83.91 equivalent days', () => {
  const result = calculateTotal(drugs, { heroin: '0,58', cocaine: '11,03', resin: '11,48' });
  assert.equal(formatDays(result.total), '83,91');
  assert.equal(result.status, 'Tráfico');
});
test('ten is inclusive and the comparison is exact before formatting', () => {
  assert.equal(calculateTotal(drugs, { resin: '5' }).status, 'Consumo');
  assert.equal(calculateTotal(drugs, { resin: '5.005' }).status, 'Tráfico');
  assert.equal(calculateTotal(drugs, { resin: '4.99999999' }).status, 'Consumo');
  const definition = [{ ...drugs[0], formula: 'g * 10 + g / 99999999' }];
  const result = calculateTotal(definition, { heroin: '1' });
  assert.equal(result.status, 'Tráfico');
  assert.notEqual(formatDays(result.total), '10');
});
test('blank/zero inputs do not produce a conclusion', () => {
  assert.equal(calculateTotal(drugs, {}).status, null);
  assert.equal(calculateTotal(drugs, { heroin: '0' }).status, null);
});
test('invalid weights block the whole conclusion rather than summing only valid rows', () => {
  for (const value of ['-1', 'NaN', '1,2.3', 'Infinity', '1e3', '2/3']) {
    const result = calculateTotal(drugs, { heroin: '1', resin: value });
    assert.equal(result.status, null);
    assert.ok(result.rows.find((row) => row.drug.id === 'resin').error);
  }
});
test('invalid formulas and executable code are rejected', () => {
  for (const formula of ['g / 0', 'g + 1', '0', 'Math.random()', 'globalThis.process.exit()', 'g; alert(1)', 'g ** 2', '(g / 2', 'g / (g - 1)']) {
    assert.throws(() => validateDrug({ ...drugs[0], formula }));
  }
});
test('configuration is persisted by account and survives a new store', async () => {
  const values = new Map(); const a = runtime(values);
  await a.store.getState().load('user-a');
  const custom = { id: 'custom', name: 'Personalizada', formula: 'g * 10 / 5', source: 'Teste', assumption: 'Base de teste', reference: false };
  await a.store.getState().save('user-a', [custom]);
  const reopened = runtime(values);
  await reopened.store.getState().load('user-a');
  assert.equal(reopened.store.getState().drugs[0].formula, custom.formula);
  await reopened.store.getState().load('user-b');
  assert.equal(reopened.store.getState().drugs.length, drugs.length);
  assert.equal(reopened.store.getState().drugs.some((drug) => drug.id === 'custom'), false);
});
test('editing/removing definitions immediately changes totals without restoring deleted defaults', async () => {
  const values = new Map(); const a = runtime(values);
  await a.store.getState().load('a');
  await a.store.getState().save('a', [{ ...drugs[0], formula: 'g / 0.2', reference: false }]);
  assert.equal(formatDays(calculateTotal(a.store.getState().drugs, { heroin: '1' }).total), '5');
  await a.store.getState().save('a', []);
  const b = runtime(values); await b.store.getState().load('a');
  assert.equal(b.store.getState().drugs.length, 0);
});
test('storage failures do not report a successful settings change', async () => {
  const a = runtime(new Map(), true); await a.store.getState().load('a');
  await assert.rejects(a.store.getState().save('a', []));
  assert.equal(a.store.getState().drugs.length, drugs.length);
});

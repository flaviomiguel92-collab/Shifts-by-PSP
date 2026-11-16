import { create } from 'zustand';
import { cacheStorage } from '../utils/cacheStorage';

export const CACHE_LIMIT = 25 * 1024 * 1024;
const MAX_ENTRIES = 60;
const MAX_AGE = 30 * 86400_000;
interface Entry { key: string; data: unknown; updatedAt: number }
interface Snapshot { version: 1; owner: string; entries: Entry[] }
export const useCacheStatus = create<{
  available: boolean; lastUpdated: number | null; error: string | null;
}>(() => ({ available: false, lastUpdated: null, error: null }));

let owner: string | null = null;
let entries: Entry[] = [];
let epoch = 0;
let pending: Promise<unknown> = Promise.resolve();
const generations = new Map<string, number>();
const generationFor = (key: string): number => generations.get(cacheDomain(key)) || 0;
function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation);
  pending = result.catch(() => {});
  return result;
}
function publish() {
  useCacheStatus.setState({ available: entries.length > 0,
    lastUpdated: entries.length ? Math.max(...entries.map((entry) => entry.updatedAt)) : null });
}
async function persist() {
  publish();
  try {
    if (!owner || !entries.length) await cacheStorage.clear();
    else await cacheStorage.write(JSON.stringify({ version: 1, owner, entries }));
    useCacheStatus.setState({ error: null });
  } catch {
    await cacheStorage.clear().catch(() => {});
    // Never turn a successful server operation into an error because caching failed.
    useCacheStatus.setState({ error: 'Não foi possível guardar a cópia local. Pode faltar espaço no dispositivo.' });
  }
}
export function cacheDomain(key: string): string { return key.split('?')[0].split('/')[2] || ''; }
export const dataCache = {
  get owner() { return owner; },
  get epoch() { return epoch; },
  generation: generationFor,
  peek(key: string): unknown {
    const entry = entries.find((item) => item.key === key && Date.now() - item.updatedAt < MAX_AGE);
    // Callers receive copies so store updates cannot mutate the saved snapshot.
    return entry ? JSON.parse(JSON.stringify(entry.data)) : undefined;
  },
  keys: () => entries.map((entry) => entry.key),
  activate(userId: string): Promise<void> {
    const currentEpoch = ++epoch;
    owner = userId;
    entries = [];
    generations.clear();
    publish();
    return serialize(async () => {
      try {
        const raw = await cacheStorage.read();
        if (currentEpoch !== epoch) return;
        if (raw && raw.length * 2 <= CACHE_LIMIT) {
          const snapshot: Snapshot = JSON.parse(raw);
          if (snapshot.version === 1 && snapshot.owner === userId && Array.isArray(snapshot.entries)) {
            entries = snapshot.entries.filter((entry) => entry && entry.data !== undefined && typeof entry.key === 'string'
              && entry.key.startsWith('/api/') && Number.isFinite(entry.updatedAt)
              && entry.updatedAt <= Date.now() && Date.now() - entry.updatedAt < MAX_AGE).slice(-MAX_ENTRIES);
            publish();
            return;
          }
        }
        await cacheStorage.clear();
      } catch {
        useCacheStatus.setState({ error: 'A cópia local está indisponível. Os dados serão carregados do servidor.' });
      }
    });
  },
  put(key: string, data: unknown, expectedEpoch = epoch, generation = generationFor(key)): Promise<void> {
    return serialize(async () => {
      if (!owner || epoch !== expectedEpoch || generation !== generationFor(key)) return;
      const entry = { key, data: JSON.parse(JSON.stringify(data)), updatedAt: Date.now() };
      entries = entries.filter((item) => item.key !== key);
      if (JSON.stringify(entry).length * 2 > CACHE_LIMIT - 1024) {
        await persist();
        useCacheStatus.setState({ error: 'Este conjunto de dados excede o limite da cópia local (25 MB).' });
        return;
      }
      entries.push(entry);
      entries.sort((a, b) => a.updatedAt - b.updatedAt);
      while (entries.length > MAX_ENTRIES || JSON.stringify({ version: 1, owner, entries }).length * 2 > CACHE_LIMIT) entries.shift();
      await persist();
    });
  },
  putPages(prefix: string, pages: { key: string; data: unknown }[], expectedEpoch = epoch, generation = generationFor(prefix)): Promise<void> {
    return serialize(async () => {
      if (!owner || epoch !== expectedEpoch || generation !== generationFor(prefix)) return;
      const updatedAt = Date.now();
      const incoming = pages.map((page) => ({ ...page, data: JSON.parse(JSON.stringify(page.data)), updatedAt }));
      if (JSON.stringify(incoming).length * 2 > CACHE_LIMIT - 1024) {
        useCacheStatus.setState({ error: 'Este conjunto de dados excede o limite da cópia local (25 MB).' });
        return;
      }
      // Replace a complete paginated query in one operation, never page by page.
      entries = [...entries.filter((entry) => !entry.key.startsWith(prefix)), ...incoming];
      entries.sort((a, b) => a.updatedAt - b.updatedAt);
      while (entries.length > MAX_ENTRIES || JSON.stringify({ version: 1, owner, entries }).length * 2 > CACHE_LIMIT) entries.shift();
      await persist();
    });
  },
  invalidate(key: string): Promise<string[]> {
    const domain = cacheDomain(key);
    generations.set(domain, (generations.get(domain) || 0) + 1);
    // Statistics depend on mutations in other domains as well.
    generations.set('stats', (generations.get('stats') || 0) + 1);
    const currentEpoch = epoch;
    return serialize(async () => {
      if (currentEpoch !== epoch) return [];
      const affected = entries.filter((entry) => cacheDomain(entry.key) === domain).map((entry) => entry.key);
      entries = entries.filter((entry) => ![domain, 'stats'].includes(cacheDomain(entry.key)));
      await persist();
      return affected;
    });
  },
  clear(): Promise<void> {
    epoch++;
    owner = null;
    entries = [];
    generations.clear();
    publish();
    return serialize(async () => { await persist(); });
  },
  async clearCopy(): Promise<void> {
    const previousOwner = owner;
    await dataCache.clear();
    if (previousOwner) await dataCache.activate(previousOwner);
  },
};

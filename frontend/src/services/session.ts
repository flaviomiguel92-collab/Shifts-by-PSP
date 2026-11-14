import { storage } from '../utils/storage';
import { dataCache, useCacheStatus } from './dataCache';

// Serialize credential changes so an old request cannot delete a newer login.
let pending: Promise<unknown> = Promise.resolve();
let revision = 0;
const listeners = new Set<() => void>();

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation);
  pending = result.catch(() => {});
  return result;
}

export const session = {
  get revision() { return revision; },
  read: () => serialize(() => storage.getItem('session_token', true)),
  owner: (token: string) => serialize(async () =>
    await storage.getItem('session_token', true) === token ? storage.getItem('session_owner', true) : null),
  identify: (token: string, userId: string) => serialize(async () => {
    if (await storage.getItem('session_token', true) !== token) return;
    const previous = await storage.getItem('session_owner', true);
    if (previous !== userId) {
      await dataCache.clear();
      try { await storage.setItem('session_owner', userId, true); }
      catch {
        useCacheStatus.setState({ error: 'Não foi possível preparar a cópia local. A aplicação continua disponível pela rede.' });
        return;
      }
    }
    if (dataCache.owner !== userId) await dataCache.activate(userId);
  }),
  save: (token: string, userId?: string) => serialize(async () => {
    if (!token || typeof token !== 'string') throw new Error('Sessão inválida.');
    await storage.removeItem('session_owner', true);
    await dataCache.clear();
    await storage.setItem('session_token', token, true);
    if (await storage.getItem('session_token', true) !== token) {
      throw new Error('Não foi possível guardar a sessão neste dispositivo.');
    }
    revision++;
    if (userId) {
      try { await storage.setItem('session_owner', userId, true); }
      catch {
        useCacheStatus.setState({ error: 'Não foi possível preparar a cópia local. A aplicação continua disponível pela rede.' });
        return;
      }
      await dataCache.activate(userId);
    }
  }),
  invalidate: (token: string) => serialize(async () => {
    if (await storage.getItem('session_token', true) !== token) return;
    try {
      await storage.removeItem('session_token', true);
    } finally {
      await storage.removeItem('session_owner');
      await dataCache.clear();
      revision++;
      listeners.forEach((listener) => listener());
    }
  }),
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};

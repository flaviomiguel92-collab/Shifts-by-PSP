import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

// Keep large/private snapshots out of localStorage and AsyncStorage. The web
// database and the native file belong to this app's sandbox, not public URLs.
const file = () => {
  if (!FileSystem.documentDirectory) throw new Error('Armazenamento indisponível.');
  return FileSystem.documentDirectory + 'consultation-cache-v1.json';
};
let database: Promise<IDBDatabase> | undefined;
function openDatabase(): Promise<IDBDatabase> {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('shift-consultation-cache', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('snapshots');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('Não foi possível abrir a cópia local.'));
      request.onblocked = () => reject(new Error('A cópia local está ocupada noutra janela.'));
    }).catch((error) => { database = undefined; throw error; });
  }
  return database;
}
async function transaction(mode: IDBTransactionMode, value?: string | null): Promise<string | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('snapshots', mode);
    const store = tx.objectStore('snapshots');
    const request = mode === 'readonly' ? store.get('active')
      : value === null ? store.delete('active') : store.put(value, 'active');
    tx.oncomplete = () => resolve(mode === 'readonly' ? request.result ?? null : null);
    tx.onerror = tx.onabort = () => reject(new Error('Não foi possível atualizar a cópia local.'));
  });
}
export const cacheStorage = {
  async read(): Promise<string | null> {
    if (Platform.OS === 'web') return transaction('readonly');
    return await FileSystem.getInfoAsync(file()).then((info) => info.exists
      ? FileSystem.readAsStringAsync(file()) : null);
  },
  async write(value: string): Promise<void> {
    if (Platform.OS === 'web') { await transaction('readwrite', value); return; }
    const temporary = file() + '.tmp';
    await FileSystem.writeAsStringAsync(temporary, value);
    await FileSystem.deleteAsync(file(), { idempotent: true });
    await FileSystem.moveAsync({ from: temporary, to: file() });
  },
  async clear(): Promise<void> {
    if (Platform.OS === 'web') { await transaction('readwrite', null); return; }
    await FileSystem.deleteAsync(file(), { idempotent: true });
    await FileSystem.deleteAsync(file() + '.tmp', { idempotent: true });
  },
};

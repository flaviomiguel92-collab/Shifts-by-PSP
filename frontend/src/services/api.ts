import { dataCache, cacheDomain } from './dataCache';
import { session } from './session';
import { ShiftTypeConfig, Shift, Gratification, CalendarEvent, Note, HourBankEntry, Compensatory, HourBankBalance, HourBankAuditEntry } from '../types';
import { Occurrence } from '../types/occurrence';

if (!process.env.EXPO_PUBLIC_API_URL) {
  console.error('[api] ERRO: EXPO_PUBLIC_API_URL não definida. Configure no .env');
}
const API_ROOT = process.env.EXPO_PUBLIC_API_URL || '';
const API_BASE_URL = API_ROOT + '/api';

const isGratifiedYearPage = (key: string) => {
  const [path, query] = key.split('?');
  const params = new URLSearchParams(query);
  return path === '/api/gratified-entries' && params.has('year') && params.has('page');
};
// Annual pages are cached together only after the complete query succeeds.
const cacheable = (key: string) => !isGratifiedYearPage(key) && ['shifts', 'shift-types', 'cycles', 'events', 'gratifications', 'gratified-entries', 'occurrences', 'stats'].includes(cacheDomain(key));
export const readCachedData = (path: string): unknown => dataCache.peek('/api/' + path);

export const apiFetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
  const token = await session.read();
  const requestOwner = token ? await session.owner(token) : null;
  if (requestOwner && dataCache.owner && requestOwner !== dataCache.owner) {
    throw new Error('A sessão mudou noutra janela. Aguarde a atualização.');
  }
  const canCache = init.cache !== 'no-store' && !!requestOwner && requestOwner === dataCache.owner;
  const key = url.startsWith(API_ROOT + '/') ? url.slice(API_ROOT.length) : '';
  const method = (init.method || 'GET').toUpperCase();
  const epoch = dataCache.epoch;
  const generation = dataCache.generation(key);
  const ensureCurrent = async () => {
    if (await session.read() !== token) throw new Error('A sessão mudou durante o pedido.');
    if (method === 'GET' && epoch === dataCache.epoch && generation !== dataCache.generation(key)) {
      throw new Error('Os dados foram alterados durante o pedido.');
    }
  };
  const headers = {
    ...(init.headers || {}),
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    'X-Requested-By': 'shift-olama',
  };
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (init.signal?.aborted) abort();
  init.signal?.addEventListener('abort', abort);
  const timeout = setTimeout(abort, 60000);
  let response: Response;
  let fromCache = false;
  try {
    response = await fetch(url, { ...init, signal: controller.signal, headers, credentials: 'include' });
  } catch (error) {
    await ensureCurrent();
    const saved = method === 'GET' && canCache && cacheable(key) ? dataCache.peek(key) : undefined;
    if (saved === undefined) throw error;
    fromCache = true;
    response = new Response(JSON.stringify(saved), { headers: { 'content-type': 'application/json' } });
  } finally {
    clearTimeout(timeout);
    init.signal?.removeEventListener('abort', abort);
  }
  if (response.status === 401 && token) await session.invalidate(token);
  await ensureCurrent();
  if (response.status >= 500 && method === 'GET' && canCache && cacheable(key)) {
    const saved = dataCache.peek(key);
    if (saved !== undefined) {
      fromCache = true;
      response = new Response(JSON.stringify(saved), { headers: { 'content-type': 'application/json' } });
    }
  }
  if (response.ok && method !== 'GET' && canCache && cacheable(key)) {
    // Remove every affected scope durably before returning mutation success.
    // Refresh confirmed server copies in the background, never replay snapshots.
    const paths = await dataCache.invalidate(key);
    const scopes = [...new Set([...paths, '/api/' + cacheDomain(key)])].filter((path) => !isGratifiedYearPage(path));
    void Promise.allSettled(scopes.map(async (path) => {
      if (await session.read() !== token || epoch !== dataCache.epoch) return;
      const fresh = await apiFetch(API_ROOT + path);
      if (fresh.ok) await fresh.json();
    }));
  }
  const json = response.json.bind(response);
  response.json = async () => {
    const result = await json();
    await ensureCurrent();
    if (response.ok && method === 'GET' && cacheable(key) && !fromCache && canCache) {
      await dataCache.put(key, result, epoch, generation);
    }
    return result;
  };
  return response;
};

export const getOccurrence = async (id: string): Promise<Occurrence> => {
  const response = await apiFetch(`${API_BASE_URL}/occurrences/${id}`);
  if (!response.ok) throw new Error('Não foi possível abrir a ocorrência.');
  return response.json();
};

const occurrenceMutationError = async (response: Response, fallback: string): Promise<Error> => {
  const body = await response.json().catch(() => null);
  const detail = body?.detail;
  const message = typeof detail === 'string' ? detail
    : Array.isArray(detail) ? detail.map((item: { msg?: string }) => item.msg).filter(Boolean).join('; ') : '';
  return new Error(message ? `${fallback}: ${message}` : `${fallback} (${response.status}). Tente novamente.`);
};

export const createOccurrence = async (data: Partial<Occurrence>): Promise<Occurrence> => {
  const response = await apiFetch(`${API_BASE_URL}/occurrences`, { method: 'POST', body: JSON.stringify(data) });
  if (!response.ok) throw await occurrenceMutationError(response, 'Não foi possível criar a ocorrência');
  return response.json();
};

export const getOccurrences = async (status?: string, classification?: string) => {
  let url = `${API_BASE_URL}/occurrences`;
  const params = new URLSearchParams();
  if (status) params.append('status', status);
  if (classification) params.append('classification', classification);
  if (params.toString()) url += `?${params.toString()}`;
  const response = await apiFetch(url, { method: 'GET' });
  if (!response.ok) throw new Error(`Erro ao obter ocorrências: ${response.statusText}`);
  return response.json();
};

export const updateOccurrence = async (id: string, data: Partial<Occurrence>): Promise<Occurrence> => {
  const response = await apiFetch(`${API_BASE_URL}/occurrences/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  if (!response.ok) throw new Error(`Erro ao atualizar ocorrência: ${response.statusText}`);
  return response.json();
};

export const deleteOccurrence = async (id: string) => {
  const response = await apiFetch(`${API_BASE_URL}/occurrences/${id}`, { method: 'DELETE' });
  if (!response.ok) throw await occurrenceMutationError(response, 'Não foi possível eliminar a ocorrência');
  return response.json();
};

export const getShifts = async (month?: string) => {
  let url = `${API_BASE_URL}/shifts`;
  if (month) url += `?month=${month}`;
  const response = await apiFetch(url, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch shifts: ${response.statusText}`);
  return response.json();
};

export const createShift = async (data: Omit<Shift, 'id' | 'user_id' | 'created_at'>): Promise<Shift> => {
  const response = await apiFetch(`${API_BASE_URL}/shifts`, { method: 'POST', body: JSON.stringify(data) });
  if (!response.ok) throw new Error(`Failed to create shift: ${response.statusText}`);
  return response.json();
};

export const updateShift = async (id: string, data: Partial<Shift>): Promise<Shift> => {
  const response = await apiFetch(`${API_BASE_URL}/shifts/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  if (!response.ok) throw new Error(`Failed to update shift: ${response.statusText}`);
  return response.json();
};

export const deleteShift = async (id: string) => {
  const response = await apiFetch(`${API_BASE_URL}/shifts/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(`Failed to delete shift: ${response.statusText}`);
  return response.json();
};

export const resetShifts = async () => {
  const response = await apiFetch(`${API_BASE_URL}/shifts/reset`, { method: 'POST' });
  if (!response.ok) throw new Error(`Failed to reset shifts: ${response.statusText}`);
  return response.json();
};

export const resetCycles = async () => {
  const response = await apiFetch(`${API_BASE_URL}/cycles/reset`, { method: 'POST' });
  if (!response.ok) throw new Error(`Failed to reset cycles: ${response.statusText}`);
  return response.json();
};

export const resetGratifiedEntries = async () => {
  const response = await apiFetch(`${API_BASE_URL}/gratified-entries/reset`, { method: 'POST' });
  if (!response.ok) throw new Error(`Failed to reset gratified entries: ${response.statusText}`);
  return response.json();
};

export const resetOccurrences = async () => {
  const response = await apiFetch(`${API_BASE_URL}/occurrences/reset`, { method: 'POST' });
  if (!response.ok) throw new Error(`Failed to reset occurrences: ${response.statusText}`);
  return response.json();
};

export type BulkShiftItem = { date: string; shift_type: string; start_time?: string | null; end_time?: string | null };

export const bulkUpsertShifts = async (shifts: BulkShiftItem[]): Promise<{ created?: number; updated?: number; total?: number; message?: string }> => {
  const response = await apiFetch(`${API_BASE_URL}/shifts/bulk`, { method: 'POST', body: JSON.stringify({ shifts }) });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Failed to bulk upsert shifts: ${response.statusText}`);
  }
  return response.json();
};

export const getGratifications = async (month?: string, year?: string) => {
  let url = `${API_BASE_URL}/gratifications`;
  const params = new URLSearchParams();
  if (month) params.append('month', month);
  if (year) params.append('year', year);
  if (params.toString()) url += `?${params.toString()}`;
  const response = await apiFetch(url, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch gratifications: ${response.statusText}`);
  return response.json();
};

export const createGratification = async (data: Omit<Gratification, 'id' | 'user_id' | 'created_at'>): Promise<Gratification> => {
  const response = await apiFetch(`${API_BASE_URL}/gratifications`, { method: 'POST', body: JSON.stringify(data) });
  if (!response.ok) throw new Error(`Failed to create gratification: ${response.statusText}`);
  return response.json();
};

export const updateGratification = async (id: string, data: Partial<Gratification>): Promise<Gratification> => {
  const response = await apiFetch(`${API_BASE_URL}/gratifications/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  if (!response.ok) throw new Error(`Failed to update gratification: ${response.statusText}`);
  return response.json();
};

export const deleteGratification = async (id: string) => {
  const response = await apiFetch(`${API_BASE_URL}/gratifications/${id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(`Failed to delete gratification: ${response.statusText}`);
  return response.json();
};

export const getMonthlyStats = async (month: string) => {
  const response = await apiFetch(`${API_BASE_URL}/stats/monthly/${month}`, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch monthly stats: ${response.statusText}`);
  return response.json();
};

export const getYearlyStats = async (year: string) => {
  const response = await apiFetch(`${API_BASE_URL}/stats/yearly/${year}`, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch yearly stats: ${response.statusText}`);
  return response.json();
};

export const getDashboardStats = async () => {
  const response = await apiFetch(`${API_BASE_URL}/stats/dashboard`, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch dashboard stats: ${response.statusText}`);
  return response.json();
};

export const getComparisonStats = async () => {
  const response = await apiFetch(`${API_BASE_URL}/stats/comparison`, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch comparison stats: ${response.statusText}`);
  return response.json();
};

// ==================== SHIFT TYPES ====================

export const getShiftTypes = async (): Promise<ShiftTypeConfig[]> => {
  const response = await apiFetch(`${API_BASE_URL}/shift-types`, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch shift types: ${response.statusText}`);
  return response.json();
};

export const createShiftTypeApi = async (data: { name: string; color: string; start_time?: string; end_time?: string; is_working?: boolean; order?: number }): Promise<ShiftTypeConfig> => {
  const response = await apiFetch(`${API_BASE_URL}/shift-types`, { method: 'POST', body: JSON.stringify(data) });
  if (!response.ok) throw new Error(`Failed to create shift type: ${response.statusText}`);
  return response.json();
};

export const deleteShiftTypeApi = async (id: string): Promise<void> => {
  const response = await apiFetch(`${API_BASE_URL}/shift-types/${id}`, { method: 'DELETE' });
  if (!response.ok && response.status !== 404) throw new Error(`Failed to delete shift type: ${response.statusText}`);
};

export const updateShiftTypeApi = async (
  id: string,
  data: { name?: string; color?: string; start_time?: string | null; end_time?: string | null; is_working?: boolean; order?: number }
): Promise<ShiftTypeConfig> => {
  const response = await apiFetch(`${API_BASE_URL}/shift-types/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(`Failed to update shift type: ${response.statusText}`);
  return response.json();
};

// ==================== AUTH SESSIONS ====================

export interface SessionInfo {
  session_id: string;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}

export const getSessions = async (): Promise<SessionInfo[]> => {
  const response = await apiFetch(`${API_BASE_URL}/auth/sessions`, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch sessions: ${response.statusText}`);
  return response.json();
};

export const revokeSession = async (sessionId: string): Promise<void> => {
  const response = await apiFetch(`${API_BASE_URL}/auth/sessions/${sessionId}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(`Failed to revoke session: ${response.statusText}`);
};

export const deleteAccount = async (): Promise<void> => {
  const response = await apiFetch(`${API_BASE_URL}/auth/account`, { method: 'DELETE' });
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = await response.json();
      if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
    } catch { /* ignore parse error */ }
    throw new Error(`[${response.status}] ${detail}`);
  }
};

// ==================== CYCLES ====================

export interface CycleApi {
  id: string;
  name: string;
  pattern: string[];
  created_at?: string;
}

export const getCycles = async (): Promise<CycleApi[]> => {
  const response = await apiFetch(`${API_BASE_URL}/cycles`, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch cycles: ${response.statusText}`);
  return response.json();
};

export const createCycleApi = async (data: { name: string; pattern: string[] }): Promise<CycleApi> => {
  const response = await apiFetch(`${API_BASE_URL}/cycles`, { method: 'POST', body: JSON.stringify(data) });
  if (!response.ok) throw new Error(`Failed to create cycle: ${response.statusText}`);
  return response.json();
};

export const updateCycleApi = async (id: string, data: { name?: string; pattern?: string[] }): Promise<CycleApi> => {
  const response = await apiFetch(`${API_BASE_URL}/cycles/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  if (!response.ok) throw new Error(`Failed to update cycle: ${response.statusText}`);
  return response.json();
};

export const deleteCycleApi = async (id: string): Promise<void> => {
  const response = await apiFetch(`${API_BASE_URL}/cycles/${id}`, { method: 'DELETE' });
  if (!response.ok && response.status !== 404) throw new Error(`Failed to delete cycle: ${response.statusText}`);
};

// ==================== GRATIFIED CALENDAR ENTRIES ====================

export interface GratifiedEntryApi {
  id: string;
  date: string;
  name: string;
  start_time?: string;
  end_time?: string;
  value?: number;
  subtotal?: number;
  discount_percent?: number;
  is_holiday_or_weekend?: boolean;
  note?: string;
  created_at?: string;
}

export const getGratifiedEntries = async (month?: string): Promise<GratifiedEntryApi[]> => {
  const url = month
    ? `${API_BASE_URL}/gratified-entries?month=${encodeURIComponent(month)}`
    : `${API_BASE_URL}/gratified-entries`;
  const response = await apiFetch(url, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch gratified entries: ${response.statusText}`);
  return response.json();
};

const GRATIFIED_YEAR_PAGE_SIZE = 500;
const gratifiedYearPage = (year: string, page: number) =>
  `gratified-entries?year=${encodeURIComponent(year)}&per_page=${GRATIFIED_YEAR_PAGE_SIZE}&page=${page}`;

export const readCachedGratifiedYearEntries = (year: string): GratifiedEntryApi[] | undefined => {
  const entries: GratifiedEntryApi[] = [];
  for (let page = 1; ; page++) {
    const saved = readCachedData(gratifiedYearPage(year, page));
    if (!Array.isArray(saved)) return undefined;
    entries.push(...saved.filter((item) => String(item?.date || '').startsWith(`${year}-`)));
    // A short final page proves the cached year is complete, including empty years.
    if (saved.length < GRATIFIED_YEAR_PAGE_SIZE) return entries;
  }
};

export const getGratifiedYearEntries = async (year: string): Promise<GratifiedEntryApi[]> => {
  const token = await session.read();
  const requestOwner = token ? await session.owner(token) : null;
  const epoch = dataCache.epoch;
  const generation = dataCache.generation('/api/gratified-entries');
  const entries: GratifiedEntryApi[] = [];
  const pages: { key: string; data: GratifiedEntryApi[] }[] = [];
  for (let page = 1; ; page++) {
    const response = await apiFetch(`${API_BASE_URL}/${gratifiedYearPage(year, page)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('Não foi possível carregar os gratificados do ano.');
    const items: GratifiedEntryApi[] = await response.json();
    if (epoch !== dataCache.epoch || generation !== dataCache.generation('/api/gratified-entries')) {
      throw new Error('Os gratificados foram alterados durante o pedido. Tente novamente.');
    }
    if (!Array.isArray(items)) throw new Error('Resposta inválida ao carregar os gratificados do ano.');
    entries.push(...items.filter((item) => String(item?.date || '').startsWith(`${year}-`)));
    pages.push({ key: '/api/' + gratifiedYearPage(year, page), data: items });
    if (items.length < GRATIFIED_YEAR_PAGE_SIZE) {
      if (requestOwner && requestOwner === dataCache.owner) {
        await dataCache.putPages(`/api/gratified-entries?year=${encodeURIComponent(year)}&`, pages, epoch, generation);
      }
      if (await session.read() !== token || epoch !== dataCache.epoch || generation !== dataCache.generation('/api/gratified-entries')) {
        throw new Error('Os gratificados foram alterados durante o pedido. Tente novamente.');
      }
      return entries;
    }
  }
};

export const createGratifiedEntryApi = async (data: Omit<GratifiedEntryApi, 'id'>): Promise<GratifiedEntryApi> => {
  const response = await apiFetch(`${API_BASE_URL}/gratified-entries`, { method: 'POST', body: JSON.stringify(data) });
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = await response.json();
      if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
    } catch { /* ignore parse error */ }
    throw new Error(`[${response.status}] ${detail}`);
  }
  return response.json();
};

export const deleteGratifiedEntryApi = async (id: string): Promise<void> => {
  const response = await apiFetch(`${API_BASE_URL}/gratified-entries/${id}`, { method: 'DELETE' });
  if (!response.ok && response.status !== 404) throw new Error(`Failed to delete gratified entry: ${response.statusText}`);
};

// ==================== EVENTS ====================

export const getEvents = async (month?: string): Promise<CalendarEvent[]> => {
  const url = month
    ? `${API_BASE_URL}/events?month=${encodeURIComponent(month)}`
    : `${API_BASE_URL}/events`;
  const response = await apiFetch(url, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch events: ${response.statusText}`);
  return response.json();
};

export const createEventApi = async (
  data: Omit<CalendarEvent, 'id' | 'user_id' | 'created_at'>
): Promise<CalendarEvent> => {
  const response = await apiFetch(`${API_BASE_URL}/events`, { method: 'POST', body: JSON.stringify(data) });
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = await response.json();
      if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
    } catch { /* ignore parse error */ }
    throw new Error(`[${response.status}] ${detail}`);
  }
  return response.json();
};

export const updateEventApi = async (id: string, data: Partial<CalendarEvent>): Promise<CalendarEvent> => {
  const response = await apiFetch(`${API_BASE_URL}/events/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  if (!response.ok) throw new Error(`Failed to update event: ${response.statusText}`);
  return response.json();
};

export const deleteEventApi = async (id: string): Promise<void> => {
  const response = await apiFetch(`${API_BASE_URL}/events/${id}`, { method: 'DELETE' });
  if (!response.ok && response.status !== 404) throw new Error(`Failed to delete event: ${response.statusText}`);
};

export const resetEvents = async () => {
  const response = await apiFetch(`${API_BASE_URL}/events/reset`, { method: 'POST' });
  if (!response.ok) throw new Error(`Failed to reset events: ${response.statusText}`);
  return response.json();
};

// ─── Notes ──────────────────────────────────────────────────────────────────

export const getNotes = async (month?: string): Promise<Note[]> => {
  const url = month ? `${API_BASE_URL}/notes?month=${encodeURIComponent(month)}` : `${API_BASE_URL}/notes`;
  const response = await apiFetch(url, { method: 'GET' });
  if (!response.ok) throw new Error(`Failed to fetch notes: ${response.statusText}`);
  return response.json();
};

export const createNoteApi = async (
  data: Omit<Note, 'id' | 'user_id' | 'created_at' | 'updated_at'>
): Promise<Note> => {
  const response = await apiFetch(`${API_BASE_URL}/notes`, { method: 'POST', body: JSON.stringify(data) });
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = await response.json();
      if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
    } catch { /* ignore parse error */ }
    throw new Error(`[${response.status}] ${detail}`);
  }
  return response.json();
};

export const updateNoteApi = async (id: string, data: Partial<Note>): Promise<Note> => {
  const response = await apiFetch(`${API_BASE_URL}/notes/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  if (!response.ok) throw new Error(`Failed to update note: ${response.statusText}`);
  return response.json();
};

export const deleteNoteApi = async (id: string): Promise<void> => {
  const response = await apiFetch(`${API_BASE_URL}/notes/${id}`, { method: 'DELETE' });
  if (!response.ok && response.status !== 404) throw new Error(`Failed to delete note: ${response.statusText}`);
};

export const resetNotes = async () => {
  const response = await apiFetch(`${API_BASE_URL}/notes/reset`, { method: 'POST' });
  if (!response.ok) throw new Error(`Failed to reset notes: ${response.statusText}`);
  return response.json();
};

// ─── Hour Bank ───────────────────────────────────────────────────────────────

export const getHourBankBalance = async (): Promise<HourBankBalance> => {
  const response = await apiFetch(`${API_BASE_URL}/hour-bank/balance`);
  if (!response.ok) throw new Error(`Failed to fetch balance: ${response.statusText}`);
  return response.json();
};

export const getHourBankEntries = async (month?: string, year?: string): Promise<HourBankEntry[]> => {
  const params = new URLSearchParams();
  if (month) params.set('month', month);
  else if (year) params.set('year', year);
  const qs = params.toString();
  const response = await apiFetch(`${API_BASE_URL}/hour-bank/entries${qs ? `?${qs}` : ''}`);
  if (!response.ok) throw new Error(`Failed to fetch entries: ${response.statusText}`);
  return response.json();
};

export const createHourBankEntry = async (data: {
  date: string; movement_type: string; minutes: number; reason: string; observations?: string;
}): Promise<HourBankEntry> => {
  const response = await apiFetch(`${API_BASE_URL}/hour-bank/entries`, { method: 'POST', body: JSON.stringify(data) });
  if (!response.ok) {
    let detail = response.statusText;
    try { const body = await response.json(); if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail); } catch {}
    throw new Error(`[${response.status}] ${detail}`);
  }
  return response.json();
};

export const updateHourBankEntry = async (id: string, data: Partial<HourBankEntry>): Promise<HourBankEntry> => {
  const response = await apiFetch(`${API_BASE_URL}/hour-bank/entries/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  if (!response.ok) {
    let detail = response.statusText;
    try { const body = await response.json(); if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail); } catch {}
    throw new Error(`[${response.status}] ${detail}`);
  }
  return response.json();
};

export const deleteHourBankEntry = async (id: string): Promise<void> => {
  const response = await apiFetch(`${API_BASE_URL}/hour-bank/entries/${id}`, { method: 'DELETE' });
  if (!response.ok) {
    let detail = response.statusText;
    try { const body = await response.json(); if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail); } catch {}
    throw new Error(`[${response.status}] ${detail}`);
  }
};

export const getCompensatories = async (month?: string, year?: string): Promise<Compensatory[]> => {
  const params = new URLSearchParams();
  if (month) params.set('month', month);
  else if (year) params.set('year', year);
  const qs = params.toString();
  const response = await apiFetch(`${API_BASE_URL}/hour-bank/compensatories${qs ? `?${qs}` : ''}`);
  if (!response.ok) throw new Error(`Failed to fetch compensatories: ${response.statusText}`);
  return response.json();
};

export const createCompensatory = async (data: {
  date: string; minutes: number; is_full: boolean;
  original_shift_type?: string; original_start_time?: string; original_end_time?: string;
  work_start_time?: string; work_end_time?: string;
}): Promise<Compensatory> => {
  const response = await apiFetch(`${API_BASE_URL}/hour-bank/compensatories`, { method: 'POST', body: JSON.stringify(data) });
  if (!response.ok) {
    let detail = response.statusText;
    try { const body = await response.json(); if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail); } catch {}
    throw new Error(`[${response.status}] ${detail}`);
  }
  return response.json();
};

export const updateCompensatory = async (id: string, data: Partial<Compensatory>): Promise<Compensatory> => {
  const response = await apiFetch(`${API_BASE_URL}/hour-bank/compensatories/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  if (!response.ok) {
    let detail = response.statusText;
    try { const body = await response.json(); if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail); } catch {}
    throw new Error(`[${response.status}] ${detail}`);
  }
  return response.json();
};

export const deleteCompensatory = async (id: string): Promise<void> => {
  const response = await apiFetch(`${API_BASE_URL}/hour-bank/compensatories/${id}`, { method: 'DELETE' });
  if (!response.ok) {
    let detail = response.statusText;
    try { const body = await response.json(); if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail); } catch {}
    throw new Error(`[${response.status}] ${detail}`);
  }
};

export const getHourBankAudit = async (page?: number): Promise<HourBankAuditEntry[]> => {
  const params = new URLSearchParams();
  if (page) params.set('page', String(page));
  const qs = params.toString();
  const response = await apiFetch(`${API_BASE_URL}/hour-bank/audit${qs ? `?${qs}` : ''}`);
  if (!response.ok) throw new Error(`Failed to fetch audit: ${response.statusText}`);
  return response.json();
};

export const resetHourBank = async () => {
  const response = await apiFetch(`${API_BASE_URL}/hour-bank/reset`, { method: 'POST' });
  if (!response.ok) throw new Error(`Failed to reset hour bank: ${response.statusText}`);
  return response.json();
};

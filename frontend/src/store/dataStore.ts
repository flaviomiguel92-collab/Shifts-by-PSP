import { create } from 'zustand';
import * as api from '../services/api';
import { storage } from '../utils/storage';
import { ShiftTypeConfig, Shift, Gratification, CalendarEvent, Note, HourBankEntry, Compensatory, HourBankBalance } from '../types';
import { Occurrence } from '../types/occurrence';
import { getCurrentMonth, getCurrentYear } from '../utils/helpers';
import { dataCache } from '../services/dataCache';

const STORAGE_KEY = 'app_data';

// ─── Local vs. server boundary ───────────────────────────────────────────────
//
// LOCAL-ONLY (persisted to AsyncStorage, no server counterpart):
//   • gratifiedConfig   — user-defined calculation parameters
//   • gratifiedTemplates — saved gratificado templates (name presets)
//
// SERVER-BACKED (confirmed API responses have a bounded, per-owner read cache):
//   • shifts, gratifications, occurrences, cycles, gratifiedEntries
//
// BOTH (server-authoritative but also cached locally for offline bootstrap):
//   • shiftTypes — migrated to server on first sync; local fallback allowed
//
// IDs starting with "local-" were created while the server was unreachable.
// They are only valid for shiftTypes (which are persisted locally).  For all
// other entities the local fallback is intentionally absent — a failed API
// call surfaces immediately so the user is never shown phantom data.
// ─────────────────────────────────────────────────────────────────────────────

const isLocalId = (id: string) => id.startsWith('local-');

export interface GratifiedConfig {
  baseSmall4h: number;
  baseLarge4h: number;
  fractionSmallPerHour: number;
  fractionLargePerHour: number;
  discountPercent: number;
  smallStart: string;
  smallEnd: string;
  largeStart: string;
  largeEnd: string;
}

export interface Cycle {
  id: string;
  name?: string;
  pattern: string[];
  startDate?: string;
  color?: string;
}

export interface GratifiedTemplate {
  name: string;
  posto?: string;
  nome?: string;
  matricula?: string;
  comando?: string;
  [key: string]: unknown;
}

export interface GratifiedEntry {
  id: string;
  date?: string;
  name?: string;
  start_time?: string;
  end_time?: string;
  startTime?: string;
  endTime?: string;
  hours?: number;
  type?: string;
  value?: number;
  subtotal?: number;
  discount_percent?: number;
  is_holiday_or_weekend?: boolean;
  note?: string;
  [key: string]: unknown;
}

interface DataStore {
  shifts: Shift[];
  shiftTypes: ShiftTypeConfig[];
  gratifications: Gratification[];
  cycles: Cycle[];
  events: CalendarEvent[];
  occurrences: Occurrence[];
  notes: Note[];
  hourBankEntries: HourBankEntry[];
  compensatories: Compensatory[];
  hourBankBalance: HourBankBalance;
  gratifiedConfig: GratifiedConfig;
  gratifiedTemplates: GratifiedTemplate[];
  gratifiedEntries: GratifiedEntry[];
  gratifiedEntriesByYear: Record<string, GratifiedEntry[]>;
  currentMonth: string;
  currentYear: string;

  setCurrentMonth: (month: string) => void;
  setCurrentYear: (year: string) => void;
  clearSyncedCollections: () => void;
  hydrateCache: () => void;

  createOccurrence: (data: Partial<Occurrence>) => Promise<Occurrence>;
  fetchOccurrences: (status?: string, classification?: string) => Promise<Occurrence[]>;
  updateOccurrence: (id: string, data: Partial<Occurrence>) => Promise<Occurrence>;
  deleteOccurrence: (id: string) => Promise<void>;

  fetchShifts: (month?: string) => Promise<Shift[]>;
  createShift: (shift: Omit<Shift, 'id' | 'user_id' | 'created_at'>) => Promise<Shift>;
  updateShift: (id: string, data: Partial<Shift>) => Promise<Shift>;
  deleteShift: (id: string) => Promise<void>;
  bulkUpsertShifts: (items: api.BulkShiftItem[]) => Promise<{ created?: number; updated?: number; total?: number; message?: string }>;

  fetchGratifications: (month?: string, year?: string) => Promise<Gratification[]>;
  createGratification: (data: Omit<Gratification, 'id' | 'user_id' | 'created_at'>) => Promise<Gratification>;
  updateGratification: (id: string, data: Partial<Gratification>) => Promise<void>;
  deleteGratification: (id: string) => Promise<void>;

  fetchMonthlyStats: (month: string) => Promise<unknown>;
  fetchYearlyStats: (year: string) => Promise<unknown>;
  fetchDashboardStats: () => Promise<unknown>;
  fetchComparisonStats: () => Promise<unknown>;

  loadData: () => Promise<void>;
  saveData: () => Promise<void>;
  resetData: () => Promise<void>;
  resetCalendarData: () => Promise<void>;
  resetGratifiedData: () => Promise<void>;
  resetOccurrencesData: () => Promise<void>;
  restoreFromBackup: (payload: Record<string, unknown>) => Promise<void>;

  fetchShiftTypes: () => Promise<ShiftTypeConfig[]>;
  createShiftType: (shiftType: Partial<ShiftTypeConfig>) => Promise<void>;
  deleteShiftType: (id: string) => Promise<void>;
  updateShiftType: (id: string, data: Partial<ShiftTypeConfig>) => Promise<void>;

  fetchCycles: () => Promise<void>;
  createCycle: (cycle: Omit<Cycle, 'id'>) => Promise<void>;
  updateCycle: (id: string, data: { name?: string; pattern?: string[] }) => Promise<void>;
  deleteCycle: (id: string) => Promise<void>;

  fetchEvents: (month?: string) => Promise<void>;
  createEvent: (data: Omit<CalendarEvent, 'id' | 'user_id' | 'created_at'>) => Promise<CalendarEvent>;
  updateEvent: (id: string, data: Partial<CalendarEvent>) => Promise<void>;
  deleteEvent: (id: string) => Promise<void>;

  fetchNotes: (month?: string) => Promise<void>;
  createNote: (data: Omit<Note, 'id' | 'user_id' | 'created_at' | 'updated_at'>) => Promise<Note>;
  updateNote: (id: string, data: Partial<Note>) => Promise<Note>;
  deleteNote: (id: string) => Promise<void>;

  setGratifiedConfig: (partial: Partial<GratifiedConfig>) => Promise<void>;
  upsertGratifiedTemplate: (template: GratifiedTemplate) => Promise<void>;
  deleteGratifiedTemplate: (name: string) => Promise<void>;
  fetchGratifiedEntries: (month?: string) => Promise<void>;
  fetchGratifiedYearEntries: (year: string) => Promise<void>;
  createGratifiedEntry: (entry: Omit<GratifiedEntry, 'id'>) => Promise<void>;
  deleteGratifiedEntry: (id: string) => Promise<void>;

  fetchHourBankBalance: () => Promise<void>;
  fetchHourBankEntries: (month?: string) => Promise<void>;
  createHourBankEntry: (data: { date: string; movement_type: string; minutes: number; reason: string; observations?: string }) => Promise<HourBankEntry>;
  updateHourBankEntry: (id: string, data: Partial<HourBankEntry>) => Promise<HourBankEntry>;
  deleteHourBankEntry: (id: string) => Promise<void>;
  fetchCompensatories: (month?: string) => Promise<void>;
  createCompensatory: (data: { date: string; minutes: number; is_full: boolean; original_shift_type?: string; original_start_time?: string; original_end_time?: string; work_start_time?: string; work_end_time?: string }) => Promise<Compensatory>;
  updateCompensatory: (id: string, data: Partial<Compensatory>) => Promise<Compensatory>;
  deleteCompensatory: (id: string) => Promise<void>;
}

/** Keys persisted locally only (server-backed entities are excluded to avoid ghost rows). */
const persistLocalSlice = (state: DataStore) => ({
  shiftTypes: state.shiftTypes,
  gratifiedConfig: state.gratifiedConfig,
  gratifiedTemplates: state.gratifiedTemplates,
});

const DEFAULT_GRATIFIED_CONFIG: GratifiedConfig = {
  baseSmall4h: 52.73,
  baseLarge4h: 75.89,
  fractionSmallPerHour: 13.4,
  fractionLargePerHour: 19.74,
  discountPercent: 10,
  smallStart: '06:01',
  smallEnd: '17:59',
  largeStart: '18:00',
  largeEnd: '06:00',
};

export const useDataStore = create<DataStore>((set, get) => ({
  shifts: [],
  shiftTypes: [],
  gratifications: [],
  cycles: [],
  events: [],
  occurrences: [],
  notes: [],
  hourBankEntries: [],
  compensatories: [],
  hourBankBalance: { balance_minutes: 0, total_credited: 0, total_used: 0, compensatory_count: 0 },
  gratifiedConfig: DEFAULT_GRATIFIED_CONFIG,
  gratifiedTemplates: [],
  gratifiedEntries: [],
  gratifiedEntriesByYear: {},
  currentMonth: getCurrentMonth(),
  currentYear: getCurrentYear(),

  setCurrentMonth: (month) => set({ currentMonth: month }),
  setCurrentYear: (year) => set({ currentYear: year }),

  clearSyncedCollections: () =>
    set({ shifts: [], shiftTypes: [], gratifications: [], occurrences: [], cycles: [], events: [], notes: [], gratifiedEntries: [], gratifiedEntriesByYear: {}, hourBankEntries: [], compensatories: [], hourBankBalance: { balance_minutes: 0, total_credited: 0, total_used: 0, compensatory_count: 0 } }),

  hydrateCache: () => {
    const lastScope = dataCache.keys().filter((key) => /^\/api\/shifts\?month=\d{4}-\d{2}$/.test(key)).slice(-1)[0];
    const month = lastScope?.split('month=')[1] || get().currentMonth;
    const annualEntries = api.readCachedGratifiedYearEntries(month.slice(0, 4));
    const read = (path: string, fallback?: string): unknown[] => {
      const value = api.readCachedData(path);
      if (Array.isArray(value)) return value;
      const other = fallback ? api.readCachedData(fallback) : undefined;
      return Array.isArray(other) ? other : [];
    };
    set({ currentMonth: month, currentYear: month.slice(0, 4),
      shifts: read(`shifts?month=${month}`) as Shift[],
      shiftTypes: read('shift-types') as ShiftTypeConfig[],
      cycles: read('cycles') as Cycle[], events: read(`events?month=${month}`, 'events') as CalendarEvent[],
      gratifiedEntries: read(`gratified-entries?month=${month}`, 'gratified-entries') as GratifiedEntry[],
      gratifiedEntriesByYear: annualEntries ? { [month.slice(0, 4)]: annualEntries as unknown as GratifiedEntry[] } : {},
      gratifications: read(`gratifications?month=${month}&year=${month.slice(0, 4)}`) as Gratification[],
      occurrences: read('occurrences') as Occurrence[],
      notes: read(`notes?month=${month}`, 'notes') as Note[],
    });
  },

  // ==================== OCCURRENCES ====================

  createOccurrence: async (data) => {
    const result: Occurrence = await api.createOccurrence(data);
    set((state) => ({ occurrences: [result, ...state.occurrences] }));
    return result;
  },

  fetchOccurrences: async (status, classification) => {
    const result: Occurrence[] = await api.getOccurrences(status, classification);
    set({ occurrences: result });
    return result;
  },

  updateOccurrence: async (id, data) => {
    const result: Occurrence = await api.updateOccurrence(id, data);
    set((state) => ({
      occurrences: state.occurrences.map((o) => (o.id === id ? result : o)),
    }));
    return result;
  },

  deleteOccurrence: async (id) => {
    await api.deleteOccurrence(id);
    set((state) => ({
      occurrences: state.occurrences.filter((o) => o.id !== id),
    }));
  },

  // ==================== SHIFTS ====================

  fetchShifts: async (month) => {
    const saved = api.readCachedData(month ? `shifts?month=${month}` : 'shifts');
    if (Array.isArray(saved)) set({ shifts: saved });
    try {
      const result: Shift[] = await api.getShifts(month);
      if (!month || month === get().currentMonth) set({ shifts: result });
      return result;
    } catch (error) {
      console.error('Error fetching shifts:', error);
      return get().shifts;
    }
  },

  createShift: async (shift) => {
    const result: Shift = await api.createShift(shift);
    set((state) => {
      const existingIndex = state.shifts.findIndex((s) => s.date === shift.date);
      if (existingIndex >= 0) {
        const updated = [...state.shifts];
        updated[existingIndex] = result;
        return { shifts: updated };
      }
      return { shifts: [...state.shifts, result] };
    });
    return result;
  },

  updateShift: async (id, data) => {
    const result: Shift = await api.updateShift(id, data);
    set((state) => ({
      shifts: state.shifts.map((s) => (s.id === id ? result : s)),
    }));
    return result;
  },

  deleteShift: async (id) => {
    await api.deleteShift(id);
    set((state) => ({ shifts: state.shifts.filter((s) => s.id !== id) }));
  },

  bulkUpsertShifts: (items) => api.bulkUpsertShifts(items),

  // ==================== GRATIFICATIONS ====================

  fetchGratifications: async (month, year) => {
    const query = new URLSearchParams();
    if (month) query.append('month', month);
    if (year) query.append('year', year);
    const saved = api.readCachedData('gratifications' + (query.size ? '?' + query : ''));
    if (Array.isArray(saved)) set({ gratifications: saved });
    try {
      const result: Gratification[] = await api.getGratifications(month, year);
      set({ gratifications: result });
      return result;
    } catch (error) {
      console.error('Error fetching gratifications:', error);
      return get().gratifications;
    }
  },

  createGratification: async (data) => {
    const result: Gratification = await api.createGratification(data);
    set((state) => ({ gratifications: [result, ...state.gratifications] }));
    return result;
  },

  updateGratification: async (id, data) => {
    await api.updateGratification(id, data);
    set((state) => ({
      gratifications: state.gratifications.map((g) =>
        g.id === id ? { ...g, ...data } : g
      ),
    }));
  },

  deleteGratification: async (id) => {
    await api.deleteGratification(id);
    set((state) => ({
      gratifications: state.gratifications.filter((g) => g.id !== id),
    }));
  },

  // ==================== STATISTICS ====================

  fetchMonthlyStats: (month) => api.getMonthlyStats(month),
  fetchYearlyStats: (year) => api.getYearlyStats(year),
  fetchDashboardStats: () => api.getDashboardStats(),
  fetchComparisonStats: () => api.getComparisonStats(),

  // ==================== LOCAL STORAGE ====================

  loadData: async () => {
    const data = await storage.getItem(STORAGE_KEY);
    if (!data) return;
    const parsed = JSON.parse(data) as Partial<DataStore>;
    set({
      // API snapshots own server-backed shift types. Never re-upload an old
      // global app_data list over an empty, authoritative server collection.
      shiftTypes: get().shiftTypes,
      gratifiedConfig: parsed?.gratifiedConfig ?? get().gratifiedConfig,
      gratifiedTemplates: parsed?.gratifiedTemplates ?? [],
    });
    await get().saveData();
  },

  saveData: async () => {
    const state = get();
    await storage.setItem(STORAGE_KEY, JSON.stringify(persistLocalSlice(state)));
  },

  resetData: async () => {
    await dataCache.clearCopy();
    await storage.removeItem(STORAGE_KEY);
    set({
      shifts: [],
      shiftTypes: [],
      gratifications: [],
      cycles: [],
      occurrences: [],
      notes: [],
      gratifiedConfig: { ...DEFAULT_GRATIFIED_CONFIG },
      gratifiedTemplates: [],
      gratifiedEntries: [],
      gratifiedEntriesByYear: {},
      hourBankEntries: [],
      compensatories: [],
      hourBankBalance: { balance_minutes: 0, total_credited: 0, total_used: 0, compensatory_count: 0 },
    });
  },

  resetCalendarData: async () => {
    await Promise.all([api.resetShifts(), api.resetCycles(), api.resetEvents()]);
    set({ shifts: [], shiftTypes: [], cycles: [], events: [] });
    await get().saveData();
  },

  resetGratifiedData: async () => {
    await api.resetGratifiedEntries();
    set({
      gratifications: [],
      gratifiedTemplates: [],
      gratifiedEntries: [],
      gratifiedEntriesByYear: {},
      gratifiedConfig: { ...DEFAULT_GRATIFIED_CONFIG },
    });
    await get().saveData();
  },

  resetOccurrencesData: async () => {
    await api.resetOccurrences();
    set({ occurrences: [] });
    await get().saveData();
  },

  restoreFromBackup: async (payload) => {
    set({
      shiftTypes: Array.isArray(payload.shiftTypes) ? payload.shiftTypes as ShiftTypeConfig[] : get().shiftTypes,
      cycles: Array.isArray(payload.cycles) ? payload.cycles as Cycle[] : get().cycles,
      gratifiedConfig: payload.gratifiedConfig ? { ...get().gratifiedConfig, ...(payload.gratifiedConfig as GratifiedConfig) } : get().gratifiedConfig,
      gratifiedTemplates: Array.isArray(payload.gratifiedTemplates) ? payload.gratifiedTemplates as GratifiedTemplate[] : get().gratifiedTemplates,
      gratifiedEntries: Array.isArray(payload.gratifiedEntries) ? payload.gratifiedEntries as GratifiedEntry[] : get().gratifiedEntries,
      gratifiedEntriesByYear: {},
      shifts: Array.isArray(payload.shifts) ? payload.shifts as Shift[] : get().shifts,
      gratifications: Array.isArray(payload.gratifications) ? payload.gratifications as Gratification[] : get().gratifications,
      notes: Array.isArray(payload.notes) ? payload.notes as Note[] : get().notes,
      hourBankEntries: Array.isArray(payload.hourBankEntries) ? payload.hourBankEntries as HourBankEntry[] : get().hourBankEntries,
      compensatories: Array.isArray(payload.compensatories) ? payload.compensatories as Compensatory[] : get().compensatories,
    });
    await get().saveData();

    // Sync server-backed collections to the API so data survives the next fetch.
    // Best-effort: log warnings but never throw — local restore already succeeded.
    try {
      if (Array.isArray(payload.shifts) && (payload.shifts as Shift[]).length > 0) {
        await api.resetShifts();
        await api.bulkUpsertShifts(
          (payload.shifts as Shift[]).map((s) => ({
            date: s.date,
            shift_type: s.shift_type,
            start_time: s.start_time ?? null,
            end_time: s.end_time ?? null,
          })),
        );
      }
    } catch (e) {
      console.warn('[restoreFromBackup] shifts sync failed:', e);
    }

    try {
      if (Array.isArray(payload.gratifiedEntries) && (payload.gratifiedEntries as GratifiedEntry[]).length > 0) {
        await api.resetGratifiedEntries();
        for (const entry of payload.gratifiedEntries as GratifiedEntry[]) {
          const date = String(entry.date ?? '');
          const name = String((entry as Record<string, unknown>).name ?? '');
          if (!date || !name) continue;
          await api.createGratifiedEntryApi({
            date,
            name,
            start_time: (entry as Record<string, unknown>).start_time as string | undefined,
            end_time: (entry as Record<string, unknown>).end_time as string | undefined,
            value: (entry as Record<string, unknown>).value as number | undefined,
            note: entry.note as string | undefined,
          });
        }
      }
    } catch (e) {
      console.warn('[restoreFromBackup] gratifiedEntries sync failed:', e);
    }

    try {
      if (Array.isArray(payload.cycles) && (payload.cycles as Cycle[]).length > 0) {
        await api.resetCycles();
        for (const cycle of payload.cycles as Cycle[]) {
          await api.createCycleApi({ name: cycle.name ?? '', pattern: cycle.pattern });
        }
      }
    } catch (e) {
      console.warn('[restoreFromBackup] cycles sync failed:', e);
    }

    try {
      if (Array.isArray(payload.notes) && (payload.notes as Note[]).length > 0) {
        await api.resetNotes();
        for (const n of payload.notes as Note[]) {
          await api.createNoteApi({ content: n.content, title: n.title, date: n.date });
        }
      }
    } catch (e) {
      console.warn('[restoreFromBackup] notes sync failed:', e);
    }

    try {
      if (Array.isArray(payload.hourBankEntries) || Array.isArray(payload.compensatories)) {
        await api.resetHourBank();
        if (Array.isArray(payload.hourBankEntries)) {
          for (const entry of payload.hourBankEntries as HourBankEntry[]) {
            await api.createHourBankEntry({
              date: entry.date,
              movement_type: entry.movement_type,
              minutes: entry.minutes,
              reason: entry.reason,
              observations: entry.observations,
            });
          }
        }
        if (Array.isArray(payload.compensatories)) {
          for (const comp of payload.compensatories as Compensatory[]) {
            await api.createCompensatory({
              date: comp.date,
              minutes: comp.minutes,
              is_full: comp.is_full,
            });
          }
        }
        await get().fetchHourBankBalance();
      }
    } catch (e) {
      console.warn('[restoreFromBackup] hourBank sync failed:', e);
    }
  },

  // ==================== SHIFT TYPES ====================

  fetchShiftTypes: async () => {
    try {
      const serverResult: ShiftTypeConfig[] = await api.getShiftTypes();
      // Only unsynced local creations may be migrated. A cached server record
      // absent from a fresh response may have been deleted on another device.
      const local: ShiftTypeConfig[] = get().shiftTypes.filter((item) => isLocalId(item.id));

      if (serverResult.length === 0 && local.length > 0) {
        const synced: ShiftTypeConfig[] = [];
        for (const st of local) {
          try {
            const created = await api.createShiftTypeApi({
              name: st.name,
              color: st.color,
              start_time: st.start_time || st.startTime,
              end_time: st.end_time || st.endTime,
              is_working: st.is_working,
              order: st.order,
            });
            synced.push(created);
          } catch {
            synced.push(st);
          }
        }
        const finalList = synced.length > 0 ? synced : local;
        set({ shiftTypes: finalList });
        get().saveData();
        return finalList;
      }

      set({ shiftTypes: serverResult });
      get().saveData();
      return serverResult;
    } catch (error) {
      console.warn('[dataStore] fetchShiftTypes failed (keeping local cache):', error);
      return get().shiftTypes;
    }
  },

  createShiftType: async (shiftType) => {
    const created = await api.createShiftTypeApi({
      name: shiftType.name ?? '', color: shiftType.color ?? '#6B7280',
      start_time: shiftType.start_time || shiftType.startTime,
      end_time: shiftType.end_time || shiftType.endTime,
      is_working: shiftType.is_working, order: shiftType.order,
    });
    set((state) => ({ shiftTypes: [...state.shiftTypes, created] }));
    await get().saveData();
  },

  deleteShiftType: async (id) => {
    if (!isLocalId(id)) await api.deleteShiftTypeApi(id);
    set((state) => ({ shiftTypes: state.shiftTypes.filter((item) => item.id !== id) }));
    await get().saveData();
  },

  updateShiftType: async (id, data) => {
    if (!isLocalId(id)) await api.updateShiftTypeApi(id, {
      name: data.name, color: data.color,
      start_time: data.start_time ?? data.startTime ?? null,
      end_time: data.end_time ?? data.endTime ?? null,
      is_working: data.is_working, order: data.order,
    });
    set((state) => ({ shiftTypes: state.shiftTypes.map((item) => item.id === id ? { ...item, ...data } : item) }));
    await get().saveData();
  },

  // ==================== CYCLES ====================

  fetchCycles: async () => {
    try {
      const result = await api.getCycles();
      set({ cycles: result as unknown as Cycle[] });
    } catch (error) {
      console.warn('[dataStore] fetchCycles failed:', error);
    }
  },

  createCycle: async (cycle) => {
    const created = await api.createCycleApi({
      name: cycle.name || 'Ciclo',
      pattern: Array.isArray(cycle.pattern) ? cycle.pattern : [],
    });
    set((state) => ({ cycles: [created as unknown as Cycle, ...state.cycles] }));
  },

  updateCycle: async (id, data) => {
    await api.updateCycleApi(id, data);
    set((state) => ({ cycles: state.cycles.map((item) => item.id === id ? { ...item, ...data } : item) }));
  },

  deleteCycle: async (id) => {
    await api.deleteCycleApi(id);
    set((state) => ({ cycles: state.cycles.filter((item) => item.id !== id) }));
  },

  // ==================== EVENTS ====================

  fetchEvents: async (month) => {
    const saved = api.readCachedData(month ? `events?month=${encodeURIComponent(month)}` : 'events');
    if (Array.isArray(saved)) set({ events: saved });
    try {
      const result = await api.getEvents(month);
      if (!month || month === get().currentMonth) set({ events: result });
    } catch (error) {
      console.warn('[dataStore] fetchEvents failed:', error);
    }
  },

  createEvent: async (data) => {
    const created = await api.createEventApi(data);
    set((state) => ({ events: [created, ...state.events] }));
    return created;
  },

  updateEvent: async (id, data) => {
    const updated = await api.updateEventApi(id, data);
    set((state) => ({ events: state.events.map((e) => (e.id === id ? updated : e)) }));
  },

  deleteEvent: async (id) => {
    await api.deleteEventApi(id);
    set((state) => ({ events: state.events.filter((e) => e.id !== id) }));
  },

  // ==================== NOTES ====================

  fetchNotes: async (month) => {
    const saved = api.readCachedData(month ? `notes?month=${encodeURIComponent(month)}` : 'notes');
    if (Array.isArray(saved)) set({ notes: saved });
    try {
      const result = await api.getNotes(month);
      if (!month || month === get().currentMonth) set({ notes: result });
    } catch (error) {
      console.warn('[dataStore] fetchNotes failed:', error);
    }
  },

  createNote: async (data) => {
    const created = await api.createNoteApi(data);
    set((state) => ({ notes: [created, ...state.notes] }));
    return created;
  },

  updateNote: async (id, data) => {
    const updated = await api.updateNoteApi(id, data);
    set((state) => ({ notes: state.notes.map((n) => (n.id === id ? updated : n)) }));
    return updated;
  },

  deleteNote: async (id) => {
    await api.deleteNoteApi(id);
    set((state) => ({ notes: state.notes.filter((n) => n.id !== id) }));
  },

  // ==================== GRATIFIED CONFIG ====================

  setGratifiedConfig: async (partial) => {
    set((state) => ({
      gratifiedConfig: { ...state.gratifiedConfig, ...partial },
    }));
    get().saveData();
  },

  upsertGratifiedTemplate: async (template) => {
    const name = (template?.name || '').trim();
    if (!name) return;
    set((state) => {
      const existingIndex = state.gratifiedTemplates.findIndex((t) => t.name === name);
      const next = [...state.gratifiedTemplates];
      const item = { ...template, name };
      if (existingIndex >= 0) {
        const merged = { ...next[existingIndex], ...item };
        next.splice(existingIndex, 1);
        return { gratifiedTemplates: [merged, ...next] };
      }
      return { gratifiedTemplates: [item, ...next] };
    });
    get().saveData();
  },

  deleteGratifiedTemplate: async (name) => {
    set((state) => ({
      gratifiedTemplates: state.gratifiedTemplates.filter((t) => t.name !== name),
    }));
    get().saveData();
  },

  fetchGratifiedEntries: async (month?: string) => {
    const saved = api.readCachedData(month ? `gratified-entries?month=${encodeURIComponent(month)}` : 'gratified-entries');
    if (Array.isArray(saved)) set({ gratifiedEntries: saved });
    try {
      const result = await api.getGratifiedEntries(month);
      if (!month || month === get().currentMonth) set({ gratifiedEntries: result as unknown as GratifiedEntry[] });
    } catch (error) {
      console.warn('[dataStore] fetchGratifiedEntries failed:', error);
    }
  },

  fetchGratifiedYearEntries: async (year) => {
    const saved = api.readCachedGratifiedYearEntries(year);
    if (saved) set((state) => ({ gratifiedEntriesByYear: {
      ...state.gratifiedEntriesByYear, [year]: saved as unknown as GratifiedEntry[],
    } }));
    // Publish the annual slice only after every page succeeds.
    const entries = await api.getGratifiedYearEntries(year);
    set((state) => ({ gratifiedEntriesByYear: {
      ...state.gratifiedEntriesByYear, [year]: entries as unknown as GratifiedEntry[],
    } }));
  },

  createGratifiedEntry: async (entry) => {
    const created = await api.createGratifiedEntryApi(entry as Parameters<typeof api.createGratifiedEntryApi>[0]);
    const year = created.date.slice(0, 4);
    set((state) => ({
      gratifiedEntries: [created as unknown as GratifiedEntry, ...state.gratifiedEntries],
      gratifiedEntriesByYear: state.gratifiedEntriesByYear[year] ? {
        ...state.gratifiedEntriesByYear,
        [year]: [created as unknown as GratifiedEntry, ...state.gratifiedEntriesByYear[year]],
      } : state.gratifiedEntriesByYear,
    }));
  },

  deleteGratifiedEntry: async (id) => {
    await api.deleteGratifiedEntryApi(id);
    set((state) => ({
      gratifiedEntries: state.gratifiedEntries.filter((item) => item.id !== id),
      gratifiedEntriesByYear: Object.fromEntries(Object.entries(state.gratifiedEntriesByYear)
        .map(([year, entries]) => [year, entries.filter((item) => item.id !== id)])),
    }));
  },

  fetchHourBankBalance: async () => {
    const balance = await api.getHourBankBalance();
    set({ hourBankBalance: balance });
  },

  fetchHourBankEntries: async (month) => {
    const entries = await api.getHourBankEntries(month);
    set({ hourBankEntries: entries });
  },

  createHourBankEntry: async (data) => {
    const entry = await api.createHourBankEntry(data);
    set((s) => ({ hourBankEntries: [entry, ...s.hourBankEntries] }));
    get().fetchHourBankBalance();
    return entry;
  },

  updateHourBankEntry: async (id, data) => {
    const updated = await api.updateHourBankEntry(id, data);
    set((s) => ({ hourBankEntries: s.hourBankEntries.map((e) => e.id === id ? updated : e) }));
    get().fetchHourBankBalance();
    return updated;
  },

  deleteHourBankEntry: async (id) => {
    await api.deleteHourBankEntry(id);
    set((s) => ({ hourBankEntries: s.hourBankEntries.filter((e) => e.id !== id) }));
    get().fetchHourBankBalance();
  },

  fetchCompensatories: async (month) => {
    const comps = await api.getCompensatories(month);
    set({ compensatories: comps });
  },

  createCompensatory: async (data) => {
    const comp = await api.createCompensatory(data);
    set((s) => ({ compensatories: [comp, ...s.compensatories] }));
    get().fetchHourBankBalance();
    return comp;
  },

  updateCompensatory: async (id, data) => {
    const updated = await api.updateCompensatory(id, data);
    set((s) => ({ compensatories: s.compensatories.map((c) => c.id === id ? updated : c) }));
    get().fetchHourBankBalance();
    return updated;
  },

  deleteCompensatory: async (id) => {
    await api.deleteCompensatory(id);
    set((s) => ({ compensatories: s.compensatories.filter((c) => c.id !== id) }));
    get().fetchHourBankBalance();
  },
}));

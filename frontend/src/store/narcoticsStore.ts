import { create } from 'zustand';
import { useEffect } from 'react';
import { storage } from '../utils/storage';
import { DEFAULT_DRUGS, DrugDefinition, validateDrug } from '../utils/narcotics';
import { useAuthStore } from './authStore';
import { dataCache } from '../services/dataCache';

interface State {
  owner: string | null; drugs: DrugDefinition[]; loading: boolean; error: string | null;
  load: (owner: string) => Promise<void>;
  save: (owner: string, drugs: DrugDefinition[]) => Promise<void>;
}
let generation = 0;
export const useNarcoticsStore = create<State>((set, get) => ({
  owner: null, drugs: [], loading: false, error: null,
  load: async (owner) => {
    if (get().owner === owner) return;
    const request = ++generation;
    set({ owner, drugs: [], loading: true, error: null });
    try {
      const raw = await storage.getItem(`patrol_drugs_v1:${owner}`, true);
      const drugs: DrugDefinition[] = raw ? JSON.parse(raw) : DEFAULT_DRUGS.map((drug) => ({ ...drug }));
      if (!Array.isArray(drugs) || drugs.length > 50) throw new Error('Configuração inválida.');
      drugs.forEach(validateDrug);
      if (new Set(drugs.map((drug) => drug.id)).size !== drugs.length) throw new Error('Substâncias duplicadas.');
      if (request === generation) set({ drugs, loading: false });
    } catch {
      if (request === generation) set({ loading: false, error: 'Não foi possível ler a configuração. Volte a abrir esta página para tentar novamente.', owner: null });
    }
  },
  save: async (owner, drugs) => {
    if (get().owner !== owner) throw new Error('A sessão mudou. Volte a abrir a configuração.');
    if (drugs.length > 50) throw new Error('Máximo de 50 substâncias.');
    drugs.forEach(validateDrug);
    if (new Set(drugs.map((drug) => drug.id)).size !== drugs.length) throw new Error('Substâncias duplicadas.');
    const request = generation;
    await storage.setItem(`patrol_drugs_v1:${owner}`, JSON.stringify(drugs), true);
    if (request === generation && get().owner === owner) set({ drugs });
  },
}));
export function useDrugSettings() {
  const userId = useAuthStore((state) => state.user?.user_id);
  const token = useAuthStore((state) => state.sessionToken);
  const owner = userId || (token ? dataCache.owner : null);
  const state = useNarcoticsStore();
  useEffect(() => { if (owner) void useNarcoticsStore.getState().load(owner); }, [owner]);
  return { ...state, currentOwner: owner, ready: !!owner && state.owner === owner && !state.loading };
}

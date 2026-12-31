import { useSyncExternalStore } from "react";
import { type Plant, SPECIES } from "./care";
const KEY = "loam.v1";
type State = { plants: Plant[]; current: string | null; sound: boolean; party: boolean };
const empty: State = { plants: [], current: null, sound: true, party: false };
const okPlant = (p: Plant) => p && typeof p.id === "string" && typeof p.name === "string" && SPECIES.some((s) => s.id === p.species) && Number.isFinite(p.dryDays) && Number.isFinite(p.anchor?.at) && Array.isArray(p.log);
function read(): State {
  try { const o = JSON.parse(localStorage.getItem(KEY) ?? "null"); return o ? { ...empty, ...o, plants: Array.isArray(o.plants) ? o.plants.filter(okPlant) : [] } : empty; } catch { return empty; }
}
let state = read(); const subs = new Set<() => void>();
export const get = () => state;
export let saveFailed = false;
export function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  try { localStorage.setItem(KEY, JSON.stringify(state)); saveFailed = false; } catch { saveFailed = true; }
  subs.forEach((f) => f());
}
addEventListener("storage", (e) => { if (e.key === KEY) { state = read(); subs.forEach((f) => f()); } });
export const useStore = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), get);
export const putPlant = (p: Plant) => set((s) => ({ plants: s.plants.map((x) => (x.id === p.id ? p : x)) }));

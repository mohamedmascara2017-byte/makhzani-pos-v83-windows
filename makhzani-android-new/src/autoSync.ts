import AsyncStorage from "@react-native-async-storage/async-storage";
export const BASELINE_PREFIX = "makhzani-pos:auto-sync-baseline:v1:";
export const CONFLICT_PREFIX = "makhzani-pos:auto-sync-conflict:v1:";
export const SAFETY_PREFIX = "makhzani-pos:auto-sync-safety:v1:";
export type SyncBaseline = { revision: number; payload: any; savedAt: string };
export async function getBaseline(storeId: string): Promise<SyncBaseline | null> {
  const raw = await AsyncStorage.getItem(BASELINE_PREFIX + storeId);
  if (!raw) return null;
  try { return JSON.parse(raw) as SyncBaseline; } catch { return null; }
}
export async function saveBaseline(storeId: string, revision: number, payload: any) {
  await AsyncStorage.setItem(BASELINE_PREFIX + storeId, JSON.stringify({ revision, payload, savedAt: new Date().toISOString() }));
}
export async function saveConflict(storeId: string, conflict: any) {
  await AsyncStorage.setItem(CONFLICT_PREFIX + storeId, JSON.stringify(conflict));
}
export async function getConflict(storeId: string) {
  const raw = await AsyncStorage.getItem(CONFLICT_PREFIX + storeId);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
export async function clearConflict(storeId: string) {
  await AsyncStorage.removeItem(CONFLICT_PREFIX + storeId);
}
export async function saveSafetyBackup(storeId: string, backup: any) {
  await AsyncStorage.setItem(SAFETY_PREFIX + storeId, JSON.stringify(backup));
}
export function samePayload(a: any, b: any) {
  if (!a || !b) return a === b;
  const clean = (value: any) => {
    if (typeof value !== "object" || value === null) return value;
    const { exportedAt: _exportedAt, ...rest } = value;
    return rest;
  };
  return JSON.stringify(clean(a)) === JSON.stringify(clean(b));
}

export async function getSafetyBackup(storeId: string): Promise<any|null> {
  const raw=await AsyncStorage.getItem(SAFETY_PREFIX+storeId);
  if(!raw)return null;
  try{return JSON.parse(raw);}catch{return null;}
}

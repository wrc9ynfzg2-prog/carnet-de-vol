// Stockage local (IndexedDB) + état en mémoire. Fonctionne entièrement hors ligne.
import { pack } from './pack';
import { Base, Collection, COLLECTIONS, Reglages, defaultReglages, Journal, Vol, Seance } from './model';

const DB_NAME = 'carnet-de-vol';
const DB_VERSION = 2; // 2 : collection « chronos »

type Mem = Record<Collection, Map<string, any>>;
export const mem: Mem = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map()])) as Mem;

let db: IDBDatabase;
const listeners = new Set<() => void>();
export let version = 0;

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify() {
  version++;
  listeners.forEach((f) => f());
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function txDone(t: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

export async function openStore(): Promise<void> {
  db = await new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const c of COLLECTIONS) if (!d.objectStoreNames.contains(c)) d.createObjectStore(c, { keyPath: 'id' });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const t = db.transaction(COLLECTIONS, 'readonly');
  for (const c of COLLECTIONS) {
    const all: any[] = await req(t.objectStore(c).getAll());
    mem[c] = new Map(all.map((x) => [x.id, x]));
  }
  try {
    await navigator.storage?.persist?.();
  } catch {}
  notify();
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return req(db.transaction('meta').objectStore('meta').get(key));
}
export async function setMeta(key: string, val: any): Promise<void> {
  const t = db.transaction('meta', 'readwrite');
  t.objectStore('meta').put(val, key);
  await txDone(t);
}

// Liste des enregistrements modifiés localement et pas encore envoyés au serveur.
export async function getDirty(): Promise<Record<string, string[]>> {
  return (await getMeta<Record<string, string[]>>('dirty')) || {};
}
async function markDirty(items: { c: Collection; id: string }[]) {
  const d = await getDirty();
  for (const { c, id } of items) {
    const s = new Set(d[c] || []);
    s.add(id);
    d[c] = [...s];
  }
  await setMeta('dirty', d);
  onLocalChange?.();
}
export let onLocalChange: (() => void) | undefined;
export function setOnLocalChange(f: () => void) {
  onLocalChange = f;
}

// Écrit des enregistrements (local), marque pour synchro.
export async function putMany(c: Collection, items: Base[], opts: { fromRemote?: boolean } = {}) {
  if (!items.length) return;
  const t = db.transaction(c, 'readwrite');
  const st = t.objectStore(c);
  for (const it of items) {
    if (!opts.fromRemote) it.updatedAt = Date.now();
    st.put(it);
    mem[c].set(it.id, it);
  }
  await txDone(t);
  if (!opts.fromRemote) await markDirty(items.map((i) => ({ c, id: i.id })));
  notify();
}
export async function put(c: Collection, item: Base) {
  return putMany(c, [item]);
}
export async function remove(c: Collection, id: string) {
  const it = mem[c].get(id);
  if (!it) return;
  const tomb = { ...it, deleted: true };
  if (tomb.journal) tomb.journal = [...tomb.journal, { at: new Date().toISOString(), action: 'suppression' } as Journal];
  await put(c, tomb);
}
export async function clearAll() {
  const t = db.transaction([...COLLECTIONS, 'meta'], 'readwrite');
  for (const c of COLLECTIONS) t.objectStore(c).clear();
  t.objectStore('meta').clear();
  await txDone(t);
  for (const c of COLLECTIONS) mem[c].clear();
  notify();
}

export function list<T extends Base>(c: Collection): T[] {
  const out: T[] = [];
  for (const v of mem[c].values()) if (!v.deleted) out.push(v);
  return out;
}
export function get<T extends Base>(c: Collection, id: string): T | undefined {
  const v = mem[c].get(id);
  return v && !v.deleted ? v : undefined;
}
export function reglages(): Reglages {
  const r = get<Reglages>('reglages', 'reglages');
  const d = defaultReglages();
  if (!r) return d;
  const anciens = pack()?.clesProfilAnciennes || [];
  return { ...d, ...r, profilPack: Object.assign({}, d.profilPack, ...anciens.map((k) => (r as any)[k] || {}), r.profilPack || {}) };
}

// Tri chronologique stable (vols sans date en fin de leur affectation)
export function volsTries(): Vol[] {
  const all = list<Vol>('vols').sort(cmpVol);
  const sansDate = all.filter((v) => !v.date);
  if (!sansDate.length) return all;
  // Vols sans date (reprise) : placés juste après la ligne qui les précède dans l'ancien carnet
  const out = all.filter((v) => v.date);
  const src = (v: Vol) => { const m = (v.source || '').match(/^(.*)!(\d+)$/); return m ? { f: m[1], n: +m[2] } : null; };
  for (const v of sansDate) {
    const sv = src(v);
    let idx = -1;
    if (sv) out.forEach((x, i) => { const sx = src(x); if (sx && sx.f === sv.f && sx.n < sv.n && (idx < 0 || src(out[idx])!.n <= sx.n)) idx = i; });
    if (idx < 0) out.push(v); else out.splice(idx + 1, 0, v);
  }
  return out;
}
export function cmpVol(a: Vol, b: Vol): number {
  return (a.date || '9999').localeCompare(b.date || '9999') || (a.depTime || demiOrder(a)).localeCompare(b.depTime || demiOrder(b)) || (a.source || a.id).localeCompare(b.source || b.id, 'fr', { numeric: true });
}
function demiOrder(v: Vol) {
  return v.demiJournee === 'PM' ? '12:00' : v.demiJournee === 'AM' ? '06:00' : '09:00';
}
export function seancesTriees(): Seance[] {
  return list<Seance>('seances').sort((a, b) => a.date.localeCompare(b.date) || (a.source || a.id).localeCompare(b.source || b.id, 'fr', { numeric: true }));
}

// Enregistre un vol en tenant le journal des modifications (exigence de traçabilité).
const SUIVIS: Record<string, string> = {
  date: 'Date', dep: 'Départ', depTime: 'Heure départ', arr: 'Arrivée', arrTime: 'Heure arrivée', immat: 'Immatriculation',
  typeCode: 'Type', categorie: 'Catégorie', regime: 'Régime', cdb: 'CDB', total: 'Temps total', nuit: 'Nuit', ifr: 'IFR',
  decJour: 'Décollages jour', decNuit: 'Décollages nuit', attJour: 'Atterrissages jour', attNuit: 'Atterrissages nuit',
  remarques: 'Remarques', 'fn.pic': 'PIC', 'fn.spic': 'SPIC', 'fn.picus': 'PICUS', 'fn.copi': 'Copilote', 'fn.dual': 'Double', 'fn.instr': 'Instructeur',
  minutes: 'Durée', fstd: 'FSTD', fonction: 'Fonction',
};
function val(o: any, k: string) {
  return k.split('.').reduce((a, p) => (a == null ? a : a[p]), o);
}
export async function saveWithJournal<T extends Vol | Seance>(c: 'vols' | 'seances', item: T) {
  const old = mem[c].get(item.id) as T | undefined;
  const at = new Date().toISOString();
  const j: Journal[] = [...(old?.journal || item.journal || [])];
  if (!old || old.deleted) j.push({ at, action: 'création' });
  else
    for (const k of Object.keys(SUIVIS)) {
      const a = val(old, k), b = val(item, k);
      if (a === undefined && b === undefined) continue;
      if (String(a ?? '') !== String(b ?? '')) j.push({ at, action: 'modification', champ: SUIVIS[k], avant: String(a ?? ''), apres: String(b ?? '') });
    }
  item.journal = j;
  await put(c, item);
}

// Échéances calculées : dernière date (ou celle de l'échéance qui la renouvelle, si plus récente) + validité.
export function echeanceCalculee(q: import('./model').Qualif, toutes: import('./model').Qualif[]): string | undefined {
  if (!q.validiteMois) return undefined;
  let d = q.delivrance;
  if (q.renouveleePar) {
    const o = toutes.find((x) => x.code === q.renouveleePar && x.code !== q.code);
    if (o?.delivrance && o.delivrance > (d || '')) d = o.delivrance;
  }
  if (!d) return undefined;
  const e = addMonthsS(d, q.validiteMois);
  if (q.finDeAnnee) return e.slice(0, 4) + '-12-31';
  if (!q.finDeMois) return e;
  const [y, m] = e.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
function addMonthsS(d: string, n: number) {
  const [y, m, j] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(j, last));
  return dt.toISOString().slice(0, 10);
}
export async function recalcQualifs() {
  const qs = list<import('./model').Qualif>('qualifs');
  for (const q of qs) {
    const e = echeanceCalculee(q, qs);
    if (e && (e !== q.echeance || q.mode !== 'echeance')) await put('qualifs', { ...q, echeance: e, mode: 'echeance' } as import('./model').Qualif);
  }
}

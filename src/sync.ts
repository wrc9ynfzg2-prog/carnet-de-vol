// Synchronisation entre appareils via Firebase (Firestore + Authentication, offre gratuite).
// Principe : chaque enregistrement porte updatedAt ; on envoie les modifications locales, puis on récupère
// tout ce qui a changé côté serveur depuis la dernière synchro. En cas de conflit, la version la plus récente gagne.
import { initializeApp, FirebaseApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, sendPasswordResetEmail, onAuthStateChanged, signOut, Auth, User, setPersistence, indexedDBLocalPersistence } from 'firebase/auth';
import { getFirestore, collection, doc, writeBatch, getDocs, query, where, orderBy, Firestore, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore/lite';
import { COLLECTIONS, Collection, Chrono } from './model';
import { getDirty, setMeta, getMeta, mem, putMany, setOnLocalChange, get, put, list, remove } from './store';
import { chronoDepuisRaccourci, memeChrono } from './raccourci';
import { loadAerodromes } from './aero';
import { FIREBASE_CONFIG } from './firebase-config';

export interface EtatSync {
  configure: boolean;
  user: string | null;
  enCours: boolean;
  derniere: number | null;
  erreur: string;
  enAttente: number;
}
export const etat: EtatSync = { configure: false, user: null, enCours: false, derniere: null, erreur: '', enAttente: 0 };
const ecouteurs = new Set<() => void>();
export function onSync(f: () => void) {
  ecouteurs.add(f);
  return () => ecouteurs.delete(f);
}
function maj(p: Partial<EtatSync>) {
  Object.assign(etat, p);
  ecouteurs.forEach((f) => f());
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let fs: Firestore | null = null;
let user: User | null = null;

export function configFirebase(): any {
  if (FIREBASE_CONFIG && (FIREBASE_CONFIG as any).apiKey) return FIREBASE_CONFIG;
  try {
    return JSON.parse(localStorage.getItem('firebaseConfig') || 'null');
  } catch {
    return null;
  }
}
export function enregistrerConfig(txt: string) {
  // Accepte le bloc copié depuis la console Firebase (const firebaseConfig = {...};)
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('Bloc firebaseConfig introuvable');
  const js = m[0].replace(/([{,]\s*)([A-Za-z_]+)\s*:/g, '$1"$2":').replace(/'/g, '"').replace(/,\s*}/, '}');
  const cfg = JSON.parse(js);
  if (!cfg.apiKey || !cfg.projectId) throw new Error('apiKey ou projectId manquant');
  localStorage.setItem('firebaseConfig', JSON.stringify(cfg));
}

export async function initSync() {
  const cfg = configFirebase();
  const d = await getDirty();
  maj({ enAttente: Object.values(d).reduce((a, b) => a + b.length, 0), derniere: (await getMeta<number>('lastSyncAt')) || null });
  if (!cfg) return;
  app = initializeApp(cfg);
  auth = getAuth(app);
  await setPersistence(auth, indexedDBLocalPersistence).catch(() => {});
  fs = getFirestore(app);
  maj({ configure: true });
  onAuthStateChanged(auth, (u) => {
    user = u;
    maj({ user: u?.email || null });
    if (u) synchroniser();
  });
  setOnLocalChange(() => {
    getDirty().then((d) => maj({ enAttente: Object.values(d).reduce((a, b) => a + b.length, 0) }));
    planifier();
  });
  window.addEventListener('online', () => synchroniser());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') synchroniser();
  });
  // Sur iPhone, l'app installée ne signale pas toujours son retour au premier plan
  window.addEventListener('pageshow', () => synchroniser());
  window.addEventListener('focus', () => synchroniser());
  // Toutes les minutes tant que l'app est affichée (vols démarrés/arrêtés sur l'autre appareil ou avec le raccourci)
  setInterval(() => { if (document.visibilityState === 'visible') synchroniser(); }, 60 * 1000);
}

let timer: any;
function planifier() {
  clearTimeout(timer);
  timer = setTimeout(() => synchroniser(), 3000);
}

export async function connexion(email: string, mdp: string) {
  if (!auth) throw new Error('Synchronisation non configurée');
  await signInWithEmailAndPassword(auth, email, mdp);
}
export async function motDePasseOublie(email: string) {
  if (!auth) throw new Error('Synchronisation non configurée');
  await sendPasswordResetEmail(auth, email.trim());
}
export async function deconnexion() {
  if (auth) await signOut(auth);
}

let enCours: Promise<void> | null = null;
export function synchroniser(): Promise<void> {
  if (!fs || !user || !navigator.onLine) return Promise.resolve();
  if (enCours) return enCours;
  enCours = (async () => {
    maj({ enCours: true, erreur: '' });
    try {
      const base = `users/${user!.uid}`;
      // 1. Envoi des modifications locales
      const dirty = await getDirty();
      for (const c of Object.keys(dirty) as Collection[]) {
        const ids = dirty[c];
        const envoye = new Map<string, number>();
        for (let i = 0; i < ids.length; i += 400) {
          const b = writeBatch(fs!);
          for (const id of ids.slice(i, i + 400)) {
            const it = mem[c].get(id);
            if (!it) continue;
            envoye.set(id, it.updatedAt);
            b.set(doc(fs!, base, c, encodeURIComponent(id)), JSON.parse(JSON.stringify(it)));
          }
          await b.commit();
        }
        // On ne retire de la file que ce qui n'a pas été modifié pendant l'envoi.
        const rest = await getDirty();
        rest[c] = (rest[c] || []).filter((x) => !envoye.has(x) || mem[c].get(x)?.updatedAt !== envoye.get(x));
        await setMeta('dirty', rest);
      }
      // 2. Réception des modifications distantes
      const last = (await getMeta<Record<string, number>>('lastPull')) || {};
      for (const c of COLLECTIONS) {
        const since = Math.max(0, (last[c] || 0) - 10 * 60 * 1000); // marge pour les horloges décalées
        const snap = await getDocs(query(collection(fs!, base, c), where('updatedAt', '>', since), orderBy('updatedAt')));
        const recus: any[] = [];
        let max = since;
        snap.forEach((d) => {
          const it = d.data();
          max = Math.max(max, it.updatedAt || 0);
          const loc = mem[c].get(it.id);
          if (!loc || (it.updatedAt || 0) > (loc.updatedAt || 0)) recus.push(it);
        });
        if (recus.length) await putMany(c, recus, { fromRemote: true });
        last[c] = max;
      }
      await setMeta('lastPull', last);
      // 3. Vols démarrés / arrêtés avec le raccourci iPhone
      await importerRaccourcis(base);
      await setMeta('lastSyncAt', Date.now());
      const d = await getDirty();
      maj({ derniere: Date.now(), enAttente: Object.values(d).reduce((a, b) => a + b.length, 0) });
    } catch (e: any) {
      maj({ erreur: e?.message || String(e) });
    } finally {
      maj({ enCours: false });
      enCours = null;
    }
  })();
  return enCours;
}

// Raccourci iPhone : documents users/{uid}/raccourcis/{id} → enregistrements « chronos ».
// Un vol terminé est retiré de la liste du raccourci une fois repris dans le carnet.
// Tolère les erreurs de saisie du raccourci (espace ou retour à la ligne autour de l'identifiant) et
// remet l'état à « non » quand le vol en cours a été arrêté ou supprimé dans le carnet.
async function importerRaccourcis(base: string) {
  const snap = await getDocs(collection(fs!, base, 'raccourcis'));
  const etatDoc = snap.docs.find((d) => d.id === 'etat');
  const brut = etatDoc?.data().encours;
  let ec = typeof brut === 'string' ? brut.trim() : '';
  if (!ec) ec = 'non';
  // Regroupe les documents par identifiant nettoyé (« 2026… » et « ␠2026… » = le même vol)
  const groupes = new Map<string, { refs: any[]; x: any }>();
  for (const d of snap.docs) {
    if (d.id === 'etat') continue;
    const id = d.id.trim();
    const g = groupes.get(id) || { refs: [], x: {} };
    g.refs.push(d.ref);
    for (const [k, v] of Object.entries(d.data())) if (v !== undefined && v !== null && v !== '' && g.x[k] === undefined) g.x[k] = v;
    groupes.set(id, g);
  }
  if (groupes.size) await loadAerodromes();
  const supprimer = async (refs: any[]) => { for (const r of refs) await deleteDoc(r).catch(() => {}); };
  // Vol de moins de 5 minutes = appui par erreur (règle du pilote, 2026-12-20) : supprimé automatiquement
  const enregistrer = async (c: Chrono, loc?: Chrono) => {
    if (c.fin && Date.parse(c.fin) - Date.parse(c.debut) < 5 * 60000) { if (loc) await remove('chronos', c.id); return; }
    if (!loc || !memeChrono(loc, c)) await put('chronos', c);
  };
  const orphelins: { refs: any[]; x: any }[] = [];
  for (const [id, g] of groupes) {
    const loc0 = mem.chronos.get('rac-' + id) as Chrono | undefined;
    if (loc0?.deleted) { await supprimer(g.refs); if (ec === id) ec = 'non'; continue; }
    if (!g.x.debut) { if (g.x.fin) orphelins.push(g); continue; }
    const loc = get<Chrono>('chronos', 'rac-' + id);
    const c = chronoDepuisRaccourci(id, g.x, loc);
    if (!c) continue;
    await enregistrer(c, loc);
    if (c.fin) { await supprimer(g.refs); if (ec === id) ec = 'non'; }
  }
  // Fin de vol enregistrée sous un autre identifiant : on la rattache au dernier vol en cours démarré avant
  for (const g of orphelins) {
    const fin = (g.x.fin?.toDate ? g.x.fin.toDate() : new Date(g.x.fin)).toISOString();
    const ouvert = list<Chrono>('chronos').filter((c) => c.id.startsWith('rac-') && !c.fin && c.debut <= fin).sort((a, b) => b.debut.localeCompare(a.debut))[0];
    if (ouvert) {
      const c = chronoDepuisRaccourci(ouvert.id.slice(4), { ...g.x, debut: ouvert.debut }, ouvert);
      if (c) await enregistrer(c, ouvert);
      await supprimer(groupes.get(ouvert.id.slice(4))?.refs || []);
    }
    await supprimer(g.refs);
  }
  // Vol arrêté dans le carnet (ou déjà terminé) : le prochain appui du raccourci doit démarrer un vol
  if (ec !== 'non') {
    const loc = mem.chronos.get('rac-' + ec) as Chrono | undefined;
    if (loc && (loc.deleted || loc.fin)) ec = 'non';
  }
  if (brut !== ec) await setDoc(doc(fs!, base, 'raccourcis', 'etat'), { encours: ec }, { merge: true });
}

// Ce que voit le raccourci sur le serveur (Réglages > Raccourci iPhone)
export async function lireEtatRaccourci(): Promise<{ encours: unknown; docs: { id: string; debut?: string; fin?: string }[] } | null> {
  if (!fs || !user) return null;
  const snap = await getDocs(collection(fs, `users/${user.uid}`, 'raccourcis'));
  const t = (v: any) => (v?.toDate ? v.toDate().toISOString() : v ? String(v) : undefined);
  const e = snap.docs.find((d) => d.id === 'etat');
  return {
    encours: e?.data().encours,
    docs: snap.docs.filter((d) => d.id !== 'etat').map((d) => ({ id: d.id, debut: t(d.data().debut), fin: t(d.data().fin) })),
  };
}
export async function remettreRaccourciAZero() {
  if (!fs || !user) return;
  await setDoc(doc(fs, `users/${user.uid}`, 'raccourcis', 'etat'), { encours: 'non' }, { merge: true });
  await synchroniser();
}

// Vol démarré avec le raccourci et arrêté dans le carnet : on prévient le raccourci (le prochain appui redémarrera un vol)
export async function terminerRaccourci(chronoId: string) {
  if (!fs || !user || !chronoId.startsWith('rac-')) return;
  const base = `users/${user.uid}`;
  try {
    await setDoc(doc(fs, base, 'raccourcis', chronoId.slice(4)), { fin: serverTimestamp() }, { merge: true });
    await setDoc(doc(fs, base, 'raccourcis', 'etat'), { encours: 'non' }, { merge: true });
  } catch {}
}

// Valeurs à copier dans le raccourci (Réglages > Raccourci iPhone)
export function infosRaccourci() {
  const cfg = configFirebase();
  if (!user || !cfg) return null;
  return { apiKey: cfg.apiKey as string, projectId: cfg.projectId as string, uid: user.uid, refreshToken: user.refreshToken };
}

// Raccourci iPhone « Vol » (pilote, 2026-12-19) : un seul bouton démarre puis arrête un vol.
// Le raccourci écrit directement dans Firestore (API REST) : users/{uid}/raccourcis/{id} avec debut/fin (heure du serveur)
// et la position GPS en texte ; users/{uid}/raccourcis/etat.encours = id du vol en cours, « non » sinon
// (le champ doit toujours exister : l'app Raccourcis s'arrête sur une clé absente, et un texte vide compte comme « une valeur »).
// Le carnet transforme ensuite ces documents en enregistrements « chronos » (vols à compléter).
import { Chrono } from './model';
import { adProche } from './aero';

const num = (s: unknown) => {
  const n = parseFloat(String(s ?? '').replace(',', '.').trim());
  return Number.isFinite(n) ? n : undefined;
};
const iso = (t: any): string | undefined => (t?.toDate ? t.toDate().toISOString() : typeof t === 'string' && t ? t : undefined);

// Document du raccourci → enregistrement du carnet (null si rien d'exploitable)
export function chronoDepuisRaccourci(docId: string, x: any, loc?: Chrono): Chrono | null {
  const debut = iso(x?.debut);
  if (!debut) return null;
  const depLat = num(x.depLat), depLon = num(x.depLon), arrLat = num(x.arrLat), arrLon = num(x.arrLon);
  const c: Chrono = {
    ...(loc || {}),
    id: 'rac-' + docId,
    updatedAt: loc?.updatedAt || 0,
    debut,
    depLat: depLat ?? loc?.depLat,
    depLon: depLon ?? loc?.depLon,
    dep: loc?.dep || (depLat !== undefined && depLon !== undefined ? adProche(depLat, depLon)?.code : undefined),
  };
  const fin = iso(x.fin) || loc?.fin;
  if (fin) {
    c.fin = fin;
    c.arrLat = arrLat ?? loc?.arrLat;
    c.arrLon = arrLon ?? loc?.arrLon;
    c.arr = loc?.arr || (c.arrLat !== undefined && c.arrLon !== undefined ? adProche(c.arrLat, c.arrLon)?.code : undefined);
  }
  for (const k of Object.keys(c) as (keyof Chrono)[]) if (c[k] === undefined) delete c[k];
  return c;
}

export const memeChrono = (a: Chrono, b: Chrono) =>
  (['debut', 'fin', 'dep', 'arr', 'depLat', 'depLon', 'arrLat', 'arrLon'] as const).every((k) => (a[k] ?? null) === (b[k] ?? null));

// Textes à coller dans le raccourci
export function textesRaccourci(i: { apiKey: string; projectId: string; uid: string }) {
  const docs = `projects/${i.projectId}/databases/(default)/documents/users/${i.uid}`;
  return {
    urlJeton: `https://securetoken.googleapis.com/v1/token?key=${i.apiKey}`,
    urlEtat: `https://firestore.googleapis.com/v1/${docs}/raccourcis/etat`,
    urlCommit: `https://firestore.googleapis.com/v1/projects/${i.projectId}/databases/(default)/documents:commit`,
    jsonDebut: `{"writes":[{"update":{"name":"${docs}/raccourcis/⟦ID⟧","fields":{"depLat":{"stringValue":"⟦Latitude⟧"},"depLon":{"stringValue":"⟦Longitude⟧"}}},"updateTransforms":[{"fieldPath":"debut","setToServerValue":"REQUEST_TIME"}]},{"update":{"name":"${docs}/raccourcis/etat","fields":{"encours":{"stringValue":"⟦ID⟧"}}}}]}`,
    // Fin : nouveau document « f + date » (le carnet le rattache au vol en cours), sans réutiliser l'identifiant lu sur le serveur
    jsonFin: `{"writes":[{"update":{"name":"${docs}/raccourcis/f⟦ID⟧","fields":{"arrLat":{"stringValue":"⟦Latitude⟧"},"arrLon":{"stringValue":"⟦Longitude⟧"}}},"updateTransforms":[{"fieldPath":"fin","setToServerValue":"REQUEST_TIME"}]},{"update":{"name":"${docs}/raccourcis/etat","fields":{"encours":{"stringValue":"non"}}}}]}`,
  };
}

// Import / export du carnet complet en JSON (sauvegarde, reprise de l'existant).
import { COLLECTIONS, Collection } from './model';
import { list, putMany, mem } from './store';

export function exporterJson(): string {
  const data: Record<string, any[]> = {};
  for (const c of COLLECTIONS) data[c] = list(c);
  return JSON.stringify({ format: 'carnet-de-vol', version: 1, exporte: new Date().toISOString(), data });
}

export interface BilanImport {
  ajoutes: number;
  ignores: number;
  parCollection: Record<string, number>;
}

// Fusionne : un enregistrement déjà présent (même identifiant) n'est remplacé que si l'import est plus récent.
export async function importerJson(txt: string, ecraser = false): Promise<BilanImport> {
  const o = JSON.parse(txt);
  if (o.format !== 'carnet-de-vol' || !o.data) throw new Error("Ce fichier n'est pas une sauvegarde du carnet.");
  const bilan: BilanImport = { ajoutes: 0, ignores: 0, parCollection: {} };
  for (const c of COLLECTIONS) {
    const items: any[] = o.data[c] || [];
    const aEcrire = items.filter((it) => {
      const ex = mem[c as Collection].get(it.id);
      return ecraser || !ex || ex.deleted || (it.updatedAt || 0) > (ex.updatedAt || 0);
    });
    bilan.ignores += items.length - aEcrire.length;
    bilan.ajoutes += aEcrire.length;
    bilan.parCollection[c] = aEcrire.length;
    // putMany met à jour updatedAt et marque pour la synchro
    for (let i = 0; i < aEcrire.length; i += 200) await putMany(c as Collection, aEcrire.slice(i, i + 200));
  }
  return bilan;
}

export function telecharger(nom: string, contenu: Blob | string, type = 'application/octet-stream') {
  const blob = typeof contenu === 'string' ? new Blob([contenu], { type }) : contenu;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// Sur iPhone/iPad, la feuille de partage permet « Ouvrir dans PDF Expert », « Enregistrer dans Fichiers », etc.
export async function partagerOuTelecharger(nom: string, blob: Blob) {
  const file = new File([blob], nom, { type: blob.type });
  const nav = navigator as any;
  if (nav.canShare && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: nom });
      return;
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
    }
  }
  telecharger(nom, blob);
}

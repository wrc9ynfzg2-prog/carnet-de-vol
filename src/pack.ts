// Pack de règles : régime supplémentaire, actions périodiques, objectif d'heures, limites d'heures, repos, échéances.
// Le pack n'est pas dans le code : le pilote l'importe sur chaque appareil (Réglages › Pack de règles).
// Il est gardé dans le stockage local de l'appareil et n'est pas synchronisé.
import { REGIMES, type Qualif } from './model';

export type Activation = string; // 'toujours' ou une clé de libelles.competences
export interface ActionDef {
  id: string;
  famille: string; // ex. famille 1 / famille 2 (libellés dans libelles.familles)
  nature: 'SOL' | 'VOL';
  libelle: string;
  mois: number;
  moisSi?: { competence: string; mois: number }; // autre périodicité quand cette compétence est active
  active: Activation;
  finAnnee?: boolean;
  note?: string;
  unite: string;
  compteur?: object; // action faite par accumulation d'approches
  auto?: string; // calculée à partir des vols par le code du pack
}
// objectif : heures à faire sur une période glissante ; rempli par completer()
export interface Pack {
  format: 'carnet-pack';
  version: number;
  code: string; // calculs du pack (voir regles.ts)
  nom: string;
  // régime de vol ajouté par le pack : clé stockée dans les vols, libellés
  regime: { cle: string; libelle: string; court: string; pluriel: string; pluriel2: string };
  libelles: {
    profil: string; // ex. « Profil … »
    unites: string; // titre de la liste des groupes suivis
    suivre: string; // libellé de la case d'activation
    familles: string[]; // deux familles d'actions, dans l'ordre d'affichage
    objectif?: string; // rempli par completer()
    competences: Record<string, string>; // compétences activables (avec une date, sauf celles de competencesOui)
    competencesOui?: string[];
    aideCompetences?: Record<string, string>;
    fonction?: string;
  };
  unites: string[];
  actions: ActionDef[];
  approches?: Record<string, '2D' | '3D'>; // types d'approche ajoutés à la liste
  aideLimites?: string;
  aideActions?: string;
  objectif?: { totalH: number; nuitH: number; mois: number; titre: string; perdue: string; perdueCourt: [string, string]; champ: string; controle: string; aRetrouver: string; atteinte: string; aide: string };
  limites?: { id: 'mois' | 'trimestre' | 'annee'; titre: string; limite: number }[];
  repos?: {
    types: string[];
    // zones de nuit (dans l'ordre de test) : fuseaux (expression régulière) et/ou codes pays ; sinon zone « autre »
    zones: { id: string; nom: string; nuit: [number, number]; tz?: string; pays?: string[] }[];
    libelles: { titre: string; options: Record<string, string>; autreZone: string; unite: string; formuleCharge: string; fenetre: string; fenetres: Record<string, string>; fenetreSansTerrain: string; decalage: string; aideDecalage: string };
    chargeMax: number; volsMax: number; amplitude: { normale: number } & Record<string, number>; // + une durée par option de libelles.options
  };
  qualifs?: Partial<Qualif>[];
  affectations?: { regime: string; civiles: string[] }; // regime : expression régulière des affectations du régime du pack
  typesCivilAussi?: string[];
  typesEquipage?: string[];
  clesProfilAnciennes?: string[]; // anciens noms du champ du profil dans les réglages (lus dans l'ordre)
  medical?: { codes: string[] };
}

const CLE = 'packRegles';
let courant: Pack | null = null;
// L'objectif d'heures est repéré dans le fichier par son contenu, quel que soit le nom que le pack lui donne
function completer(p: Pack): Pack {
  const x = p as any, cle = Object.keys(x).find((k) => x[k]?.aRetrouver);
  return cle ? { ...p, objectif: x[cle], libelles: { ...p.libelles, objectif: x.libelles[cle] } } : p;
}
const VERSION_MIN = 4; // un pack plus ancien est ignoré : le réimporter
try { courant = JSON.parse(localStorage.getItem(CLE) || 'null'); } catch { courant = null; }
if (courant && !(courant.version >= VERSION_MIN && courant.regime && courant.code)) courant = null;
if (courant) courant = completer(courant);
// Régime du pack : SPE est sa clé ('' sans pack, ne correspond à aucun vol)
export const SPE: string = courant?.regime.cle || '';
export const estSpe = (r?: string) => !!SPE && r === SPE;
export const libSpe = () => courant!.regime;
if (courant) REGIMES[SPE] = courant.regime.libelle;
// classe CSS d'un régime
export const classeRegime = (r?: string) => (estSpe(r) ? 'spe' : r || '');

export const pack = () => courant;
export function installerPack(p: Pack) {
  if (p?.format !== 'carnet-pack' || !Array.isArray(p.actions)) throw new Error("Ce fichier n'est pas un pack de règles.");
  if (!(p.version >= VERSION_MIN)) throw new Error('Pack trop ancien : demande la nouvelle version.');
  localStorage.setItem(CLE, JSON.stringify(p));
  courant = completer(p);
}
export function retirerPack() {
  localStorage.removeItem(CLE);
  courant = null;
}
export const familles = () => courant?.libelles.familles || [];

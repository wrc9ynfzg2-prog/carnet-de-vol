// Modèle de données du carnet. Toutes les durées sont en minutes entières, toutes les heures en UTC.

export type Categorie = 'avion' | 'planeur' | 'tmg' | 'ulm';
export type Regime = string; // 'civil', 'national' ou le régime défini par le pack
export type Fonction = 'pic' | 'spic' | 'picus' | 'copi' | 'dual' | 'instr';

export const CATEGORIES: Record<Categorie, string> = {
  avion: 'Avion',
  planeur: 'Planeur',
  tmg: 'Motoplaneur (TMG)',
  ulm: 'ULM classe 3',
};
export const REGIMES: Record<Regime, string> = {
  civil: 'Civil EASA',
  national: 'National (ULM)',
};
export const FONCTIONS: Record<Fonction, string> = {
  pic: 'PIC',
  spic: 'SPIC (élève PIC)',
  picus: 'PICUS',
  copi: 'Copilote',
  dual: 'Double commande',
  instr: 'Instructeur',
};

export interface Base {
  id: string;
  updatedAt: number; // ms epoch, pour la synchro
  deleted?: boolean;
}

// Vol enregistré avec le bouton Démarrer / Arrêter (2026-12-19) : heures UTC et position GPS, à compléter ensuite en vrai vol.
export interface Chrono extends Base {
  debut: string; // ISO UTC
  fin?: string;
  depLat?: number; depLon?: number; dep?: string;
  arrLat?: number; arrLon?: number; arr?: string;
  volId?: string; // vol créé à partir de cet enregistrement
}

export interface Journal {
  at: string; // ISO
  action: 'création' | 'modification' | 'import' | 'suppression';
  champ?: string;
  avant?: string;
  apres?: string;
  note?: string;
}

export interface Approche {
  type: string;
  nb: number;
}

// Escale moteurs tournants : arrivée puis redépart du même terrain pendant le vol
export interface Escale {
  code: string;
  date: string;
  arrTime: string;
  depTime: string;
  attJour: number;
  attNuit: number;
  tag: number;
  tagNuit: number;
  rdg: number;
  decJour: number;
  decNuit: number;
  approches: Approche[];
}
export function escaleVide(date: string, code = ''): Escale {
  return { code, date, arrTime: '', depTime: '', attJour: 0, attNuit: 0, tag: 0, tagNuit: 0, rdg: 0, decJour: 0, decNuit: 0, approches: [] };
}
const CPT = ['attJour', 'attNuit', 'tag', 'tagNuit', 'rdg', 'decJour', 'decNuit'] as const;
function fusionApp(a: Approche[], b: Approche[], signe = 1): Approche[] {
  const m = new Map<string, number>();
  for (const x of a) m.set(x.type, (m.get(x.type) || 0) + x.nb);
  for (const x of b) m.set(x.type, (m.get(x.type) || 0) + signe * x.nb);
  return [...m].filter(([, n]) => n > 0).map(([type, nb]) => ({ type, nb }));
}
// Vol enregistré -> compteurs propres au départ / à l'arrivée finale (totaux moins les escales)
export function sansEscales<T extends Vol>(v: T): T {
  const e = v.etapes || [];
  if (!e.length) return v;
  const n: any = { ...v };
  for (const k of CPT) n[k] = Math.max(0, ((v as any)[k] || 0) - e.reduce((s, x) => s + (x[k] || 0), 0));
  n.approches = fusionApp(v.approches, e.flatMap((x) => x.approches), -1);
  return n;
}
// Compteurs saisis au départ / à l'arrivée finale + escales -> totaux du vol enregistré
export function avecEscales<T extends Vol>(v: T): T {
  const e = (v.etapes || []).filter((x) => x.code);
  const n: any = { ...v, etapes: e.length ? e : undefined, escales: e.length ? e.map((x) => x.code) : undefined };
  for (const k of CPT) n[k] = ((v as any)[k] || 0) + e.reduce((s, x) => s + (x[k] || 0), 0);
  n.approches = fusionApp(v.approches, e.flatMap((x) => x.approches));
  return n;
}

export interface Vol extends Base {
  date: string; // AAAA-MM-JJ, '' si inconnue
  dep: string;
  depTime: string; // hh:mm UTC ou ''
  arr: string;
  arrTime: string;
  demiJournee: string; // AM, PM, AM-PM
  immat: string;
  typeCode: string;
  categorie: Categorie;
  regime: Regime;
  affectation: string;
  cdb: string; // SELF ou trigramme/nom
  total: number;
  nuit: number;
  ifr: number;
  imcReel: number;
  imcSimule: number;
  pilSecurite: string;
  fn: Record<Fonction, number>;
  decJour: number;
  decNuit: number;
  attJour: number;
  attNuit: number;
  approches: Approche[];
  tag?: number; // touchers (touch-and-go) de jour
  tagNuit?: number; // touchers de nuit
  rdg?: number; // remises de gaz
  remorques: number; // planeurs remorqués par moi
  // Temps d'activité et repos (types définis par le pack de règles) : début / fin réels d'activité (hh:mm UTC, facultatifs) et durée max d'amplitude
  debutActivite?: string;
  finActivite?: string;
  amplitudeOption?: string; // option du pack qui réduit l'amplitude maximale
  lancement: string; // planeur : treuil, remorqué, autonome
  nbLancements: number;
  escales?: string[]; // terrains intermédiaires, moteurs tournants (codes OACI), tenus à jour depuis etapes
  etapes?: Escale[]; // détail des escales ; les compteurs du vol (att, dec, TAG, RDG, approches) incluent ceux des escales
  nature: string;
  remarques: string;
  actions: string[]; // ids des actions périodiques réalisées pendant ce vol
  journal: Journal[];
  source?: string;
}

export interface Seance extends Base {
  date: string;
  fstd: string; // type : FFS, FNPT II, BITD...
  qualifFstd: string; // numéro d'agrément
  fonction: 'élève' | 'instructeur' | 'examinateur';
  minutes: number;
  instructeur: string;
  exercice: string;
  affectation: string;
  regime: Regime;
  remarques: string;
  actions: string[];
  journal: Journal[];
  source?: string;
}

export interface TypeAvion extends Base {
  // id = code du type (ex. C172)
  constructeur: string;
  modele: string;
  variante: string;
  categorie: Categorie;
  moteurs: 'SE' | 'ME';
  equipage: 'SP' | 'MP';
  turbine: boolean;
  regimeDefaut: Regime;
  classe: string; // ex. SEP(T), QT
  tw: boolean;
  rg: boolean;
  vp: boolean;
  slpc: boolean;
  civilAussi?: boolean; // vols du régime du pack comptés aussi en civil (QT civile détenue sur ce type)
}

export interface Aeronef extends Base {
  // id = immatriculation
  typeCode: string;
  exploitant: string;
}

export interface Terrain extends Base {
  // id = code OACI (ou code perso)
  nom: string;
  lat: number;
  lon: number;
  pays: string;
}

export interface Report extends Base {
  categorie: Categorie;
  dateArret: string;
  libelle: string;
  total: number;
  pic: number;
  copi: number;
  dual: number;
  instr: number;
  nuit: number;
  ifr: number;
  attJour: number;
  attNuit: number;
  regime: Regime;
  note: string;
  remplace: boolean; // vrai quand les vols du carnet papier ont été ressaisis un par un
}

export type ModeAlerte = 'echeance' | 'aucune' | 'expiree';

export interface Qualif extends Base {
  nom: string;
  regime: Regime;
  cadre: string; // 'civil' ou le régime du pack
  mode: ModeAlerte;
  delivrance: string;
  echeance: string; // AAAA-MM-JJ
  preavis: number[]; // jours avant échéance
  code: string; // SEP, IRSE, MED1... sert aux calculs
  notes: string;
  validiteMois?: number; // si renseigné : échéance = dernière date + validité
  finDeAnnee?: boolean; // principe de fin d'année : échéance au 31 décembre de la dernière année de validité
  finDeMois?: boolean; // méthode fin de mois : échéance au dernier jour du dernier mois de validité
  renouveleePar?: string; // code d'une autre échéance dont le passage renouvelle celle-ci 
}

export interface Realisation extends Base {
  action: string; // id de l'action périodique
  date: string;
  volId?: string;
  note: string;
}

export interface Reglages extends Base {
  // id = 'reglages'
  nom: string;
  prenom: string;
  adresse: string;
  naissance: string;
  licence: string;
  autorite: string;
  profilPack: {
    actif: boolean;
    unites: string[]; // groupes d'actions périodiques suivis
    [competence: string]: string | boolean | string[]; // compétences du pack : date d'activation ('' si inactive) ou oui/non
  };
  actionsPerso: ActionPerso[];
  heureLocale: boolean;
  saisieDecimale: boolean; // saisie des temps en heures décimales (1,5 = 1 h 30)
  repos?: ReglagesRepos;
}
// Temps d'activité et repos : réglages propres au pack de règles
export type NuitRepos = string;
export interface ReglagesRepos { autre?: [number, number]; decalage?: boolean; nuitRepos?: NuitRepos }

export interface ActionPerso {
  id: string;
  unite: string;
  famille: string;
  nature: 'SOL' | 'VOL';
  libelle: string;
  mois: number;
}

export type Collection = 'vols' | 'seances' | 'types' | 'aeronefs' | 'terrains' | 'reports' | 'qualifs' | 'realisations' | 'reglages' | 'chronos';
export const COLLECTIONS: Collection[] = ['vols', 'seances', 'types', 'aeronefs', 'terrains', 'reports', 'qualifs', 'realisations', 'reglages', 'chronos'];

export function emptyFn(): Record<Fonction, number> {
  return { pic: 0, spic: 0, picus: 0, copi: 0, dual: 0, instr: 0 };
}

export function newId(prefix = ''): string {
  const r = crypto.getRandomValues(new Uint8Array(8));
  return prefix + Date.now().toString(36) + Array.from(r, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 8);
}

export function newVol(): Vol {
  return {
    id: newId('v'), updatedAt: Date.now(), date: new Date().toISOString().slice(0, 10),
    dep: '', depTime: '', arr: '', arrTime: '', demiJournee: '', immat: '', typeCode: '',
    categorie: 'avion', regime: 'civil', affectation: '', cdb: 'SELF', total: 0, nuit: 0, ifr: 0,
    imcReel: 0, imcSimule: 0, pilSecurite: '', fn: emptyFn(), decJour: 0, decNuit: 0, attJour: 0,
    attNuit: 0, approches: [], remorques: 0, lancement: '', nbLancements: 0, nature: '', remarques: '',
    actions: [], journal: [],
  };
}

export function defaultReglages(): Reglages {
  return {
    id: 'reglages', updatedAt: 0, nom: '', prenom: '', adresse: '', naissance: '', licence: '', autorite: 'DGAC (France)',
    profilPack: { actif: true, unites: [] },
    actionsPerso: [],
    heureLocale: false,
    saisieDecimale: true,
  };
}

// Itinéraire complet : départ, escales, arrivée
export function itineraire(v: { dep: string; arr: string; escales?: string[]; etapes?: Escale[] }): string[] {
  return [v.dep, ...(v.etapes ? v.etapes.map((e) => e.code) : v.escales || []), v.arr].filter(Boolean);
}
export function routeTexte(v: { dep: string; arr: string; escales?: string[]; etapes?: Escale[] }, sep = ' → '): string {
  return [v.dep || '?', ...(v.etapes ? v.etapes.map((e) => e.code) : v.escales || []), v.arr || '?'].join(sep);
}

// ---- Durées ----
export function hm(min: number | undefined | null, vide = ''): string {
  if (!min) return vide;
  const s = min < 0 ? '-' : '';
  const m = Math.abs(Math.round(min));
  return `${s}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
// Heures décimales : 90 min -> « 1,5 » ; 85 min -> « 1,42 » (2 décimales au plus)
export function dec(min: number | undefined | null, vide = ''): string {
  if (!min) return vide;
  return String(Math.round((min / 60) * 100) / 100).replace('.', ',');
}
// En saisie décimale, un nombre seul est un nombre d'heures (« 2 » = 2 h) ; « h:mm » reste accepté
export function parseDec(s: string): number {
  s = (s || '').trim().replace('h', ':').replace(',', '.');
  if (!s) return 0;
  if (s.includes(':')) return parseHm(s);
  return Math.round((parseFloat(s) || 0) * 60);
}
export function parseHm(s: string): number {
  s = (s || '').trim().replace('h', ':').replace(',', '.');
  if (!s) return 0;
  if (s.includes(':')) {
    const [h, m] = s.split(':');
    return (parseInt(h || '0', 10) || 0) * 60 + (parseInt(m || '0', 10) || 0);
  }
  if (s.includes('.')) return Math.round(parseFloat(s) * 60); // heures décimales
  return parseInt(s, 10) || 0; // minutes
}
export function diffTimes(a: string, b: string): number {
  if (!/^\d\d?:\d\d$/.test(a) || !/^\d\d?:\d\d$/.test(b)) return 0;
  let d = parseHm(b) - parseHm(a);
  if (d < 0) d += 24 * 60;
  return d;
}
export function fnTotal(v: { fn: Record<Fonction, number> }): number {
  return Object.values(v.fn).reduce((a, b) => a + b, 0);
}
// PIC au sens EASA : PIC + SPIC + PICUS + instructeur
export function picEasa(v: Vol): number {
  return v.fn.pic + v.fn.spic + v.fn.picus + v.fn.instr;
}
export function dateFr(d: string): string {
  if (!d) return '—';
  const [y, m, j] = d.split('-');
  return `${j}/${m}/${y}`;
}
export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
export function addMonths(d: string, n: number): string {
  const [y, m, j] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(j, last));
  return dt.toISOString().slice(0, 10);
}
export function addDays(d: string, n: number): string {
  const dt = new Date(d + 'T00:00:00Z');
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}
export function endOfMonth(d: string): string {
  const [y, m] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

// Immatriculation à afficher : « immat. inconnue » quand elle n'a pas été retrouvée (pilote, 2026-12-16)
export const immatTexte = (v: { immat?: string }) => v.immat || 'immat. inconnue';

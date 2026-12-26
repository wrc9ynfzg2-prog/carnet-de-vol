import { SPE, libSpe } from './pack';
// Totaux et statistiques : toujours recalculés depuis les vols (jamais stockés), plus les reports papier.
import { Vol, Report, Seance, TypeAvion, Categorie, Regime, CATEGORIES, REGIMES, picEasa, immatTexte } from './model';
import { list, get } from './store';

export interface Filtre {
  du: string;
  au: string;
  categories: Categorie[]; // vide = toutes
  regimes: Regime[];
  typeCode: string;
  immat: string;
  affectation: string;
  regle: '' | 'IFR' | 'VFR';
  jourNuit: '' | 'nuit' | 'jour';
  texte: string;
}
export function filtreVide(): Filtre {
  return { du: '', au: '', categories: [], regimes: [], typeCode: '', immat: '', affectation: '', regle: '', jourNuit: '', texte: '' };
}

export function categoriesPresentes(): Record<string, string> {
  const s = new Set(list<Vol>('vols').map((v) => v.categorie));
  return Object.fromEntries(Object.entries(CATEGORIES).filter(([k]) => s.has(k as Categorie)));
}
export function regimesPresents(): Record<string, string> {
  // Le régime national = les heures ULM : déjà filtrables par la catégorie, on ne le propose pas en double
  const s = new Set(list<Vol>('vols').map((v) => v.regime));
  return Object.fromEntries(Object.entries(REGIMES).filter(([k]) => k !== 'national' && s.has(k as Regime)));
}

// Vol du régime du pack sur un type où le pilote détient la QT civile : compté dans les deux régimes
export function civilAussi(v: Vol): boolean {
  return v.regime === SPE && !!typeDe(v)?.civilAussi;
}
export function estCivil(v: Vol): boolean {
  return v.regime === 'civil' || civilAussi(v);
}
export function matchRegimes(v: Vol, regs: Regime[]): boolean {
  return !regs.length || regs.includes(v.regime) || (regs.includes('civil') && civilAussi(v));
}

export function filtrer(vols: Vol[], f: Filtre): Vol[] {
  const t = f.texte.trim().toUpperCase();
  return vols.filter((v) => {
    if (f.du && (!v.date || v.date < f.du)) return false;
    if (f.au && (!v.date || v.date > f.au)) return false;
    if (f.categories.length && !f.categories.includes(v.categorie)) return false;
    if (!matchRegimes(v, f.regimes)) return false;
    if (f.typeCode && v.typeCode !== f.typeCode) return false;
    if (f.immat && v.immat !== f.immat) return false;
    if (f.affectation && v.affectation !== f.affectation) return false;
    if (f.regle === 'IFR' && !v.ifr) return false;
    if (f.regle === 'VFR' && v.ifr) return false;
    if (f.jourNuit === 'nuit' && !v.nuit) return false;
    if (f.jourNuit === 'jour' && v.nuit) return false;
    if (t && ![v.dep, v.arr, ...(v.escales || []), v.immat, v.typeCode, v.cdb, v.affectation, v.remarques, v.date].some((x) => (x || '').toUpperCase().includes(t))) return false;
    return true;
  });
}

export interface Totaux {
  nb: number;
  total: number;
  se: number;
  me: number;
  mp: number;
  pic: number; // PIC pur
  spic: number;
  picus: number;
  copi: number;
  dual: number;
  instr: number;
  picEasa: number;
  nuit: number;
  ifr: number;
  imcReel: number;
  imcSimule: number;
  decJour: number;
  decNuit: number;
  attJour: number;
  attNuit: number;
  approches: number;
  tag: number;
  rdg: number;
  remorques: number;
  lancements: number;
}
export function totauxVides(): Totaux {
  return { nb: 0, total: 0, se: 0, me: 0, mp: 0, pic: 0, spic: 0, picus: 0, copi: 0, dual: 0, instr: 0, picEasa: 0, nuit: 0, ifr: 0, imcReel: 0, imcSimule: 0, decJour: 0, decNuit: 0, attJour: 0, attNuit: 0, approches: 0, tag: 0, rdg: 0, remorques: 0, lancements: 0 };
}
export function typeDe(v: Vol): TypeAvion | undefined {
  return get<TypeAvion>('types', v.typeCode);
}
export function ajouter(t: Totaux, v: Vol) {
  const ty = typeDe(v);
  t.nb++;
  t.total += v.total;
  if (ty?.equipage === 'MP') t.mp += v.total;
  else if (ty?.moteurs === 'ME') t.me += v.total;
  else t.se += v.total;
  t.pic += v.fn.pic;
  t.spic += v.fn.spic;
  t.picus += v.fn.picus;
  t.copi += v.fn.copi;
  t.dual += v.fn.dual;
  t.instr += v.fn.instr;
  t.picEasa += picEasa(v);
  t.nuit += v.nuit;
  t.ifr += v.ifr;
  t.imcReel += v.imcReel;
  t.imcSimule += v.imcSimule;
  t.decJour += v.decJour;
  t.decNuit += v.decNuit;
  t.attJour += v.attJour;
  t.attNuit += v.attNuit;
  t.approches += v.approches.reduce((a, b) => a + (b.nb || 0), 0);
  t.tag += (v.tag || 0) + (v.tagNuit || 0);
  t.rdg += v.rdg || 0;
  t.remorques += v.remorques;
  t.lancements += v.nbLancements;
}
export function ajouterReport(t: Totaux, r: Report) {
  t.total += r.total;
  t.pic += r.pic;
  t.picEasa += r.pic + r.instr;
  t.copi += r.copi;
  t.dual += r.dual;
  t.instr += r.instr;
  t.nuit += r.nuit;
  t.ifr += r.ifr;
  t.attJour += r.attJour;
  t.attNuit += r.attNuit;
}
export function totaux(vols: Vol[]): Totaux {
  const t = totauxVides();
  vols.forEach((v) => ajouter(t, v));
  return t;
}

export function reportsActifs(f?: Filtre): Report[] {
  return list<Report>('reports').filter((r) => !r.remplace && (!f || ((!f.categories.length || f.categories.includes(r.categorie)) && (!f.regimes.length || f.regimes.includes(r.regime)) && (!f.au || r.dateArret <= f.au) && !f.du && !f.typeCode && !f.immat && !f.affectation && !f.regle && !f.jourNuit && !f.texte)));
}

export type Dimension = 'categorie' | 'regime' | 'typeCode' | 'immat' | 'affectation' | 'annee' | 'mois' | 'equipage' | 'moteurs' | 'regle' | 'jourNuit' | 'fonction' | 'cdb';
export const DIMENSIONS: Record<Dimension, string> = {
  categorie: 'Catégorie', regime: 'Régime', typeCode: "Type d'aéronef", immat: 'Immatriculation', affectation: 'Affectation',
  annee: 'Année', mois: 'Mois', equipage: 'Mono / multipilote', moteurs: 'Mono / multimoteur', regle: 'IFR / VFR',
  jourNuit: 'Jour / nuit', fonction: 'Fonction principale', cdb: 'Commandant de bord',
};
export function cle(v: Vol, d: Dimension): string {
  const ty = typeDe(v);
  switch (d) {
    case 'categorie': return CATEGORIES[v.categorie];
    case 'regime': return civilAussi(v) ? `${libSpe().libelle} + civil (QT civile)` : v.regime === 'national' ? 'ULM' : REGIMES[v.regime];
    case 'typeCode': return v.typeCode || '—';
    case 'immat': return immatTexte(v);
    case 'affectation': return v.affectation || '—';
    case 'annee': return v.date ? v.date.slice(0, 4) : 'sans date';
    case 'mois': return v.date ? v.date.slice(0, 7) : 'sans date';
    case 'equipage': return ty?.equipage === 'MP' ? 'Multipilote' : 'Monopilote';
    case 'moteurs': return ty?.moteurs === 'ME' ? 'Multimoteur' : 'Monomoteur';
    case 'regle': return v.ifr >= v.total && v.total > 0 ? 'IFR' : v.ifr > 0 ? 'Mixte IFR/VFR' : 'VFR';
    case 'jourNuit': return v.nuit >= v.total && v.total > 0 ? 'Nuit' : v.nuit > 0 ? 'Jour et nuit' : 'Jour';
    case 'fonction': {
      const [k] = Object.entries(v.fn).sort((a, b) => b[1] - a[1])[0];
      return ({ pic: 'PIC', spic: 'SPIC', picus: 'PICUS', copi: 'Copilote', dual: 'Double', instr: 'Instructeur' } as any)[k];
    }
    case 'cdb': return v.cdb || '—';
  }
}
export function grouper(vols: Vol[], d: Dimension): [string, Totaux][] {
  const m = new Map<string, Totaux>();
  for (const v of vols) {
    const k = cle(v, d);
    if (!m.has(k)) m.set(k, totauxVides());
    ajouter(m.get(k)!, v);
  }
  return [...m.entries()];
}

export function totauxSeances(s: Seance[]) {
  return { nb: s.length, minutes: s.reduce((a, b) => a + b.minutes, 0) };
}

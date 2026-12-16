// Alertes : échéances de qualifications, expérience récente, prorogation SEP, variantes, EQA/EPA Marine.
import { Vol, Seance, Qualif, Realisation, Reglages, addMonths, addDays, endOfMonth, today, daysBetween, hm, picEasa, dateFr, itineraire } from './model';
import { list, reglages, volsTries } from './store';
import { typeDe } from './stats';

export type Niveau = 'rouge' | 'orange' | 'vert' | 'gris';
export interface Alerte {
  id: string;
  unite?: string;
  groupe: string;
  niveau: Niveau;
  titre: string;
  detail: string;
  echeance?: string;
  periodeMois?: number; // EQA/EPA : périodicité de l'action
  progres?: { label: string; fait: number; requis: number; fmt?: 'hm' }[];
}

// ---------- EQA / EPA (IP 65.5.00/ALAVIA, éd. 02 ind. C) ----------
export interface ActionPeriodique {
  id: string;
  famille: 'EQA' | 'EPA';
  nature: 'SOL' | 'VOL';
  libelle: string;
  mois: (p: Reglages['profilMarine'], date: string) => number;
  activeDepuis: (p: Reglages['profilMarine']) => string | null; // '' = toujours actif ; null = inactif
  regle45j?: boolean;
  finAnnee?: boolean; // principe de fin d'année : échéance au 31 décembre de l'année obtenue
  note?: string;
  unite: string;
  perso?: boolean;
  compteur?: { nb: number; min2D: number }; // action faite par accumulation (ex. 3 approches dont 1 en 2D)
}
const toujours = () => '';
export const ACTIONS: ActionPeriodique[] = [
  { id: 'eqa-survie', famille: 'EQA', nature: 'SOL', libelle: 'Conférence de survie', mois: () => 12, finAnnee: true, activeDepuis: toujours, unite: '28F' },
  { id: 'eqa-evac', famille: 'EQA', nature: 'SOL', libelle: "Exercice d'évacuation", mois: () => 12, finAnnee: true, activeDepuis: toujours, unite: '28F' },
  { id: 'eqa-ccp', famille: 'EQA', nature: 'SOL', libelle: 'Contrôle de connaissance particulière', mois: () => 12, activeDepuis: toujours, unite: '28F' },
  { id: 'eqa-att', famille: 'EQA', nature: 'VOL', libelle: '3 atterrissages dont au moins 1 de nuit', mois: () => 1, activeDepuis: toujours, unite: '28F', note: 'Sans atterrissage de nuit dans le mois : vol de jour uniquement.' },
  { id: 'eqa-app', famille: 'EQA', nature: 'VOL', libelle: "3 procédures d'arrivée aux instruments dont 1 en 2D", mois: () => 1, activeDepuis: toujours, unite: '28F', compteur: { nb: 3, min2D: 1 } },
  { id: 'eqa-prevol', famille: 'EQA', nature: 'VOL', libelle: '1 visite PREVOL', mois: () => 1, activeDepuis: toujours, unite: '28F' },
  { id: 'eqa-stdj', famille: 'EQA', nature: 'VOL', libelle: '1 vol de standardisation de jour', mois: (p, d) => (p.fami && d >= p.fami ? 4 : 3), activeDepuis: toujours, unite: '28F' },
  { id: 'eqa-stdn', famille: 'EQA', nature: 'VOL', libelle: '1 vol de standardisation de nuit (PIL ENT / PIL OPS)', mois: () => 6, activeDepuis: (p) => (p.nuitStd ? '' : null), unite: '28F' },
  { id: 'eqa-nba', famille: 'EQA', nature: 'VOL', libelle: '1 navigation basse altitude', mois: () => 3, activeDepuis: toujours, unite: '28F' },
  { id: 'eqa-gtp', famille: 'EQA', nature: 'VOL', libelle: '1 extinction / rallumage GTP', mois: () => 6, activeDepuis: toujours, unite: '28F' },
  { id: 'eqa-train', famille: 'EQA', nature: 'VOL', libelle: '1 sortie du train en secours', mois: () => 12, activeDepuis: toujours, unite: '28F' },
  { id: 'eqa-piste', famille: 'EQA', nature: 'VOL', libelle: 'Piste limitative : 1 percée, 1 atterrissage, 1 décollage', mois: () => 4, activeDepuis: (p) => p.pisteCourte || null, unite: '28F' },
  { id: 'eqa-ifr', famille: 'EQA', nature: 'VOL', libelle: '1 vol IFR supervisé (examen CVI)', mois: () => 12, activeDepuis: toujours, unite: '28F' },
  { id: 'eqa-ped', famille: 'EQA', nature: 'VOL', libelle: 'Vol de standardisation pédagogique avec instructeur CEFAé / ATO (FAMI)', mois: () => 12, activeDepuis: (p) => p.fami || null, unite: '28F' },
  { id: 'epa-conf', famille: 'EPA', nature: 'SOL', libelle: '1 conférence sécurité / aviation', mois: () => 4, activeDepuis: toujours, regle45j: true, unite: '28F' },
  { id: 'epa-nba', famille: 'EPA', nature: 'VOL', libelle: '1 navigation basse altitude OU 1 vol mixte (CAM/CAG)', mois: () => 6, activeDepuis: toujours, unite: '28F' },
  { id: 'epa-ifretr', famille: 'EPA', nature: 'VOL', libelle: "1 IFR à l'étranger (procédure anglaise)", mois: () => 6, activeDepuis: toujours, unite: '28F' },
  { id: 'epa-af', famille: 'EPA', nature: 'VOL', libelle: '1 procédure atterrissage forcé simulé', mois: () => 6, activeDepuis: toujours, unite: '28F' },
  { id: 'epa-groupe', famille: 'EPA', nature: 'VOL', libelle: '1 vol de groupe (équipier / leader)', mois: () => 6, activeDepuis: (p) => p.volGroupe || null, unite: '28F' },
];

export const UNITES = ['28F', '24F', '57S', '21F/23F', 'EAT', '50S'];

// Toutes les actions connues (28F intégrées + actions ajoutées par le pilote pour les autres unités)
export function toutesActions(): ActionPeriodique[] {
  const perso = (reglages().actionsPerso || []).map((a): ActionPeriodique => ({
    id: a.id, famille: a.famille, nature: a.nature, libelle: a.libelle, unite: a.unite, perso: true,
    mois: () => a.mois, activeDepuis: toujours, regle45j: a.mois === 4 && a.famille === 'EPA',
  }));
  return [...ACTIONS, ...perso];
}
// Actions suivies : unités cochées, compétences activées
export function actionsSuivies(): ActionPeriodique[] {
  const p = reglages().profilMarine;
  if (!p.actif) return [];
  const u = p.unites?.length ? p.unites : ['28F'];
  return toutesActions().filter((a) => u.includes(a.unite) && a.activeDepuis(p) !== null);
}

export function realisationsDe(actionId: string): string[] {
  const dates = new Set<string>();
  for (const r of list<Realisation>('realisations')) if (r.action === actionId && r.date) dates.add(r.date);
  for (const v of list<Vol>('vols')) if (v.regime === 'militaire' && v.actions?.includes(actionId) && v.date) dates.add(v.date);
  for (const s of list<Seance>('seances')) if (s.regime === 'militaire' && s.actions?.includes(actionId) && s.date) dates.add(s.date);
  for (const d of autoDates(actionId)) dates.add(d);
  return [...dates].sort();
}

// EQA/EPA déduits automatiquement des vols militaires
// Étranger = terrain dont le code OACI ne commence pas par LF (règle du pilote)
const etranger = (code: string) => !!code && !/^LF/i.test(code.trim());
// IFR à l'étranger : temps IFR noté ou approche aux instruments notée, et un terrain hors LF (escales comprises)
const ifrEtranger = (v: Vol) => (v.ifr > 0 || v.approches.some((a) => a.nb > 0)) && itineraire(v).some(etranger);
// Pourquoi le dernier vol à l'étranger n'a pas compté (aide au pilote)
function diagEtranger(derniere?: string): string {
  const v = list<Vol>('vols').filter((x) => x.date && itineraire(x).some(etranger) && (!derniere || x.date > derniere))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!v) return '';
  const pb = [v.regime !== 'militaire' ? `régime ${v.regime === 'civil' ? 'civil' : v.regime}, pas militaire` : '', !(v.ifr > 0 || v.approches.length) ? 'ni temps IFR ni approche notés' : ''].filter(Boolean);
  return pb.length ? `Vol du ${dateFr(v.date)} (${itineraire(v).join(' → ')}) non compté : ${pb.join(' et ')}` : '';
}
export function autoDates(actionId: string): string[] {
  const vols = list<Vol>('vols').filter((v) => v.date && v.regime === 'militaire');
  if (actionId === 'epa-ifretr') return vols.filter(ifrEtranger).map((v) => v.date);
  if (actionId === 'eqa-att') {
    // 3 atterrissages (TAG compris) dans le mois calendaire : acquis le jour du 3e
    const out: string[] = [];
    const parMois = new Map<string, Vol[]>();
    for (const v of vols) parMois.set(v.date.slice(0, 7), [...(parMois.get(v.date.slice(0, 7)) || []), v]);
    for (const [, l] of parMois) {
      let n = 0;
      for (const v of l.sort((a, b) => (a.date + a.depTime).localeCompare(b.date + b.depTime))) {
        n += v.attJour + v.attNuit + (v.tag || 0) + (v.tagNuit || 0);
        if (n >= 3) { out.push(v.date); break; }
      }
    }
    return out;
  }
  return [];
}

// Approche 2D (sans guidage vertical) ou 3D (avec guidage vertical) d'après son libellé
export function classeApproche(t: string): '2D' | '3D' | '' {
  const u = (t || '').toUpperCase();
  if (/\b3D\b/.test(u)) return '3D';
  if (/\b2D\b/.test(u)) return '2D';
  if (/VNAV|LPV|ILS|PAR|GLS|MLS/.test(u)) return '3D';
  if (/LNAV|LOC|VOR|NDB|TACAN|SRA|LP\b|CIRCLING|DME/.test(u)) return '2D';
  return '';
}
export interface ApprocheDatee { date: string; type: '2D' | '3D'; source: 'saisie' | 'vol'; id: string; volId?: string }
// Approches comptant pour l'EQA : saisies à la main (date + 2D/3D) et approches des vols militaires
export function approchesDatees(actionId: string): ApprocheDatee[] {
  const out: ApprocheDatee[] = [];
  for (const r of list<Realisation>('realisations'))
    if (r.action === actionId && r.date && (r.note === '2D' || r.note === '3D')) out.push({ date: r.date, type: r.note, source: 'saisie', id: r.id });
  for (const v of list<Vol>('vols')) {
    if (!v.date || v.regime !== 'militaire') continue;
    for (const a of v.approches || []) {
      const c = classeApproche(a.type);
      if (c) for (let i = 0; i < (a.nb || 0); i++) out.push({ date: v.date, type: c, source: 'vol', id: v.id + i + a.type, volId: v.id });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function echeanceAction(a: ActionPeriodique, p: Reglages['profilMarine']): { derniere?: string; echeance?: string; detail?: string } {
  if (a.compteur) {
    // Mois calendaire : l'EQA est acquis le mois M dès que, dans ce mois, on compte au moins nb approches
    // dont min2D en 2D. Il est alors valable jusqu'à la fin du mois M + validité (ex. fait en décembre,
    // valable jusqu'au 31 janvier ; sans les 3 approches en décembre, plus en règle au 1er janvier).
    const apps = approchesDatees(a.id);
    let fait: string | undefined;
    const parMois = new Map<string, ApprocheDatee[]>();
    for (const x of apps) { const m = x.date.slice(0, 7); parMois.set(m, [...(parMois.get(m) || []), x]); }
    for (const [, l] of parMois) {
      let n = 0, n2 = 0;
      for (const x of l) { n++; if (x.type === '2D') n2++; if (n >= a.compteur.nb && n2 >= a.compteur.min2D) { if (!fait || x.date > fait) fait = x.date; break; } }
    }
    const j = today();
    const ceMois = parMois.get(j.slice(0, 7)) || [];
    const n2 = ceMois.filter((y) => y.type === '2D').length;
    const okMois = ceMois.length >= a.compteur.nb && n2 >= a.compteur.min2D;
    return {
      derniere: fait, echeance: fait ? endOfMonth(addMonths(fait, a.mois(p, fait))) : undefined,
      detail: `Ce mois-ci : ${ceMois.length} approche${ceMois.length > 1 ? 's' : ''} dont ${n2} en 2D (${a.compteur.nb} dont ${a.compteur.min2D} en 2D requises)` + (okMois ? ', acquis pour le mois prochain' : `, à faire avant le ${dateFr(endOfMonth(j))}`),
    };
  }
  const dates = realisationsDe(a.id);
  let exp: string | undefined;
  for (const d of dates) {
    const m = a.mois(p, d);
    if (a.regle45j && exp && d >= addDays(exp, -45) && d <= exp) exp = endOfMonth(addMonths(exp, m));
    else exp = endOfMonth(addMonths(d, m));
  }
  if (a.finAnnee && exp) exp = exp.slice(0, 4) + '-12-31';
  return { derniere: dates[dates.length - 1], echeance: exp };
}

function niveauEcheance(ech: string | undefined, j: string, preavis: number): Niveau {
  if (!ech) return 'rouge';
  if (j > ech) return 'rouge';
  if (daysBetween(j, ech) <= preavis) return 'orange';
  return 'vert';
}

function attNuitMois(j: string): string {
  const l = list<Vol>('vols').filter((v) => v.regime === 'militaire' && v.date && v.date.slice(0, 7) === j.slice(0, 7));
  const n = l.reduce((a, v) => a + v.attJour + v.attNuit + (v.tag || 0) + (v.tagNuit || 0), 0), nn = l.reduce((a, v) => a + v.attNuit + (v.tagNuit || 0), 0);
  return `Ce mois-ci : ${n} atterrissage${n > 1 ? 's' : ''} dont ${nn} de nuit${n >= 3 && !nn ? ' (sans nuit : vol de jour uniquement le mois prochain)' : ''} · `;
}

export function alertesMarine(j = today()): Alerte[] {
  const reg = reglages();
  const p = reg.profilMarine;
  if (!p.actif) return [];
  const out: Alerte[] = [];
  for (const a of actionsSuivies()) {
    const depuis = a.activeDepuis(p);
    if (depuis === null) continue;
    if (depuis && depuis > j) continue;
    const { derniere, echeance, detail: compte } = echeanceAction(a, p);
    // Vert jusqu'à la fin du mois précédant l'échéance, orange pendant le mois d'échéance, rouge ensuite.
    // Ex. EQA mensuel fait en novembre : vert en novembre, orange en décembre, rouge au 1er janvier.
    const valide = !!echeance && j <= echeance;
    let niveau: Niveau = !valide ? 'rouge' : j < echeance!.slice(0, 8) + '01' ? 'vert' : 'orange';
    out.push({
      id: a.id, groupe: a.famille, unite: a.unite, niveau,
      titre: a.libelle,
      detail: (a.id === 'eqa-att' ? attNuitMois(j) : '') + (a.id === 'epa-ifretr' && diagEtranger(derniere) ? diagEtranger(derniere) + ' · ' : '') + (derniere ? `${a.compteur ? 'Acquis' : 'Fait'} le ${dateFr(derniere)}, valable jusqu'au ${dateFr(echeance!)}` : a.compteur ? 'Pas encore acquis' : 'Jamais enregistré') + ` · périodicité ${a.mois(p, j)} mois` + (a.nature === 'SOL' ? ' · sol' : '') + (compte ? ` · ${compte}` : ''),
      echeance, periodeMois: a.mois(p, j),
    });
  }
  return out;
}

// ---------- Qualifications à échéance ----------
export function alertesQualifs(j = today()): Alerte[] {
  const out: Alerte[] = [];
  for (const q of list<Qualif>('qualifs')) {
    if (q.mode === 'aucune' && !q.echeance) {
      out.push({ id: q.id, groupe: 'Qualifications', niveau: 'gris', titre: q.nom, detail: 'Sans échéance' + (q.delivrance ? ` · délivrée le ${dateFr(q.delivrance)}` : '') + (q.notes ? ` · ${q.notes}` : '') });
      continue;
    }
    if (q.mode === 'expiree') {
      out.push({ id: q.id, groupe: 'Qualifications', niveau: 'gris', titre: q.nom, detail: `Expirée depuis le ${dateFr(q.echeance)}` + (q.echeance ? ` (${Math.floor(daysBetween(q.echeance, j) / 30.4)} mois)` : '') + (q.notes ? ` · ${q.notes}` : ''), echeance: q.echeance });
      continue;
    }
    const pre = Math.max(0, ...(q.preavis || []));
    const reste = q.echeance ? daysBetween(j, q.echeance) : 0;
    out.push({
      id: q.id, groupe: 'Qualifications', niveau: niveauEcheance(q.echeance, j, pre), titre: q.nom,
      detail: (q.echeance ? (reste < 0 ? `Expirée depuis le ${dateFr(q.echeance)}` : `Valable jusqu'au ${dateFr(q.echeance)} (${reste} j)`) : 'Date à renseigner') + (q.delivrance ? ` · examen/délivrance le ${dateFr(q.delivrance)}` : '') + (q.notes ? ` · ${q.notes}` : ''),
      echeance: q.echeance,
    });
  }
  return out;
}

// ---------- Expérience calculée depuis le carnet ----------
// Limites d'heures de vol militaires : 100 h par mois, 250 h par trimestre, 700 h par an (mois, trimestre et année civils)
export const LIMITES_HEURES = [
  { id: 'mois', titre: 'Mois', limite: 100 },
  { id: 'trimestre', titre: 'Trimestre', limite: 250 },
  { id: 'annee', titre: 'Année', limite: 700 },
] as const;
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export function heuresPeriodes(j = today()) {
  const y = j.slice(0, 4), m = +j.slice(5, 7), q = Math.floor((m - 1) / 3);
  const deb = { mois: j.slice(0, 7), trimestre: `${y}-${String(q * 3 + 1).padStart(2, '0')}`, annee: y };
  const fin = { mois: j.slice(0, 7), trimestre: `${y}-${String(q * 3 + 3).padStart(2, '0')}`, annee: y };
  const libelle = { mois: `${MOIS_FR[m - 1]} ${y}`, trimestre: `${q + 1}${q ? 'e' : 'er'} trimestre ${y}`, annee: `année ${y}` };
  const vols = list<Vol>('vols').filter((v) => v.date && v.regime === 'militaire');
  return LIMITES_HEURES.map((l) => {
    const d = deb[l.id], f = fin[l.id];
    const min = vols.filter((v) => v.date.slice(0, d.length) >= d && v.date.slice(0, f.length) <= f).reduce((a, v) => a + v.total, 0);
    return { ...l, vol: min, periode: libelle[l.id] };
  });
}

// Norme A (Marine) : au moins 70 h de vol dont 4 h de nuit sur 4 mois glissants, vols militaires.
export function normeA(j = today()) {
  const debut = addMonths(j, -4);
  const vols = list<Vol>('vols').filter((v) => v.date && v.regime === 'militaire' && v.date > debut && v.date <= j);
  const total = vols.reduce((a, v) => a + v.total, 0);
  const nuit = vols.reduce((a, v) => a + v.nuit, 0);
  // Heures qui sortiront de la fenêtre dans les 30 prochains jours
  const sortie = addDays(debut, 30);
  const partent = vols.filter((v) => v.date <= sortie);
  const tous = list<Vol>('vols').filter((v) => v.date && v.regime === 'militaire');
  const controles = list<Vol>('vols').filter((v) => v.date && v.controleNorme).map((v) => v.date).sort();
  const val = (k: 'total' | 'nuit') => (d: string) => { const du = addMonths(d, -4); return tous.reduce((a, v) => (v.date > du && v.date <= d ? a + v[k] : a), 0); };
  return {
    debut, total, nuit, objTotal: 70, objNuit: 4, sortTotal: partent.reduce((a, v) => a + v.total, 0), sortNuit: partent.reduce((a, v) => a + v.nuit, 0),
    etatTotal: etatNorme(j, val('total'), 70 * 60, controles), etatNuit: etatNorme(j, val('nuit'), 4 * 60, controles),
  };
}

// Règle du pilote (2026-12-16) : la norme compte à la fin de chaque mois civil (4 mois glissants, J+N et nuit séparément).
// Pas atteinte à une fin de mois : vol interdit, vol de contrôle NC nécessaire. Après le contrôle, la norme doit être
// retrouvée (n'importe quel jour, 4 mois glissants) avant la fin du 2e mois qui suit, sinon elle est de nouveau perdue.
export const DEBUT_NORME = '2026-11-30';
export interface EtatNorme { etat: 'ok' | 'perdue' | 'controle'; depuis?: string; fin?: string; controle?: string }
export function etatNorme(j: string, val: (d: string) => number, obj: number, controles: string[]): EtatNorme {
  const finsMois: string[] = [];
  for (let e = DEBUT_NORME; e < j; e = endOfMonth(addMonths(e.slice(0, 8) + '01', 1))) finsMois.push(e);
  let st: EtatNorme = { etat: 'ok' };
  let curseur = '';
  for (let garde = 0; garde < 1000; garde++) {
    if (st.etat === 'ok') {
      const e = finsMois.find((x) => x > curseur);
      if (!e) break;
      curseur = e;
      if (val(e) < obj) st = { etat: 'perdue', depuis: e };
    } else if (st.etat === 'perdue') {
      const c = controles.find((x) => x > st.depuis! && x <= j);
      if (!c) break;
      st = { etat: 'controle', controle: c, fin: endOfMonth(addMonths(c, 2)) };
    } else {
      const lim = st.fin! < j ? st.fin! : j;
      let retrouvee = '';
      for (let d = st.controle!; d <= lim; d = addDays(d, 1)) if (val(d) >= obj) { retrouvee = d; break; }
      if (retrouvee) { st = { etat: 'ok' }; curseur = retrouvee; continue; }
      if (st.fin! < j) { st = { etat: 'perdue', depuis: st.fin }; curseur = st.depuis!; continue; }
      break;
    }
  }
  return st;
}

// Un TAG (toucher) compte comme un atterrissage et un décollage, de jour ou de nuit selon la saisie.
const tagN = (v: Vol) => v.tagNuit || 0;
const attTot = (v: Vol) => v.attJour + v.attNuit + (v.tag || 0) + tagN(v);
const decTot = (v: Vol) => v.decJour + v.decNuit + (v.tag || 0) + tagN(v);
function volsEntre(vols: Vol[], du: string, au: string) {
  return vols.filter((v) => v.date && v.date > du && v.date <= au);
}

export function alertesExperience(j = today()): Alerte[] {
  const vols = volsTries();
  const out: Alerte[] = [];
  const quals = list<Qualif>('qualifs');

  // FCL.060 : 3 décollages, approches et atterrissages en 90 jours (avion, tous régimes)
  const v90 = volsEntre(vols, addDays(j, -90), j).filter((v) => v.categorie === 'avion');
  const dec = v90.reduce((a, v) => a + decTot(v), 0);
  const att = v90.reduce((a, v) => a + attTot(v), 0);
  const attN = v90.reduce((a, v) => a + v.attNuit + tagN(v), 0);
  const decN = v90.reduce((a, v) => a + v.decNuit + tagN(v), 0);
  out.push({
    id: 'fcl060', groupe: 'Expérience récente', niveau: dec >= 3 && att >= 3 ? 'vert' : 'rouge',
    titre: 'Emport de passagers (FCL.060), avion, 90 jours',
    detail: `${dec} décollages, ${att} atterrissages dont ${attN} de nuit. ` + (dec >= 3 && att >= 3 ? '' : "Passagers interdits jusqu'à 3 décollages et atterrissages. ") + (attN >= 1 && decN >= 1 ? 'De nuit : OK.' : 'De nuit sans IR : 1 décollage et 1 atterrissage de nuit requis.'),
    progres: [{ label: 'Décollages', fait: dec, requis: 3 }, { label: 'Atterrissages', fait: att, requis: 3 }, { label: 'Dont de nuit', fait: Math.min(decN, attN), requis: 1 }],
  });
  if (reglages().profilMarine.actif) {
    const n = normeA(j);
    const okT = n.total >= n.objTotal * 60, okN = n.nuit >= n.objNuit * 60;
    const perdue = n.etatTotal.etat === 'perdue' || n.etatNuit.etat === 'perdue';
    const ctrl = [n.etatTotal, n.etatNuit].find((e) => e.etat === 'controle');
    out.push({
      id: 'normeA', groupe: 'Norme A', niveau: perdue ? 'rouge' : ctrl ? 'orange' : okT && okN ? 'vert' : 'rouge',
      titre: perdue ? 'Norme A perdue : vol interdit, contrôle nécessaire' : 'Norme A : 70 h dont 4 h de nuit sur 4 mois glissants',
      detail: (ctrl ? `Contrôle fait le ${dateFr(ctrl.controle!)} : norme à retrouver avant le ${dateFr(ctrl.fin!)}. ` : '') + `Depuis le ${dateFr(addDays(n.debut, 1))} : ${hm(n.total, '0:00')} dont ${hm(n.nuit, '0:00')} de nuit (vols militaires).` + (n.sortTotal ? ` ${hm(n.sortTotal, '0:00')} dont ${hm(n.sortNuit, '0:00')} de nuit sortiront de la fenêtre d'ici 30 jours.` : ''),
      progres: [{ label: 'Heures', fait: n.total, requis: n.objTotal * 60, fmt: 'hm' }, { label: 'Dont nuit', fait: n.nuit, requis: n.objNuit * 60, fmt: 'hm' }],
    });
  }
  if (reglages().profilMarine.actif) for (const p of heuresPeriodes(j)) {
    const reste = p.limite * 60 - p.vol;
    out.push({
      id: 'lim-' + p.id, groupe: 'Limites d\'heures de vol', niveau: reste < 0 ? 'rouge' : reste < p.limite * 6 ? 'orange' : 'vert',
      titre: `Limite de ${p.limite} h par ${p.id === 'annee' ? 'an' : p.id}`,
      detail: `${hm(p.vol, '0:00')} militaires volées (${p.periode}), ` + (reste >= 0 ? `${hm(reste, '0:00')} restantes.` : `limite dépassée de ${hm(-reste, '0:00')}.`),
    });
  }
  // Par type ou classe sur 90 jours (dernier vol)
  const dernierParType = new Map<string, string>();
  for (const v of vols) if (v.date && v.categorie === 'avion') dernierParType.set(v.typeCode, v.date);

  // Prorogation SEP par expérience (FCL.740.A)
  const sep = quals.find((q) => q.code === 'SEP' && q.echeance);
  if (sep) {
    const debut = addMonths(sep.echeance, -12);
    const ouvert = j >= debut;
    const vs = volsEntre(vols, addDays(debut, -1), j > sep.echeance ? sep.echeance : j).filter((v) => {
      const t = typeDe(v);
      // ULM classe 3 (multiaxes) compris : heures, CDB, décollages et atterrissages (DSAC, AMC EASA ED 2020/005/R)
      return (v.categorie === 'avion' && t?.moteurs !== 'ME' && t?.equipage !== 'MP' && !t?.turbine) || v.categorie === 'tmg' || v.categorie === 'ulm';
    });
    const tot = vs.reduce((a, v) => a + v.total, 0);
    const pic = vs.reduce((a, v) => a + picEasa(v), 0);
    const d = vs.reduce((a, v) => a + decTot(v), 0);
    const at = vs.reduce((a, v) => a + attTot(v), 0);
    // L'heure de remise à niveau avec FI/CRI ne peut pas se faire sur ULM
    const fi = vs.some((v) => v.fn.dual >= 60 && v.categorie !== 'ulm');
    const ok = tot >= 720 && pic >= 360 && d >= 12 && at >= 12 && fi;
    out.push({
      id: 'sep-xp', groupe: 'Prorogation', niveau: !ouvert ? 'gris' : ok ? 'vert' : 'orange',
      titre: 'SEP terrestre : prorogation par expérience',
      detail: ouvert ? `Fenêtre du ${dateFr(debut)} au ${dateFr(sep.echeance)}. Puis signature d'un examinateur (FI) sur la licence.` : `Fenêtre ouverte à partir du ${dateFr(debut)} (12 mois avant l'échéance du ${dateFr(sep.echeance)}).`,
      echeance: sep.echeance,
      progres: ouvert ? [
        { label: 'Heures', fait: tot, requis: 720, fmt: 'hm' }, { label: 'Dont PIC', fait: pic, requis: 360, fmt: 'hm' },
        { label: 'Décollages', fait: d, requis: 12 }, { label: 'Atterrissages', fait: at, requis: 12 },
        { label: 'Vol ≥ 1 h avec instructeur', fait: fi ? 1 : 0, requis: 1 },
      ] : undefined,
    });
  }

  // Variantes (FCL.710) : non volée depuis 2 ans → formation aux différences
  const vars: [keyof import('./model').TypeAvion, string][] = [['tw', 'Train classique (TW)'], ['rg', 'Train rentrant (RG)'], ['vp', 'Hélice à pas variable (VP)'], ['slpc', 'Commande unique de puissance (SLPC)']];
  for (const [k, nom] of vars) {
    let der = '';
    for (const v of vols) {
      const t = typeDe(v);
      if (v.date && t && (t as any)[k] && v.categorie === 'avion' && t.moteurs === 'SE') der = v.date > der ? v.date : der;
    }
    if (!der) continue;
    const lim = addMonths(der, 24);
    out.push({ id: 'var-' + k, groupe: 'Variantes (FCL.710)', niveau: j > lim ? 'gris' : daysBetween(j, lim) < 90 ? 'orange' : 'vert', titre: nom, detail: `Dernier vol le ${dateFr(der)}. ` + (j > lim ? 'Plus de 2 ans : formation aux différences ou contrôle avant de revoler.' : `Valable sans formation jusqu'au ${dateFr(lim)}.`), echeance: lim });
  }

  // Remorquage planeur (FCL.805) : 5 remorqués en 24 mois
  for (const [code, cat, nom] of [['REMA', 'avion', 'Remorquage planeur par avion (FCL.805)'], ['REMU', 'ulm', 'Remorquage planeur par ULM']] as const) {
    if (!quals.some((q) => q.code === code)) continue;
    const n = volsEntre(vols, addMonths(j, -24), j).filter((v) => v.categorie === cat).reduce((a, v) => a + (v.remorques || 0), 0);
    const jamais = !vols.some((v) => v.categorie === cat && v.remorques > 0);
    out.push({ id: 'rem-' + code, groupe: 'Expérience récente', niveau: n >= 5 ? 'vert' : jamais ? 'gris' : 'orange', titre: nom, detail: `${n} remorqués sur 24 mois. ` + (n >= 5 ? '' : 'Sinon remorqués sous supervision d\'un instructeur.'), progres: [{ label: 'Remorqués', fait: n, requis: 5 }] });
  }

  // SFCL.160 : planeur, 24 mois
  const pl = vols.filter((v) => v.categorie === 'planeur' || v.categorie === 'tmg');
  if (pl.length) {
    const p24 = volsEntre(pl.filter((v) => v.categorie === 'planeur'), addMonths(j, -24), j);
    const pic = p24.reduce((a, v) => a + picEasa(v), 0);
    const lanc = p24.reduce((a, v) => a + (v.nbLancements || 0), 0);
    const ent = p24.filter((v) => v.fn.dual > 0).length;
    const ok = pic >= 300 && lanc >= 15 && ent >= 2;
    out.push({ id: 'sfcl160', groupe: 'Expérience récente', niveau: ok ? 'vert' : 'orange', titre: 'Planeur (SFCL.160), 24 mois', detail: ok ? 'Expérience récente suffisante.' : 'Sinon contrôle de compétence avec un FI(S).', progres: [{ label: 'PIC', fait: pic, requis: 300, fmt: 'hm' }, { label: 'Lancements', fait: lanc, requis: 15 }, { label: 'Vols avec instructeur', fait: ent, requis: 2 }] });
  }
  return out;
}

export function toutesAlertes(j = today()): Alerte[] {
  return [...alertesQualifs(j), ...alertesExperience(j), ...alertesMarine(j)];
}
export function compteAlertes(j = today()) {
  const a = toutesAlertes(j);
  return { rouge: a.filter((x) => x.niveau === 'rouge').length, orange: a.filter((x) => x.niveau === 'orange').length };
}
export { hm };

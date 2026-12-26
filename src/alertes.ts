// Alertes : échéances de qualifications, expérience récente, prorogation SEP, variantes, actions périodiques du pack.
import { Vol, Seance, Qualif, Realisation, Reglages, addMonths, addDays, endOfMonth, today, daysBetween, hm, picEasa, dateFr, itineraire } from './model';
import { list, reglages, volsTries } from './store';
import { typeDe } from './stats';
import { pack, ActionDef, SPE, libSpe } from './pack';
import { moteur } from './regles';

export type Niveau = 'rouge' | 'orange' | 'vert' | 'gris';
export interface Alerte {
  id: string;
  unite?: string;
  groupe: string;
  niveau: Niveau;
  titre: string;
  detail: string;
  echeance?: string;
  periodeMois?: number; // action périodique : périodicité
  progres?: { label: string; fait: number; requis: number; fmt?: 'hm' }[];
}

// ---------- Actions périodiques (définies par le pack de règles importé) ----------
export interface ActionPeriodique {
  id: string;
  famille: string;
  nature: 'SOL' | 'VOL';
  libelle: string;
  mois: (p: Reglages['profilPack'], date: string) => number;
  activeDepuis: (p: Reglages['profilPack']) => string | null; // '' = toujours actif ; null = inactif
  finAnnee?: boolean; // principe de fin d'année : échéance au 31 décembre de l'année obtenue
  note?: string;
  unite: string;
  perso?: boolean;
  mois0?: number; // périodicité choisie (action ajoutée)
  compteur?: object; // action faite par accumulation d'approches
  auto?: ActionDef['auto'];
}
const toujours = () => '';
function depuisDef(d: ActionDef): ActionPeriodique {
  return {
    ...d,
    mois: (p, date) => { const c = d.moisSi && (p[d.moisSi.competence] as string); return c && date >= c ? d.moisSi!.mois : d.mois; },
    activeDepuis: (p) => (d.active === 'toujours' ? '' : pack()?.libelles.competencesOui?.includes(d.active) ? (p[d.active] ? '' : null) : (p[d.active] as string) || null),
  };
}
// Profil du pack suivi : pack importé et case cochée dans les réglages
export const packActif = () => !!pack() && reglages().profilPack.actif;
export const unites = () => pack()?.unites || [];

// Toutes les actions connues (pack + actions ajoutées par le pilote dans d'autres groupes)
export function toutesActions(): ActionPeriodique[] {
  const perso = (reglages().actionsPerso || []).map((a): ActionPeriodique => ({
    id: a.id, famille: a.famille, nature: a.nature, libelle: a.libelle, unite: a.unite, perso: true,
    mois: () => a.mois, activeDepuis: toujours, mois0: a.mois,
  }));
  return [...(pack()?.actions || []).map(depuisDef), ...perso];
}
// Actions suivies : groupes cochés, compétences activées
export function actionsSuivies(): ActionPeriodique[] {
  if (!packActif()) return [];
  const p = reglages().profilPack;
  const u = p.unites?.length ? p.unites : unites().slice(0, 1);
  return toutesActions().filter((a) => u.includes(a.unite) && a.activeDepuis(p) !== null);
}
const defAction = (id: string) => pack()?.actions.find((a) => a.id === id);

export function realisationsDe(actionId: string): string[] {
  const dates = new Set<string>();
  for (const r of list<Realisation>('realisations')) if (r.action === actionId && r.date) dates.add(r.date);
  for (const v of list<Vol>('vols')) if (v.regime === SPE && v.actions?.includes(actionId) && v.date) dates.add(v.date);
  for (const s of list<Seance>('seances')) if (s.regime === SPE && s.actions?.includes(actionId) && s.date) dates.add(s.date);
  for (const d of autoDates(actionId)) dates.add(d);
  return [...dates].sort();
}

// Actions déduites automatiquement des vols (calcul du pack)
export function autoDates(actionId: string): string[] {
  const a = defAction(actionId);
  return a?.auto ? moteur().datesAuto(a) : [];
}

// Approche 2D (sans guidage vertical) ou 3D (avec guidage vertical) d'après son libellé
export function classeApproche(t: string): '2D' | '3D' | '' {
  const u = (t || '').toUpperCase();
  const ajout = Object.entries(pack()?.approches || {}).find(([k]) => new RegExp(`\\b${k}\\b`).test(u));
  if (/\b3D\b/.test(u)) return '3D';
  if (/\b2D\b/.test(u)) return '2D';
  if (ajout) return ajout[1];
  if (/VNAV|LPV|ILS|GLS|MLS/.test(u)) return '3D';
  if (/LNAV|LOC|VOR|NDB|SRA|LP\b|CIRCLING|DME/.test(u)) return '2D';
  return '';
}
export interface ApprocheDatee { date: string; type: '2D' | '3D'; source: 'saisie' | 'vol'; id: string; volId?: string }
// Approches comptant pour l'action : saisies à la main (date + 2D/3D) et approches des vols du régime du pack
export function approchesDatees(actionId: string): ApprocheDatee[] {
  const out: ApprocheDatee[] = [];
  for (const r of list<Realisation>('realisations'))
    if (r.action === actionId && r.date && (r.note === '2D' || r.note === '3D')) out.push({ date: r.date, type: r.note, source: 'saisie', id: r.id });
  for (const v of list<Vol>('vols')) {
    if (!v.date || v.regime !== SPE) continue;
    for (const a of v.approches || []) {
      const c = classeApproche(a.type);
      if (c) for (let i = 0; i < (a.nb || 0); i++) out.push({ date: v.date, type: c, source: 'vol', id: v.id + i + a.type, volId: v.id });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function echeanceAction(a: ActionPeriodique, p: Reglages['profilPack']): { derniere?: string; echeance?: string; detail?: string } {
  return moteur().echeance(a, (d) => a.mois(p, d));
}

function niveauEcheance(ech: string | undefined, j: string, preavis: number): Niveau {
  if (!ech) return 'rouge';
  if (j > ech) return 'rouge';
  if (daysBetween(j, ech) <= preavis) return 'orange';
  return 'vert';
}

export function alertesPeriodiques(j = today()): Alerte[] {
  if (!packActif()) return [];
  const p = reglages().profilPack;
  const out: Alerte[] = [];
  for (const a of actionsSuivies()) {
    const depuis = a.activeDepuis(p);
    if (depuis === null) continue;
    if (depuis && depuis > j) continue;
    const { derniere, echeance, detail: compte } = echeanceAction(a, p);
    // Vert jusqu'à la fin du mois précédant l'échéance, orange pendant le mois d'échéance, rouge ensuite.
    const valide = !!echeance && j <= echeance;
    let niveau: Niveau = !valide ? 'rouge' : j < echeance!.slice(0, 8) + '01' ? 'vert' : 'orange';
    out.push({
      id: a.id, groupe: a.famille, unite: a.unite, niveau,
      titre: a.libelle,
      detail: moteur().precision(a, derniere, j) + (derniere ? `${a.compteur ? 'Acquis' : 'Fait'} le ${dateFr(derniere)}, valable jusqu'au ${dateFr(echeance!)}` : a.compteur ? 'Pas encore acquis' : 'Jamais enregistré') + ` · périodicité ${a.mois(p, j)} mois` + (a.nature === 'SOL' ? ' · sol' : '') + (compte ? ` · ${compte}` : ''),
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
// Limites d'heures de vol du régime du pack : par mois, trimestre et année civils
export const limitesHeures = () => pack()?.limites || [];
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export function heuresPeriodes(j = today()) {
  const y = j.slice(0, 4), m = +j.slice(5, 7), q = Math.floor((m - 1) / 3);
  const deb = { mois: j.slice(0, 7), trimestre: `${y}-${String(q * 3 + 1).padStart(2, '0')}`, annee: y };
  const fin = { mois: j.slice(0, 7), trimestre: `${y}-${String(q * 3 + 3).padStart(2, '0')}`, annee: y };
  const libelle = { mois: `${MOIS_FR[m - 1]} ${y}`, trimestre: `${q + 1}${q ? 'e' : 'er'} trimestre ${y}`, annee: `année ${y}` };
  const vols = list<Vol>('vols').filter((v) => v.date && v.regime === SPE);
  return limitesHeures().map((l) => {
    const d = deb[l.id], f = fin[l.id];
    const min = vols.filter((v) => v.date.slice(0, d.length) >= d && v.date.slice(0, f.length) <= f).reduce((a, v) => a + v.total, 0);
    return { ...l, vol: min, periode: libelle[l.id] };
  });
}

// Objectif d'heures de vol sur une période glissante (pack)
export function objectifHeures(j = today()) {
  const n = pack()?.objectif;
  if (!n) return null;
  const debut = addMonths(j, -n.mois);
  const vols = list<Vol>('vols').filter((v) => v.date && v.regime === SPE && v.date > debut && v.date <= j);
  const total = vols.reduce((a, v) => a + v.total, 0);
  const nuit = vols.reduce((a, v) => a + v.nuit, 0);
  // Heures qui sortiront de la fenêtre dans les 30 prochains jours
  const sortie = addDays(debut, 30);
  const partent = vols.filter((v) => v.date <= sortie);
  const tous = list<Vol>('vols').filter((v) => v.date && v.regime === SPE);
  const controles = list<Vol>('vols').filter((v) => v.date && (v as any)[n.champ]).map((v) => v.date).sort();
  const val = (k: 'total' | 'nuit') => (d: string) => { const du = addMonths(d, -n.mois); return tous.reduce((a, v) => (v.date > du && v.date <= d ? a + v[k] : a), 0); };
  return {
    debut, total, nuit, objTotal: n.totalH, objNuit: n.nuitH, sortTotal: partent.reduce((a, v) => a + v.total, 0), sortNuit: partent.reduce((a, v) => a + v.nuit, 0),
    etatTotal: moteur().etatObjectif(j, val('total'), n.totalH * 60, controles), etatNuit: moteur().etatObjectif(j, val('nuit'), n.nuitH * 60, controles),
  };
}

export interface EtatObjectif { etat: 'ok' | 'perdue' | 'controle'; depuis?: string; fin?: string; controle?: string }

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
  const n = packActif() ? objectifHeures(j) : null;
  if (n) {
    const nom = pack()!.libelles.objectif!;
    const okT = n.total >= n.objTotal * 60, okN = n.nuit >= n.objNuit * 60;
    const perdue = n.etatTotal.etat === 'perdue' || n.etatNuit.etat === 'perdue';
    const ctrl = [n.etatTotal, n.etatNuit].find((e) => e.etat === 'controle');
    out.push({
      id: 'objectif', groupe: nom, niveau: perdue ? 'rouge' : ctrl ? 'orange' : okT && okN ? 'vert' : 'rouge',
      titre: perdue ? `${nom} perdue : ${pack()!.objectif!.perdue.toLowerCase()}` : pack()!.objectif!.titre,
      detail: (ctrl ? `Contrôle fait le ${dateFr(ctrl.controle!)} : ${pack()!.objectif!.aRetrouver} ${dateFr(ctrl.fin!)}. ` : '') + `Depuis le ${dateFr(addDays(n.debut, 1))} : ${hm(n.total, '0:00')} dont ${hm(n.nuit, '0:00')} de nuit (vols ${libSpe().pluriel}).` + (n.sortTotal ? ` ${hm(n.sortTotal, '0:00')} dont ${hm(n.sortNuit, '0:00')} de nuit sortiront de la fenêtre d'ici 30 jours.` : ''),
      progres: [{ label: 'Heures', fait: n.total, requis: n.objTotal * 60, fmt: 'hm' }, { label: 'Dont nuit', fait: n.nuit, requis: n.objNuit * 60, fmt: 'hm' }],
    });
  }
  if (packActif()) for (const p of heuresPeriodes(j)) {
    const reste = p.limite * 60 - p.vol;
    out.push({
      id: 'lim-' + p.id, groupe: 'Limites d\'heures de vol', niveau: reste < 0 ? 'rouge' : reste < 15 * 60 ? 'orange' : 'vert',
      titre: `Limite de ${p.limite} h par ${p.id === 'annee' ? 'an' : p.id}`,
      detail: `${hm(p.vol, '0:00')} volées (${p.periode}), ` + (reste >= 0 ? `${hm(reste, '0:00')} restantes.` : `limite dépassée de ${hm(-reste, '0:00')}.`),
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
  return [...alertesQualifs(j), ...alertesExperience(j), ...alertesPeriodiques(j)];
}
export function compteAlertes(j = today()) {
  const a = toutesAlertes(j);
  return { rouge: a.filter((x) => x.niveau === 'rouge').length, orange: a.filter((x) => x.niveau === 'orange').length };
}
export { hm };

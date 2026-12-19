import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { openStore, get, put, putMany, list, recalcQualifs, remove } from './store';
import { addMonths, type TypeAvion, type Qualif, type Vol, type Reglages, type Aeronef } from './model';
import { loadAerodromes } from './aero';
import { initSync } from './sync';
import { App } from './ui/App';
import './styles.css';
import { appliquerTheme } from './theme';

appliquerTheme();
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', appliquerTheme);

registerSW({ immediate: true });
const PAS_AFFECTATION = ['Vol à voile', 'Aviation générale'];

(async () => {
  try {
    await openStore();
  } catch (e) {
    document.body.textContent = "Impossible d'ouvrir le stockage local : " + e;
    return;
  }
  await migrations();
  render(<App />, document.getElementById('app')!);
  loadAerodromes().then(() => window.dispatchEvent(new Event('aerodromes')));
  initSync().catch((e) => console.error(e));
})();

// Mises à jour ponctuelles des données déjà présentes sur l'appareil
async function migrations() {
  // QT civiles obtenues sur Falcon 50 et Jetstream 41 : heures comptées aussi en civil
  for (const code of ['F50M', 'JS41']) {
    const t = get<TypeAvion>('types', code);
    if (t && t.civilAussi === undefined) await put('types', { ...t, civilAussi: true } as TypeAvion);
  }
  // Un décollage par vol (ou un par tour de piste) quand aucun n'est noté (demande du pilote, 2026-12-03) — une seule fois par appareil ;
  // de nuit si le vol est tout de nuit, ou s'il mêle jour et nuit et décolle le matin
  if (!localStorage.getItem('migr-dec1')) {
    const maj: Vol[] = [];
    for (const v of list<Vol>('vols')) {
      if (v.decJour + v.decNuit > 0 || !v.total) continue;
      // tours de piste : autant de décollages que d'atterrissages (TAG compris), jour/nuit comme les atterrissages
      const aJ = v.attJour + (v.tag || 0), aN = v.attNuit + (v.tagNuit || 0);
      if (aJ + aN > 0) { maj.push({ ...v, decJour: aJ, decNuit: aN }); continue; }
      const nuit = v.nuit > 0 && (v.nuit >= v.total || (!!v.depTime && v.depTime < '12:00'));
      maj.push({ ...v, decJour: nuit ? 0 : 1, decNuit: nuit ? 1 : 0 });
    }
    if (maj.length) await putMany('vols', maj);
    localStorage.setItem('migr-dec1', '1');
  }
  // Avions exploités en équipage (E121, JS41, Falcon) : pas de décollage si aucun atterrissage noté,
  // c'est l'autre pilote qui était aux commandes (FCL.060 : seul aux commandes) — 2026-12-03
  // Annulation (2026-12-08) de la fonction « CDA OPS » posée par la version précédente : profil PIL CONF, sans standardisation de nuit
  if (!localStorage.getItem('migr-cdaops-annul')) {
    const r = get<Reglages>('reglages', 'reglages') as any;
    if (r?.profilMarine?.fonction) {
      const { fonction, ...pm } = r.profilMarine;
      await put('reglages', { ...r, profilMarine: { ...pm, nuitStd: false } } as Reglages);
    }
    if (r) localStorage.setItem('migr-cdaops-annul', '1');
  }
  // Électrocardiogramme et audiogramme : plus suivis (demande du pilote, 2026-12-11)
  if (!localStorage.getItem('migr-ecg-audio') && list<Qualif>('qualifs').length) {
    for (const id of ['q-ecg', 'q-audio']) if (get<Qualif>('qualifs', id)) await remove('qualifs', id);
    localStorage.setItem('migr-ecg-audio', '1');
  }
  // « Vol à voile » et « Aviation générale » ne sont pas des affectations : retirées des vols (pilote, 2026-12-12)
  if (!localStorage.getItem('migr-volavoile') && list<Vol>('vols').length) {
    const maj = list<Vol>('vols').filter((v) => PAS_AFFECTATION.includes(v.affectation)).map((v) => ({ ...v, affectation: '' }));
    if (maj.length) await putMany('vols', maj);
    localStorage.setItem('migr-volavoile', '1');
  }
  // Avions privés (PA32 F-HUPE, C152 TW N67329, DR380 F-BRVD) : vols sans affectation (pilote, 2026-12-12)
  if (!localStorage.getItem('migr-prives') && list<Vol>('vols').length) {
    const prive = (v: Vol) => ['F-HUPE', 'N67329', 'F-BRVD'].includes((v.immat || '').toUpperCase().replace(/\s/g, '')) || ['PA32', 'C152 TW', 'DR380'].includes(v.typeCode);
    const maj = list<Vol>('vols').filter((v) => prive(v) && v.affectation).map((v) => ({ ...v, affectation: '' }));
    // Cessna 206 F-BRII : affectation Speed Air
    for (const v of list<Vol>('vols')) if ((v.immat || '').toUpperCase().replace(/[\s-]/g, '') === 'FBRII' && v.affectation !== 'Speed Air') maj.push({ ...v, affectation: 'Speed Air' });
    if (maj.length) await putMany('vols', maj);
    localStorage.setItem('migr-prives', '1');
  }
  // Vols ULM au départ ou à l'arrivée de Guiscriff (LFES) sans affectation : « ULM Guiscriff » (pilote, 2026-12-14)
  if (!localStorage.getItem('migr-guiscriff') && list<Vol>('vols').length) {
    const maj = list<Vol>('vols').filter((v) => v.categorie === 'ulm' && !v.affectation && (v.dep === 'LFES' || v.arr === 'LFES')).map((v) => ({ ...v, affectation: 'ULM Guiscriff' }));
    if (maj.length) await putMany('vols', maj);
    localStorage.setItem('migr-guiscriff', '1');
  }
  // Vols déjà enregistrés en ULM au départ de Guiscriff (LFES) et sur l'A22 F-JMKX : vols d'instruction (fonction instructeur) (pilote, 2026-12-14)
  if (!localStorage.getItem('migr-instr-ulm') && list<Vol>('vols').length) {
    const maj = list<Vol>('vols')
      .filter((v) => v.total > 0 && v.fn.instr !== v.total && ((v.categorie === 'ulm' && v.dep === 'LFES') || (v.immat || '').toUpperCase().replace(/[\s-]/g, '') === 'FJMKX'))
      .map((v) => ({ ...v, fn: { pic: 0, spic: 0, picus: 0, copi: 0, dual: 0, instr: v.total }, cdb: 'SELF' }));
    if (maj.length) await putMany('vols', maj);
    localStorage.setItem('migr-instr-ulm', '1');
  }
  // Exploitants et affectations confirmés par le pilote (2026-12-15) : G3 F-JHPZ et Nynja F-JLEI = aéro-club ULM de Guiscriff ; DR221 F-BOZK = aéroclub de Lorient
  if (!localStorage.getItem('migr-exploitants-1215') && list<Aeronef>('aeronefs').length) {
    const CLUBS: [string, string, string][] = [['F-JHPZ', 'Aéro-club ULM de Guiscriff', 'ULM Guiscriff'], ['F-JLEI', 'Aéro-club ULM de Guiscriff', 'ULM Guiscriff'], ['F-BOZK', 'Aéroclub de Lorient', 'Aéroclub de Lorient']];
    const av: Aeronef[] = [], vols: Vol[] = [];
    for (const [id, exploitant, affectation] of CLUBS) {
      const a = get<Aeronef>('aeronefs', id);
      if (a && a.exploitant !== exploitant) av.push({ ...a, exploitant });
      for (const v of list<Vol>('vols')) if (v.immat === id && v.affectation !== affectation) vols.push({ ...v, affectation });
    }
    if (av.length) await putMany('aeronefs', av);
    if (vols.length) await putMany('vols', vols);
    localStorage.setItem('migr-exploitants-1215', '1');
  }
  // Exploitant « Marine nationale » retiré des appareils : certains n'en font pas partie (pilote, 2026-12-15). Le régime des vols ne change pas.
  if (!localStorage.getItem('migr-sans-marine') && list<Aeronef>('aeronefs').length) {
    const av = list<Aeronef>('aeronefs').filter((a) => /marine/i.test(a.exploitant || '')).map((a) => ({ ...a, exploitant: '' }));
    if (av.length) await putMany('aeronefs', av);
    localStorage.setItem('migr-sans-marine', '1');
  }
  // Un seul PA32 : F-HUPE. Les vols saisis « FHUPE » (ou autre graphie) passent sur F-HUPE et la graphie est retirée (pilote, 2026-12-16)
  if (!localStorage.getItem('migr-fhupe') && list<Aeronef>('aeronefs').length) {
    const n = (s: string) => (s || '').toUpperCase().replace(/[\s-]/g, '');
    const autres = list<Aeronef>('aeronefs').filter((a) => a.id !== 'F-HUPE' && n(a.id) === 'FHUPE');
    const vs = list<Vol>('vols').filter((v) => v.immat && v.immat !== 'F-HUPE' && n(v.immat) === 'FHUPE');
    const bon = get<Aeronef>('aeronefs', 'F-HUPE');
    const type = bon?.typeCode || autres[0]?.typeCode || vs[0]?.typeCode || '';
    if (!bon && type) await put('aeronefs', { ...(autres[0] || { exploitant: '' }), id: 'F-HUPE', updatedAt: Date.now(), typeCode: type, deleted: undefined } as Aeronef);
    if (vs.length) await putMany('vols', vs.map((v) => ({ ...v, immat: 'F-HUPE', typeCode: type || v.typeCode })));
    for (const a of autres) await remove('aeronefs', a.id);
    localStorage.setItem('migr-fhupe', '1');
  }
  // Planeurs et motoplaneurs : Aéroclub de l'Ariège, sauf F-CIHJ, F-CGOB, F-CGSH, F-CGSL, F-CKBC, F-CGYA, F-CIOL (pilote, 2026-12-16)
  if (!localStorage.getItem('migr-ariege') && list<Vol>('vols').length) {
    const CLUB = 'Aéroclub de l\'Ariège';
    const SAUF = ['F-CIHJ', 'F-CGOB', 'F-CGSH', 'F-CGSL', 'F-CKBC', 'F-CGYA', 'F-CIOL'];
    const club = (immat: string) => !!immat && !SAUF.includes(immat.toUpperCase());
    const vs = list<Vol>('vols').filter((v) => (v.categorie === 'planeur' || v.categorie === 'tmg') && club(v.immat) && !v.affectation).map((v) => ({ ...v, affectation: CLUB }));
    if (vs.length) await putMany('vols', vs);
    const glid = new Set(list<TypeAvion>('types').filter((t) => t.categorie === 'planeur' || t.categorie === 'tmg').map((t) => t.id));
    const av = list<Aeronef>('aeronefs').filter((a) => glid.has(a.typeCode) && club(a.id) && !a.exploitant).map((a) => ({ ...a, exploitant: CLUB }));
    if (av.length) await putMany('aeronefs', av);
    localStorage.setItem('migr-ariege', '1');
  }
  // Janus B de LFRP (03/08/2020) : immatriculation F-CHVU retrouvée (pilote, 2026-12-16)
  if (!localStorage.getItem('migr-chvu') && list<Vol>('vols').length) {
    const vs = list<Vol>('vols').filter((v) => v.typeCode === 'JANUS B' && !v.immat).map((v) => ({ ...v, immat: 'F-CHVU' }));
    if (vs.length) await putMany('vols', vs);
    if (vs.length && !get('aeronefs', 'F-CHVU')) await put('aeronefs', { id: 'F-CHVU', updatedAt: Date.now(), typeCode: 'JANUS B', exploitant: '' } as Aeronef);
    localStorage.setItem('migr-chvu', '1');
  }
  if (!localStorage.getItem('migr-dec2')) {
    const maj: Vol[] = [];
    for (const v of list<Vol>('vols'))
      if (['EMB121', 'JS41', 'F50M'].includes(v.typeCode) && v.attJour + v.attNuit + (v.tag || 0) + (v.tagNuit || 0) === 0 && v.decJour + v.decNuit > 0)
        maj.push({ ...v, decJour: 0, decNuit: 0 });
    if (maj.length) await putMany('vols', maj);
    localStorage.setItem('migr-dec2', '1');
  }
  // Échéances médicales militaires : CEMPN (2 ans) et VSU (6 mois, renouvelée par le CEMPN).
  // Dernière visite = date de la visite classe 1 (son échéance moins 12 mois si la date n'est pas notée).
  const med1 = get<Qualif>('qualifs', 'q-med1');
  const visite = med1 ? med1.delivrance || (med1.echeance ? addMonths(med1.echeance, -12) : '') : '';
  const base = { updatedAt: 0, regime: 'militaire' as const, cadre: 'militaire' as const, mode: 'echeance' as const, delivrance: visite, echeance: '', preavis: [90, 30] };
  if (!get('qualifs', 'q-cempn')) await put('qualifs', { ...base, id: 'q-cempn', nom: 'CEMPN (aptitude médicale militaire)', code: 'CEMPN', validiteMois: 24, finDeMois: true, notes: 'échéance médicale, 2 ans' } as Qualif);
  if (!get('qualifs', 'q-vsu')) await put('qualifs', { ...base, id: 'q-vsu', nom: 'VSU (visite médicale)', code: 'VSU', validiteMois: 6, finDeMois: true, renouveleePar: 'CEMPN', notes: 'échéance médicale, 6 mois, renouvelée par chaque CEMPN' } as Qualif);
  // CEMPN et VSU : méthode fin de mois (précision du pilote, 2026-11-29)
  for (const id of ['q-cempn', 'q-vsu']) {
    const q = get<Qualif>('qualifs', id);
    if (q && q.finDeMois === undefined) await put('qualifs', { ...q, finDeMois: true } as Qualif);
  }
  // CESSAN (5 ans) et refresh piscine (1 an), principe de fin d'année ; dates à saisir par le pilote
  const mil = { updatedAt: 0, regime: 'militaire' as const, cadre: 'militaire' as const, mode: 'echeance' as const, delivrance: '', echeance: '', preavis: [90, 30], finDeAnnee: true };
  if (!get('qualifs', 'q-cessan')) await put('qualifs', { ...mil, id: 'q-cessan', nom: 'CESSAN', code: 'CESSAN', validiteMois: 60, notes: '5 ans, principe de fin d\'année' } as Qualif);
  if (!get('qualifs', 'q-piscine')) await put('qualifs', { ...mil, id: 'q-piscine', nom: 'Refresh piscine', code: 'PISCINE', validiteMois: 12, renouveleePar: 'CESSAN', notes: '1 an, principe de fin d\'année, renouvelé par chaque CESSAN' } as Qualif);
  { const q = get<Qualif>('qualifs', 'q-piscine'); if (q && q.renouveleePar === undefined) await put('qualifs', { ...q, renouveleePar: 'CESSAN' } as Qualif); }
  // Trousse de secours : échéance saisie à chaque nouvelle trousse (pas de durée fixe) ; 1re trousse au 31/12/2026 (pilote, 2026-12-19)
  if (!get('qualifs', 'q-trousse')) await put('qualifs', { updatedAt: 0, regime: 'militaire', cadre: 'militaire', mode: 'echeance', delivrance: '', echeance: '2026-12-31', preavis: [60, 30], id: 'q-trousse', nom: 'Trousse de secours', code: 'TROUSSE', notes: 'échéance à saisir à chaque nouvelle trousse' } as Qualif);
  // Date de dernière visite reprise de la classe 1 tant qu'aucune date n'a été saisie
  for (const id of ['q-cempn', 'q-vsu']) {
    const q = get<Qualif>('qualifs', id);
    if (q && !q.delivrance && !q.echeance && visite) await put('qualifs', { ...q, delivrance: visite } as Qualif);
  }
  await recalcQualifs();
}

import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { openStore, get, put, recalcQualifs } from './store';
import { addMonths, type TypeAvion, type Qualif } from './model';
import { loadAerodromes } from './aero';
import { initSync } from './sync';
import { App } from './ui/App';
import './styles.css';

registerSW({ immediate: true });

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
  // Date de dernière visite reprise de la classe 1 tant qu'aucune date n'a été saisie
  for (const id of ['q-cempn', 'q-vsu']) {
    const q = get<Qualif>('qualifs', id);
    if (q && !q.delivrance && !q.echeance && visite) await put('qualifs', { ...q, delivrance: visite } as Qualif);
  }
  await recalcQualifs();
}

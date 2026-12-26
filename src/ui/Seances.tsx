import { useState } from 'preact/hooks';
import { Card, Field, HmInput, Select, Toggle, go } from './kit';
import { seancesTriees, get, saveWithJournal, remove, list, reglages } from '../store';
import { Seance, hm, dateFr, newId, today, REGIMES, Regime } from '../model';
import { actionsSuivies, packActif } from '../alertes';
import { familles, SPE, classeRegime } from '../pack';

export function Seances() {
  const s = seancesTriees().reverse();
  const tot = s.reduce((a, b) => a + b.minutes, 0);
  const parType = new Map<string, number>();
  s.forEach((x) => parType.set(x.fstd, (parType.get(x.fstd) || 0) + x.minutes));
  return (
    <div class="page">
      <div class="titlebar">
        <h1>Simulateur (FSTD)</h1>
        <a class="btn primary" href="#/seance/nouvelle">+ Séance</a>
      </div>
      <p class="muted">Colonne 11 du carnet : jamais ajouté au temps de vol. Total {hm(tot, '0:00')} en {s.length} séances{[...parType.entries()].map(([k, v]) => ` · ${k} ${hm(v)}`).join('')}.</p>
      <div class="vlist">
        {s.map((x) => (
          <a class={'vrow ' + classeRegime(x.regime)} href={'#/seance/' + x.id}>
            <div class="d"><div>{dateFr(x.date)}</div></div>
            <div class="m"><div class="route">{x.fstd}</div><div class="muted">{x.fonction}{x.instructeur ? ' · ' + x.instructeur : ''}{x.exercice ? ' · ' + x.exercice : ''}</div></div>
            <div class="r"><div class="tt">{hm(x.minutes)}</div></div>
          </a>
        ))}
      </div>
    </div>
  );
}

export function FormSeance({ id }: { id: string }) {
  const ex = id && id !== 'nouvelle' ? get<Seance>('seances', id) : undefined;
  const [s, setS] = useState<Seance>(() => ex ? structuredClone(ex) : { id: newId('s'), updatedAt: 0, date: today(), fstd: '', qualifFstd: '', fonction: 'élève', minutes: 0, instructeur: '', exercice: '', affectation: '', regime: 'civil', remarques: '', actions: [], journal: [] });
  const m = (p: Partial<Seance>) => setS({ ...s, ...p });
  const fstds = [...new Set(list<Seance>('seances').map((x) => x.fstd).filter(Boolean))];
  return (
    <div class="page form">
      <div class="titlebar">
        <h1>{ex ? 'Séance FSTD' : 'Nouvelle séance FSTD'}</h1>
        <div class="actions">
          <button class="btn" onClick={() => history.back()}>Annuler</button>
          <button class="btn primary" onClick={async () => { await saveWithJournal('seances', s); go('/seances'); }}>Enregistrer</button>
        </div>
      </div>
      <Card>
        <div class="grid">
          <Field label="Date"><input type="date" value={s.date} onInput={(e) => m({ date: (e.target as HTMLInputElement).value })} /></Field>
          <Field label="Type de FSTD"><input list="fstds" value={s.fstd} placeholder="FFS, FNPT II, BITD…" onInput={(e) => m({ fstd: (e.target as HTMLInputElement).value })} /><datalist id="fstds">{fstds.map((f) => <option value={f} />)}</datalist></Field>
          <Field label="N° de qualification du FSTD"><input value={s.qualifFstd} onInput={(e) => m({ qualifFstd: (e.target as HTMLInputElement).value })} /></Field>
          <Field label="Fonction"><Select value={s.fonction} options={['élève', 'instructeur', 'examinateur']} onChange={(f: any) => m({ fonction: f })} /></Field>
          <Field label="Durée"><HmInput value={s.minutes} onChange={(x) => m({ minutes: x })} /></Field>
          <Field label="Instructeur / examinateur"><input value={s.instructeur} onInput={(e) => m({ instructeur: (e.target as HTMLInputElement).value })} /></Field>
          <Field label="Exercice / contrôle (LPC, OPC…)"><input value={s.exercice} onInput={(e) => m({ exercice: (e.target as HTMLInputElement).value })} /></Field>
          <Field label="Régime"><Select value={s.regime} options={REGIMES} onChange={(r: Regime) => m({ regime: r })} /></Field>
          <Field label="Affectation"><input value={s.affectation} onInput={(e) => m({ affectation: (e.target as HTMLInputElement).value })} /></Field>
        </div>
        <Field label="Remarques" wide><textarea rows={2} value={s.remarques} onInput={(e) => m({ remarques: (e.target as HTMLTextAreaElement).value })} /></Field>
      </Card>
      {s.regime === SPE && packActif() && (
        <Card title={`${familles().join(' / ')} réalisés pendant la séance`}>
          <div class="checks">
            {actionsSuivies().filter((a) => !a.compteur).map((a) => <Toggle value={s.actions.includes(a.id)} label={`${a.unite} ${a.famille} · ${a.libelle}`} onChange={(b) => m({ actions: b ? [...s.actions, a.id] : s.actions.filter((x) => x !== a.id) })} />)}
          </div>
        </Card>
      )}
      {ex && <div class="bottomactions"><button class="btn danger" onClick={async () => { if (confirm('Supprimer cette séance ?')) { await remove('seances', s.id); go('/seances'); } }}>Supprimer</button></div>}
    </div>
  );
}

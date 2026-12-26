import { SPE, libSpe } from '../pack';
import { useState } from 'preact/hooks';
import { Card, Chips, Field, Toggle } from './kit';
import type { OptionsCarnet } from '../pdf';
const pdf = () => import('../pdf');
import { partagerOuTelecharger, exporterJson } from '../sauvegarde';
import { volsTries } from '../store';
import { CATEGORIES, today } from '../model';

export function Exports() {
  const [o, setO] = useState<OptionsCarnet>({ categories: ['avion', 'tmg', 'planeur', 'ulm'], spe: true, du: '', au: '', lignesParPage: 22, journal: true, fstd: true });
  const [rel, setRel] = useState({ spe: true, objet: '', qualifs: true });
  const [busy, setBusy] = useState('');
  const s = (p: Partial<OptionsCarnet>) => setO({ ...o, ...p });
  async function run(nom: string, f: (m: typeof import('../pdf')) => Blob) {
    setBusy(nom);
    try {
      const m = await pdf();
      await partagerOuTelecharger(nom, f(m));
    } finally {
      setBusy('');
    }
  }
  const j = today();
  return (
    <div class="page">
      <h1>Exports</h1>
      <Card title="Carnet au format AMC1 FCL.050 (PDF)">
        <p class="muted">Pages de 12 colonnes avec totaux de page, reports et cumul, une section par catégorie, la colonne simulateur et le journal des modifications. À imprimer et signer.</p>
        <Chips options={CATEGORIES} value={o.categories} onChange={(v) => s({ categories: v })} />
        <div class="grid">
          <Field label="Du (vide = depuis le début, avec les reports papier)"><input type="date" value={o.du} onInput={(e) => s({ du: (e.target as HTMLInputElement).value })} /></Field>
          <Field label="Au"><input type="date" value={o.au} onInput={(e) => s({ au: (e.target as HTMLInputElement).value })} /></Field>
          <Field label="Lignes par page"><input type="number" min={8} max={30} value={o.lignesParPage} onInput={(e) => s({ lignesParPage: Math.max(8, Math.min(30, +(e.target as HTMLInputElement).value || 18)) })} /></Field>
        </div>
        <div class="checks inline">
          {SPE && <Toggle value={o.spe} onChange={(b) => s({ spe: b })} label={`Inclure les vols ${libSpe().pluriel}`} />}
          <Toggle value={o.fstd} onChange={(b) => s({ fstd: b })} label="Séances simulateur" />
          <Toggle value={o.journal} onChange={(b) => s({ journal: b })} label="Journal des modifications" />
        </div>
        <button class="btn primary" disabled={!!busy} onClick={() => run(`carnet-de-vol-${j}.pdf`, (m) => m.pdfCarnet(o))}>{busy.startsWith('carnet') ? 'Création…' : 'Créer le PDF'}</button>
      </Card>

      <Card title="Relevé d'expérience (PDF)">
        <p class="muted">Synthèse pour une candidature, une prorogation ou une nouvelle qualification : totaux par catégorie, régime et type, activité récente, simulateur, qualifications.</p>
        <div class="grid">
          <Field label="Objet (facultatif)"><input value={rel.objet} placeholder="Candidature, nouvelle qualification…" onInput={(e) => setRel({ ...rel, objet: (e.target as HTMLInputElement).value })} /></Field>
        </div>
        <div class="checks inline">
          {SPE && <Toggle value={rel.spe} onChange={(b) => setRel({ ...rel, spe: b })} label={`Inclure les heures ${libSpe().pluriel2}`} />}
          <Toggle value={rel.qualifs} onChange={(b) => setRel({ ...rel, qualifs: b })} label="Inclure les qualifications" />
        </div>
        <button class="btn primary" disabled={!!busy} onClick={() => run(`releve-experience-${j}.pdf`, (m) => m.pdfReleve(rel))}>{busy.startsWith('releve') ? 'Création…' : 'Créer le PDF'}</button>
      </Card>

      <Card title="Tableurs">
        <div class="row wrap">
          <button class="btn" onClick={async () => partagerOuTelecharger(`vols-${j}.csv`, new Blob([(await pdf()).csvVols(volsTries())], { type: 'text/csv' }))}>Tous les vols (CSV)</button>
          <button class="btn" onClick={async () => partagerOuTelecharger(`faa-logbook-${j}.csv`, new Blob([(await pdf()).csvFaa(volsTries())], { type: 'text/csv' }))}>Export FAA 61.51 (CSV)</button>
        </div>
        <p class="hint">L'export FAA laisse vides l'IMC réel ou simulé et les approches quand ils n'ont pas été saisis (cas des vols repris), sans les inventer. Le cross-country est calculé quand l'arrivée diffère du départ. L'ULM est exclu.</p>
      </Card>

      <Card title="Sauvegarde complète">
        <p class="muted">Fichier JSON contenant tout le carnet, à garder dans Fichiers / iCloud Drive en plus de la synchronisation.</p>
        <button class="btn" onClick={() => partagerOuTelecharger(`carnet-sauvegarde-${j}.json`, new Blob([exporterJson()], { type: 'application/json' }))}>Télécharger la sauvegarde</button>
      </Card>
    </div>
  );
}

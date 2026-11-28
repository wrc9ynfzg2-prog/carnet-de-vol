import { useState } from 'preact/hooks';
import { Card, Chips, Field, Select, Toggle } from './kit';
import { volsTries, list } from '../store';
import { categoriesPresentes, regimesPresents, filtrer, filtreVide, Filtre, grouper, Dimension, DIMENSIONS, totaux, reportsActifs, Totaux } from '../stats';
import { CATEGORIES, REGIMES, hm, addMonths, today, Aeronef, dateFr } from '../model';
import { telecharger } from '../sauvegarde';

const COLS: [keyof Totaux, string, boolean][] = [
  ['nb', 'Vols', false], ['total', 'Total', true], ['picEasa', 'PIC EASA', true], ['spic', 'dont SPIC', true], ['copi', 'Copilote', true], ['dual', 'Double', true], ['instr', 'Instructeur', true],
  ['nuit', 'Nuit', true], ['ifr', 'IFR', true], ['se', 'Mono SE', true], ['me', 'Mono ME', true], ['mp', 'Multipilote', true], ['attJour', 'Att. jour', false], ['attNuit', 'Att. nuit', false], ['approches', 'Approches', false], ['tag', 'TAG', false], ['rdg', 'Remises de gaz', false],
];
const etatMem = { f: filtreVide(), dim: 'typeCode' as Dimension, dim2: '' as Dimension | '', tri: 'total' as keyof Totaux, periode: 'tout' };

export function Stats() {
  const [f, setF] = useState<Filtre>(etatMem.f);
  const [dim, setDim] = useState<Dimension>(etatMem.dim);
  const [tri, setTri] = useState<keyof Totaux>(etatMem.tri);
  const [periode, setPeriode] = useState(etatMem.periode);
  const [reps, setReps] = useState(true);
  Object.assign(etatMem, { f, dim, tri, periode });
  const tous = volsTries();
  const vols = filtrer(tous, f);
  const groupes = grouper(vols, dim).sort((a, b) => (dim === 'annee' || dim === 'mois' ? b[0].localeCompare(a[0]) : (b[1][tri] as number) - (a[1][tri] as number)));
  const t = totaux(vols);
  const rp = reps ? reportsActifs(f) : [];
  const max = Math.max(1, ...groupes.map((g) => g[1].total));
  const set = (p: Partial<Filtre>) => setF({ ...f, ...p });
  const annees = [...new Set(tous.map((v) => v.date.slice(0, 4)).filter(Boolean))].sort().reverse();
  const types = [...new Set(tous.map((v) => v.typeCode).filter(Boolean))].sort();
  const immats = list<Aeronef>('aeronefs').map((a) => a.id).sort();
  const affs = [...new Set(tous.map((v) => v.affectation).filter(Boolean))];

  function choisirPeriode(p: string) {
    setPeriode(p);
    const j = today();
    if (p === 'tout') set({ du: '', au: '' });
    else if (p === '90j') set({ du: addMonths(j, -3), au: j });
    else if (p === '12m') set({ du: addMonths(j, -12), au: j });
    else if (p === '24m') set({ du: addMonths(j, -24), au: j });
    else if (/^\d{4}$/.test(p)) set({ du: p + '-01-01', au: p + '-12-31' });
  }
  function exporter() {
    const rows = [[DIMENSIONS[dim], ...COLS.map((c) => c[1])], ...groupes.map(([k, x]) => [k, ...COLS.map(([c, , h]) => (h ? hm(x[c] as number, '0:00') : x[c]))]), ['Total', ...COLS.map(([c, , h]) => (h ? hm(t[c] as number, '0:00') : t[c]))]];
    telecharger(`statistiques-${dim}.csv`, '﻿' + rows.map((r) => r.join(';')).join('\n'), 'text/csv');
  }

  return (
    <div class="page wide">
      <h1>Statistiques</h1>
      <Card>
        <div class="grid">
          <Field label="Période">
            <select value={periode} onChange={(e) => choisirPeriode((e.target as HTMLSelectElement).value)}>
              <option value="tout">Tout le carnet</option>
              <option value="90j">90 derniers jours</option>
              <option value="12m">12 derniers mois</option>
              <option value="24m">24 derniers mois</option>
              {annees.map((y) => <option value={y}>Année {y}</option>)}
              <option value="perso">Dates au choix</option>
            </select>
          </Field>
          {periode === 'perso' && <Field label="Du"><input type="date" value={f.du} onInput={(e) => set({ du: (e.target as HTMLInputElement).value })} /></Field>}
          {periode === 'perso' && <Field label="Au"><input type="date" value={f.au} onInput={(e) => set({ au: (e.target as HTMLInputElement).value })} /></Field>}
          <Field label="Type"><Select value={f.typeCode} vide="Tous" options={types} onChange={(x) => set({ typeCode: x })} /></Field>
          <Field label="Immatriculation"><Select value={f.immat} vide="Toutes" options={immats} onChange={(x) => set({ immat: x })} /></Field>
          <Field label="Affectation"><Select value={f.affectation} vide="Toutes" options={affs} onChange={(x) => set({ affectation: x })} /></Field>
          <Field label="Règles de vol"><Select value={f.regle} vide="IFR et VFR" options={{ IFR: 'Avec IFR', VFR: 'VFR seul' }} onChange={(x: any) => set({ regle: x })} /></Field>
          <Field label="Jour / nuit"><Select value={f.jourNuit} vide="Jour et nuit" options={{ nuit: 'Avec nuit', jour: 'Jour seul' }} onChange={(x: any) => set({ jourNuit: x })} /></Field>
        </div>
        <Chips options={categoriesPresentes()} value={f.categories} onChange={(v) => set({ categories: v })} />
        <Chips options={regimesPresents()} value={f.regimes} onChange={(v) => set({ regimes: v })} />
        <div class="row">
          <Field label="Regrouper par"><Select value={dim} options={DIMENSIONS} onChange={(d: Dimension) => setDim(d)} /></Field>
          <Toggle value={reps} onChange={setReps} label="Inclure les reports des carnets papier" />
        </div>
      </Card>

      <Card title={`${vols.length} vols · ${hm(t.total, '0:00')}`} actions={<button class="btn small" onClick={exporter}>Exporter (CSV)</button>}>
        <div class="tablewrap">
          <table class="stats">
            <thead>
              <tr>
                <th>{DIMENSIONS[dim]}</th>
                <th />
                {COLS.map(([c, l]) => <th class={'num ' + (tri === c ? 'sorted' : '')} onClick={() => setTri(c)}>{l}</th>)}
              </tr>
            </thead>
            <tbody>
              {groupes.map(([k, x]) => (
                <tr>
                  <td class="b">{k}</td>
                  <td class="barcell"><div class="hbar" style={{ width: (x.total / max) * 100 + '%' }} /></td>
                  {COLS.map(([c, , h]) => <td class="num">{h ? hm(x[c] as number) : x[c] || ''}</td>)}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total vols</td><td />
                {COLS.map(([c, , h]) => <td class="num">{h ? hm(t[c] as number, '0:00') : t[c]}</td>)}
              </tr>
              {rp.map((r) => (
                <tr class="muted">
                  <td colSpan={2}>{r.libelle} (au {dateFr(r.dateArret)})</td>
                  <td /><td class="num">{hm(r.total)}</td><td class="num">{hm(r.pic + r.instr)}</td><td /><td class="num">{hm(r.copi)}</td><td class="num">{hm(r.dual)}</td><td class="num">{hm(r.instr)}</td><td class="num">{hm(r.nuit)}</td><td class="num">{hm(r.ifr)}</td><td /><td /><td /><td class="num">{r.attJour || ''}</td><td class="num">{r.attNuit || ''}</td><td />
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
        <p class="hint">PIC EASA = PIC + SPIC + PICUS + instructeur (FCL.010). Une même minute peut compter en nuit et en IFR. Les catégories ne s'additionnent pas entre elles dans les extractions réglementaires.</p>
      </Card>
    </div>
  );
}

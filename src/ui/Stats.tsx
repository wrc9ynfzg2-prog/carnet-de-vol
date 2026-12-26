import { SPE, libSpe } from '../pack';
import { useState } from 'preact/hooks';
import { Card, Field, Select, Toggle } from './kit';
import { volsTries, list } from '../store';
import { matchRegimes, Dimension, DIMENSIONS, totaux, reportsActifs, filtreVide, cle } from '../stats';
import { hm, addMonths, today, Aeronef, dateFr, picEasa, Vol, Categorie } from '../model';
import { telecharger } from '../sauvegarde';

// Page Statistiques (refaite le 2026-12-12) : 1) période, 2) quels vols, 3) quelles heures, puis le résultat et un détail.
type Cat = '' | 'avion' | 'ulm' | 'planeur';
type Reg = string; // '', 'civil' ou le régime du pack
type Regle = '' | 'IFR' | 'VFR';
type JN = '' | 'jour' | 'nuit';
type Fn = '' | 'pic' | 'instr' | 'copi' | 'dual';
type Periode = 'tout' | 'mois' | '90j' | '4m' | '12m' | 'annee' | 'anneeP' | 'perso';
const PERIODES: Record<Periode, string> = { tout: 'Tout le carnet', mois: 'Mois en cours', '90j': '90 derniers jours', '4m': '4 mois glissants', '12m': '12 mois glissants', annee: 'Année en cours', anneeP: 'Année dernière', perso: 'Dates au choix' };
const CATS: Record<Exclude<Cat, ''>, Categorie[]> = { avion: ['avion'], ulm: ['ulm'], planeur: ['planeur', 'tmg'] };
const DETAILS: Dimension[] = ['typeCode', 'annee', 'mois', 'categorie', 'regime', 'regle', 'jourNuit', 'fonction', 'immat', 'affectation', 'moteurs', 'equipage'];

interface Etat { periode: Periode; du: string; au: string; cat: Cat; type: string; reg: Reg; fn: Fn; regle: Regle; jn: JN; immat: string; aff: string; detail: Dimension | ''; reps: boolean; avance: boolean }
const mem: Etat = { periode: 'tout', du: '', au: '', cat: '', type: '', reg: '', fn: '', regle: '', jn: '', immat: '', aff: '', detail: 'typeCode', reps: true, avance: false };

function bornes(p: Periode, du: string, au: string): [string, string] {
  const j = today(), y = +j.slice(0, 4);
  switch (p) {
    case 'tout': return ['', ''];
    case 'mois': return [j.slice(0, 8) + '01', j];
    case '90j': { const d = new Date(j); d.setDate(d.getDate() - 90); return [d.toISOString().slice(0, 10), j]; }
    case '4m': return [addMonths(j, -4), j];
    case '12m': return [addMonths(j, -12), j];
    case 'annee': return [y + '-01-01', j];
    case 'anneeP': return [y - 1 + '-01-01', y - 1 + '-12-31'];
    case 'perso': return [du, au];
  }
}

/** Minutes du vol qui répondent aux conditions IFR/VFR et jour/nuit. Exact sauf si le vol mélange les deux (alors au prorata). */
function minutesFn(v: Vol, fn: Fn): number {
  return fn === 'pic' ? v.fn.pic + v.fn.spic + v.fn.picus : fn ? v.fn[fn] : v.total;
}
function retenu(v: Vol, regle: Regle, jn: JN, fn: Fn = ''): { min: number; estime: boolean } {
  const t = v.total;
  if (!t) return { min: 0, estime: false };
  const ff = Math.min(1, minutesFn(v, fn) / t);
  if (fn && ff <= 0) return { min: 0, estime: false };
  const fr = regle === 'IFR' ? v.ifr / t : regle === 'VFR' ? (t - v.ifr) / t : 1;
  const fj = jn === 'nuit' ? v.nuit / t : jn === 'jour' ? (t - v.nuit) / t : 1;
  const mixte = (x: number) => x > 0 && x < 1;
  const estime = [regle ? fr : 1, jn ? fj : 1, fn ? ff : 1].filter(mixte).length > 1;
  return { min: Math.round(t * Math.max(0, Math.min(1, fr)) * Math.max(0, Math.min(1, fj)) * ff), estime };
}

export function Stats() {
  const [e, setE] = useState<Etat>(mem);
  const set = (p: Partial<Etat>) => { const n = { ...e, ...p }; Object.assign(mem, n); setE(n); };
  const [du, au] = bornes(e.periode, e.du, e.au);
  const tous = volsTries();
  const typesDispo = [...new Set(tous.filter((v) => !e.cat || CATS[e.cat].includes(v.categorie)).map((v) => v.typeCode).filter(Boolean))].sort();
  const immats = list<Aeronef>('aeronefs').map((a) => a.id).sort();
  const affs = [...new Set(tous.map((v) => v.affectation).filter(Boolean))].sort();

  const vols = tous.filter((v) =>
    (!du || (v.date && v.date >= du)) && (!au || (v.date && v.date <= au)) &&
    (!e.cat || CATS[e.cat].includes(v.categorie)) && (!e.type || v.typeCode === e.type) &&
    matchRegimes(v, e.reg ? [e.reg] : []) && (!e.immat || v.immat === e.immat) && (!e.aff || v.affectation === e.aff));
  const lignes = vols.map((v) => ({ v, ...retenu(v, e.regle, e.jn, e.fn) })).filter((x) => x.min > 0 || (!e.regle && !e.jn && !e.fn));
  const somme = (f: (x: (typeof lignes)[0]) => number) => lignes.reduce((a, x) => a + f(x), 0);
  const prorata = (x: (typeof lignes)[0], m: number) => (x.v.total ? Math.round((m * x.min) / x.v.total) : 0);
  const heures = somme((x) => x.min);
  const pic = somme((x) => prorata(x, picEasa(x.v)));
  const copi = somme((x) => prorata(x, x.v.fn.copi));
  const dual = somme((x) => prorata(x, x.v.fn.dual));
  const instr = somme((x) => prorata(x, x.v.fn.instr));
  const estime = lignes.some((x) => x.estime);
  const tot = totaux(lignes.map((x) => x.v));

  // Reports des carnets papier : seulement s'ils correspondent (pas de période de début, pas de condition IFR/nuit, pas de type)
  const f = { ...filtreVide(), categories: e.cat ? CATS[e.cat] : [], regimes: e.reg ? [e.reg] : [], au, du, typeCode: e.type, immat: e.immat, affectation: e.aff };
  const rp = e.reps && !e.regle && !e.jn ? reportsActifs(f) : [];
  const heuresRep = rp.reduce((a, r) => a + (e.fn === 'pic' ? r.pic : e.fn ? r[e.fn] : r.total), 0);
  const picRep = rp.reduce((a, r) => a + (e.fn === 'pic' ? r.pic : e.fn === 'instr' ? r.instr : e.fn ? 0 : r.pic + r.instr), 0);

  const groupes = e.detail ? grouperRetenu(lignes, e.detail as Dimension) : [];
  const max = Math.max(1, ...groupes.map((g) => g[1].min));

  const question = [
    e.regle === 'IFR' ? 'IFR' : e.regle === 'VFR' ? 'VFR' : '',
    e.jn === 'nuit' ? 'de nuit' : e.jn === 'jour' ? 'de jour' : '',
    e.cat ? { avion: 'en avion', ulm: 'en ULM', planeur: 'en planeur (TMG compris)' }[e.cat] : '',
    e.type ? 'sur ' + e.type : '',
    e.reg && e.reg === SPE ? libSpe().pluriel2 : e.reg === 'civil' ? 'civiles' : '',
    e.fn ? { pic: 'comme CDB', instr: "d'instruction (instructeur)", copi: 'comme copilote', dual: 'en double commande (élève)' }[e.fn] : '',
    e.periode === 'tout' ? 'depuis le début' : du && au ? `du ${dateFr(du)} au ${dateFr(au)}` : du ? `depuis le ${dateFr(du)}` : au ? `jusqu'au ${dateFr(au)}` : '',
  ].filter(Boolean).join(' ');

  function exporter() {
    const rows: (string | number)[][] = [[question], [], [e.detail ? DIMENSIONS[e.detail as Dimension] : '', 'Vols', 'Heures', 'dont PIC EASA']];
    groupes.forEach(([k, g]) => rows.push([k, g.nb, hm(g.min, '0:00'), hm(g.pic, '0:00')]));
    rows.push(['Total', lignes.length, hm(heures, '0:00'), hm(pic, '0:00')]);
    telecharger('statistiques.csv', '﻿' + rows.map((r) => r.join(';')).join('\n'), 'text/csv');
  }
  const Seg = <T extends string>({ val, opts, on }: { val: T; opts: [T, string][]; on: (v: T) => void }) => (
    <div class="seg stat-seg">{opts.map(([k, l]) => <button type="button" class={val === k ? 'on' : ''} onClick={() => on(k)}>{l}</button>)}</div>
  );

  return (
    <div class="page wide">
      <h1>Statistiques</h1>
      <div class="stats-cols">
        <div>
          <Card title="1. Période">
            <div class="chips">
              {(Object.keys(PERIODES) as Periode[]).map((p) => (
                <button type="button" class={'chip' + (e.periode === p ? ' on' : '')} onClick={() => set(p === 'perso' ? { periode: p, du: du, au: au } : { periode: p })}>{PERIODES[p]}</button>
              ))}
            </div>
            <div class="grid deux">
              <Field label="Du"><input type="date" value={du} onInput={(x) => set({ periode: 'perso', du: (x.target as HTMLInputElement).value, au })} /></Field>
              <Field label="Au"><input type="date" value={au} onInput={(x) => set({ periode: 'perso', au: (x.target as HTMLInputElement).value, du })} /></Field>
            </div>
          </Card>
          <Card title="2. Quels vols ?">
            <div class="lab">Catégorie</div>
            <Seg val={e.cat} opts={[['', 'Toutes'], ['avion', 'Avion'], ['ulm', 'ULM'], ['planeur', 'Planeur']]} on={(cat) => set({ cat, type: '' })} />
            <Field label="Type d'aéronef"><Select value={e.type} vide="Tous les types" options={typesDispo} onChange={(type) => set({ type })} /></Field>
            <div class="lab">Régime</div>
            <Seg val={e.reg} opts={[['', 'Tous'], ['civil', 'Civil'], ...(SPE ? [[SPE, libSpe().libelle]] : [])] as [string, string][]} on={(reg) => set({ reg })} />
            <div class="lab">Ma fonction à bord</div>
            <Seg val={e.fn} opts={[['', 'Toutes'], ['pic', 'CDB'], ['instr', 'Instruction'], ['copi', 'Copilote'], ['dual', 'Élève']]} on={(fn) => set({ fn })} />
            <button type="button" class="link" onClick={() => set({ avance: !e.avance })}>{e.avance ? 'Moins de critères ⌃' : 'Plus de critères (immatriculation, affectation, reports) ⌄'}</button>
            {e.avance && (
              <div class="grid deux">
                <Field label="Immatriculation"><Select value={e.immat} vide="Toutes" options={immats} onChange={(immat) => set({ immat })} /></Field>
                <Field label="Affectation"><Select value={e.aff} vide="Toutes" options={affs} onChange={(aff) => set({ aff })} /></Field>
                <Toggle value={e.reps} onChange={(reps) => set({ reps })} label="Ajouter les reports des carnets papier (si aucune date de début ni condition IFR/nuit)" />
              </div>
            )}
          </Card>
          <Card title="3. Quelles heures ?">
            <div class="lab">Règles de vol</div>
            <Seg val={e.regle} opts={[['', 'Toutes'], ['IFR', 'IFR'], ['VFR', 'VFR']]} on={(regle) => set({ regle })} />
            <div class="lab">Jour / nuit</div>
            <Seg val={e.jn} opts={[['', 'Jour + nuit'], ['jour', 'Jour'], ['nuit', 'Nuit']]} on={(jn) => set({ jn })} />
            <button type="button" class="link" onClick={() => set({ periode: 'tout', du: '', au: '', cat: '', type: '', reg: '', fn: '', regle: '', jn: '', immat: '', aff: '' })}>Tout remettre à zéro</button>
          </Card>
        </div>

        <div>
          <Card class="resultat">
            <div class="q">Heures {question}</div>
            <div class="big">{hm(heures + heuresRep, '0:00')}</div>
            <div class="sous">{lignes.length} vol{lignes.length > 1 ? 's' : ''}{rp.length ? ` + reports papier ${hm(heuresRep, '0:00')}` : ''}{estime ? ' · en partie estimé au prorata (vols mêlant IFR/VFR et jour/nuit)' : ''}</div>
          </Card>
          <Card class="repartition" title="Répartition">
            <div class="res-grid">
            <div><span>PIC (EASA)</span><b>{hm(pic + picRep, '0:00')}</b></div>
            <div><span>Copilote</span><b>{hm(copi, '0:00')}</b></div>
            <div><span>Double</span><b>{hm(dual, '0:00')}</b></div>
            <div><span>Instructeur</span><b>{hm(instr, '0:00')}</b></div>
            {!e.jn && <div><span>dont nuit</span><b>{hm(e.regle ? somme((x) => retenu(x.v, e.regle, 'nuit', e.fn).min) : tot.nuit, '0:00')}</b></div>}
            {!e.regle && <div><span>dont IFR</span><b>{hm(e.jn ? somme((x) => retenu(x.v, 'IFR', e.jn, e.fn).min) : tot.ifr, '0:00')}</b></div>}
            <div><span>Atterrissages J / N</span><b>{tot.attJour} / {tot.attNuit}</b></div>
            <div><span>Approches</span><b>{tot.approches}</b></div>
          </div>
          </Card>
          <Card class="detail-card" title="Détail" actions={<button class="btn small" onClick={exporter}>Exporter (CSV)</button>}>
            <Field label="Détailler par">
              <select value={e.detail} onChange={(x) => set({ detail: (x.target as HTMLSelectElement).value as Dimension })}>
                {DETAILS.map((d) => <option value={d}>{DIMENSIONS[d]}</option>)}
              </select>
            </Field>
            <table class="stats detail">
              <thead><tr><th>{DIMENSIONS[e.detail as Dimension]}</th><th class="num">Vols</th><th class="num">Heures</th><th class="num">dont PIC</th></tr></thead>
              <tbody>
                {groupes.map(([k, g]) => (
                  <tr>
                    <td><div class="b">{k}</div><div class="hbar" style={{ width: (g.min / max) * 100 + '%' }} /></td>
                    <td class="num">{g.nb}</td><td class="num b">{hm(g.min, '0:00')}</td><td class="num">{hm(g.pic, '0:00')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p class="hint">PIC EASA = PIC + SPIC + PICUS + instructeur (FCL.010). Régime « Civil » : inclut les vols des types marqués « heures aussi civiles » (QT civile).</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function grouperRetenu(lignes: { v: Vol; min: number }[], d: Dimension): [string, { nb: number; min: number; pic: number }][] {
  const m = new Map<string, { nb: number; min: number; pic: number }>();
  for (const { v, min } of lignes) {
    const k = cle(v, d);
    const g = m.get(k) || { nb: 0, min: 0, pic: 0 };
    g.nb++; g.min += min; g.pic += v.total ? Math.round((picEasa(v) * min) / v.total) : 0;
    m.set(k, g);
  }
  const r = [...m.entries()];
  return d === 'annee' || d === 'mois' ? r.sort((a, b) => b[0].localeCompare(a[0])) : r.sort((a, b) => b[1].min - a[1].min);
}

import { classeRegime } from '../pack';
import { useState } from 'preact/hooks';
import { useMedia, Chips, go } from './kit';
import { volsTries } from '../store';
import { categoriesPresentes, regimesPresents, filtrer, filtreVide, totaux, Filtre, typeDe } from '../stats';
import { Vol, CATEGORIES, REGIMES, hm, dateFr, picEasa, routeTexte, immatTexte } from '../model';

type Col = { k: string; l: string; v: (x: Vol) => string | number; num?: boolean };
const COLS: Col[] = [
  { k: 'date', l: 'Date', v: (x) => x.date },
  { k: 'dep', l: 'Dép.', v: (x) => x.dep },
  { k: 'depTime', l: 'h', v: (x) => x.depTime || x.demiJournee },
  { k: 'arr', l: 'Arr.', v: (x) => x.arr },
  { k: 'arrTime', l: 'h', v: (x) => x.arrTime },
  { k: 'typeCode', l: 'Type', v: (x) => x.typeCode },
  { k: 'immat', l: 'Immat.', v: (x) => immatTexte(x) },
  { k: 'total', l: 'Total', v: (x) => x.total, num: true },
  { k: 'cdb', l: 'CDB', v: (x) => x.cdb },
  { k: 'pic', l: 'PIC', v: (x) => picEasa(x), num: true },
  { k: 'copi', l: 'Copi', v: (x) => x.fn.copi, num: true },
  { k: 'dual', l: 'Double', v: (x) => x.fn.dual, num: true },
  { k: 'nuit', l: 'Nuit', v: (x) => x.nuit, num: true },
  { k: 'ifr', l: 'IFR', v: (x) => x.ifr, num: true },
  { k: 'att', l: 'Att. J/N', v: (x) => x.attJour * 1000 + x.attNuit },
  { k: 'regime', l: 'Régime', v: (x) => x.regime },
  { k: 'affectation', l: 'Affectation', v: (x) => x.affectation },
];

const memFiltre: { f: Filtre; tri: string; asc: boolean } = { f: filtreVide(), tri: 'date', asc: false };

export function ListeVols() {
  const large = useMedia('(min-width: 820px)');
  const [f, setF] = useState<Filtre>(memFiltre.f);
  const [tri, setTri] = useState(memFiltre.tri);
  const [asc, setAsc] = useState(memFiltre.asc);
  const [n, setN] = useState(150);
  Object.assign(memFiltre, { f, tri, asc });
  const tous = volsTries();
  let vols = filtrer(tous, f);
  const col = COLS.find((c) => c.k === tri)!;
  if (tri !== 'date') vols = [...vols].sort((a, b) => {
    const x = col.v(a), y = col.v(b);
    return (typeof x === 'number' ? x - (y as number) : String(x).localeCompare(String(y), 'fr', { numeric: true })) || a.date.localeCompare(b.date);
  });
  if (!asc) vols = [...vols].reverse();
  const t = totaux(vols);
  const annees = [...new Set(tous.map((v) => v.date.slice(0, 4)).filter(Boolean))].sort().reverse();
  const types = [...new Set(tous.map((v) => v.typeCode).filter(Boolean))].sort();
  const set = (p: Partial<Filtre>) => { setF({ ...f, ...p }); setN(150); };
  const annee = f.du && f.au && f.du.slice(0, 4) === f.au.slice(0, 4) ? f.du.slice(0, 4) : '';

  return (
    <div class="page wide">
      <div class="titlebar">
        <h1>Vols</h1>
        <a class="btn primary" href="#/vol/nouveau">+ Vol</a>
      </div>
      <div class="filters">
        <input type="search" placeholder="Rechercher (terrain, immat., CDB…)" value={f.texte} onInput={(e) => set({ texte: (e.target as HTMLInputElement).value })} />
        <select value={annee} onChange={(e) => { const y = (e.target as HTMLSelectElement).value; set(y ? { du: y + '-01-01', au: y + '-12-31' } : { du: '', au: '' }); }}>
          <option value="">Toutes années</option>
          {annees.map((y) => <option>{y}</option>)}
        </select>
        <select value={f.typeCode} onChange={(e) => set({ typeCode: (e.target as HTMLSelectElement).value })}>
          <option value="">Tous types</option>
          {types.map((y) => <option>{y}</option>)}
        </select>
        <Chips options={categoriesPresentes()} value={f.categories} onChange={(v) => set({ categories: v })} />
        <Chips options={regimesPresents()} value={f.regimes} onChange={(v) => set({ regimes: v })} />
        <Chips options={{ IFR: 'IFR', VFR: 'VFR' }} value={f.regle ? [f.regle] : []} onChange={(v) => set({ regle: (v[v.length - 1] || '') as any })} />
        <Chips options={{ nuit: 'Nuit', jour: 'Jour' }} value={f.jourNuit ? [f.jourNuit] : []} onChange={(v) => set({ jourNuit: (v[v.length - 1] || '') as any })} />
      </div>
      <div class="sumbar">
        <b>{vols.length}</b> vols · total <b>{hm(t.total, '0:00')}</b> · PIC {hm(t.picEasa, '0:00')} · nuit {hm(t.nuit, '0:00')} · IFR {hm(t.ifr, '0:00')} · att. {t.attJour}/{t.attNuit}
      </div>
      {large ? (
        <div class="tablewrap">
          <table class="vols">
            <thead>
              <tr>
                {COLS.map((c) => (
                  <th class={(c.num ? 'num ' : '') + (tri === c.k ? 'sorted' : '')} onClick={() => (tri === c.k ? setAsc(!asc) : (setTri(c.k), setAsc(false)))}>
                    {c.l}{tri === c.k ? (asc ? ' ▲' : ' ▼') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {vols.slice(0, n).map((v) => (
                <tr onClick={() => go('/vol/' + v.id)} class={v.regime}>
                  <td>{v.date ? dateFr(v.date) : '?'}</td><td>{v.dep}</td><td class="muted">{v.depTime || v.demiJournee}</td><td>{v.escales?.length ? <span class="muted">via {v.escales.join(' ')} · </span> : null}{v.arr}</td><td class="muted">{v.arrTime}</td>
                  <td>{v.typeCode}</td><td>{immatTexte(v)}</td><td class="num b">{hm(v.total)}</td><td>{v.cdb}</td>
                  <td class="num">{hm(picEasa(v))}</td><td class="num">{hm(v.fn.copi)}</td><td class="num">{hm(v.fn.dual)}</td><td class="num">{hm(v.nuit)}</td><td class="num">{hm(v.ifr)}</td>
                  <td class="num">{v.attJour || v.attNuit ? `${v.attJour}/${v.attNuit}` : ''}</td><td><span class={'reg ' + classeRegime(v.regime)}>{v.regime === 'national' ? 'ULM' : (REGIMES[v.regime] || '').split(' ')[0]}</span></td><td class="muted">{v.affectation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div class="sortbar">
            Tri :{' '}
            <select value={tri} onChange={(e) => setTri((e.target as HTMLSelectElement).value)}>
              {COLS.filter((c) => !['depTime', 'arrTime'].includes(c.k)).map((c) => <option value={c.k}>{c.l}</option>)}
            </select>
            <button class="btn small" onClick={() => setAsc(!asc)}>{asc ? '▲ croissant' : '▼ décroissant'}</button>
          </div>
          <div class="vlist">{vols.slice(0, n).map((v) => <LigneVol v={v} />)}</div>
        </>
      )}
      {vols.length > n && <button class="btn block" onClick={() => setN(n + 300)}>Afficher plus ({vols.length - n} restants)</button>}
    </div>
  );
}

export function LigneVol({ v }: { v: Vol }) {
  const ty = typeDe(v);
  return (
    <a class={'vrow ' + classeRegime(v.regime)} href={'#/vol/' + v.id}>
      <div class="d">
        <div>{v.date ? dateFr(v.date) : 'date ?'}</div>
        <div class="muted">{v.depTime ? `${v.depTime}–${v.arrTime}` : v.demiJournee}</div>
      </div>
      <div class="m">
        <div class="route">{routeTexte(v)}</div>
        <div class="muted">{v.typeCode} {immatTexte(v)} · {v.cdb}{ty?.equipage === 'MP' ? ' · MP' : ''}</div>
      </div>
      <div class="r">
        <div class="tt">{hm(v.total, '0:00')}</div>
        <div class="muted">{[v.nuit ? 'N ' + hm(v.nuit) : '', v.ifr ? 'IFR ' + hm(v.ifr) : ''].filter(Boolean).join(' ')}</div>
      </div>
    </a>
  );
}

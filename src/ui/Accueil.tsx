import { Card, Pastille, Progres } from './kit';
import { volsTries, list } from '../store';
import { totaux, reportsActifs, ajouterReport, estCivil } from '../stats';
import { toutesAlertes, alertesMarine } from '../alertes';
import { Jauge } from './Jauge';
import { CATEGORIES, Categorie, hm, dateFr, Seance, picEasa, Vol, addMonths, today } from '../model';
import type { Alerte } from '../alertes';
import { LigneVol } from './ListeVols';

export function Accueil() {
  const vols = volsTries();
  const toutes = toutesAlertes().filter((a) => a.niveau === 'rouge' || a.niveau === 'orange');
  const alertes = toutes.filter((a) => a.groupe !== 'EQA' && a.groupe !== 'EPA');
  const marine = toutes.filter((a) => a.groupe === 'EQA' || a.groupe === 'EPA');
  const marineToutes = alertesMarine();
  const cats = (['avion', 'tmg', 'planeur', 'ulm'] as Categorie[]).map((c) => {
    const vc = vols.filter((v) => v.categorie === c);
    const rc = reportsActifs().filter((r) => r.categorie === c);
    const t = totaux(vc);
    rc.forEach((r) => ajouterReport(t, r));
    const mil = vc.filter((v) => v.regime === 'militaire').reduce((a, v) => a + v.total, 0);
    const civ = vc.filter(estCivil).reduce((a, v) => a + v.total, 0) + rc.filter((r) => r.regime !== 'militaire').reduce((a, r) => a + r.total, 0);
    return { c, t, mil, civ, n: vc.length, rep: rc.length };
  }).filter((x) => x.n || x.rep);
  const sim = list<Seance>('seances').reduce((a, s) => a + s.minutes, 0);
  const derniers = vols.filter((v) => v.date).slice(-5).reverse();

  if (!vols.length && !list('qualifs').length)
    return (
      <div class="page">
        <h1>Bienvenue</h1>
        <Card title="Pour commencer">
          <p>Le carnet est vide sur cet appareil. Deux possibilités :</p>
          <ul>
            <li>Importer le fichier de reprise <b>carnet-reprise.json</b> (anciens vols, simulateur, reports papier, qualifications) : <a href="#/reglages/sauvegarde">Réglages › Sauvegarde</a>.</li>
            <li>Ou se connecter à la synchronisation si le carnet est déjà sur un autre appareil : <a href="#/reglages/sync">Réglages › Synchronisation</a>.</li>
          </ul>
          <a class="btn primary" href="#/vol/nouveau">Saisir un vol</a>
        </Card>
      </div>
    );

  const variante = localStorage.getItem('accueil-variante') || '';
  const surveiller = (max: number) => (
    <Card title="À surveiller" actions={<a href="#/echeances">Tout voir ›</a>}>
      {alertes.length === 0 && <p class="muted">Rien d'urgent.</p>}
      <ul class="alertes">
        {alertes.slice(0, max).map((a) => (
          <li>
            <Pastille niveau={a.niveau} />
            <div>
              <div class="t">{a.titre}</div>
              <div class="d">{a.detail}</div>
              {a.progres && a.niveau !== 'vert' && <div class="prog">{a.progres.map((p) => <Progres {...p} />)}</div>}
            </div>
          </li>
        ))}
      </ul>
      {alertes.length > max && <p class="muted">… et {alertes.length - max} autres.</p>}
    </Card>
  );
  const derniersVols = (n: number) => (
    <Card title="Derniers vols" actions={<a href="#/vols">Carnet ›</a>}>
      <div class="vlist">{derniers.slice(0, n).map((v) => <LigneVol v={v} />)}</div>
    </Card>
  );
  const jauges = marineToutes.length > 0 && (
    <div class="jauges petit">
      <a class="jauge-lien" href="#/echeances/eqa"><Jauge titre="EQA" alertes={marineToutes.filter((a) => a.groupe === 'EQA')} /></a>
      <a class="jauge-lien" href="#/echeances/epa"><Jauge titre="EPA" alertes={marineToutes.filter((a) => a.groupe === 'EPA')} /></a>
    </div>
  );
  const parCat = (c: Categorie[]) => cats.filter((x) => c.includes(x.c));
  const somCat = (c: Categorie[], f: (x: (typeof cats)[0]) => number) => parCat(c).reduce((a, x) => a + f(x), 0);
  const blocs: [string, Categorie[] | null][] = [['Avion', ['avion']], ['ULM', ['ulm']], ['Planeur', ['planeur', 'tmg']], ['Simulateur', null]];

  if (variante === 'A')
    return (
      <div class="page">
        <h1>Carnet de vol</h1>
        <section class="card grand-total">
          <div class="gt-l">Total des heures de vol</div>
          <div class="gt-v">{hm(somCat(['avion', 'ulm', 'planeur', 'tmg'], (x) => x.t.total), '0:00')}</div>
          <div class="gt-sous quatre">
            {blocs.map(([l, c]) => (
              <div>
                <span>{l}</span>
                <b>{hm(c ? somCat(c, (x) => x.t.total) : sim, '0:00')}</b>
                <em>{c ? 'PIC ' + hm(somCat(c, (x) => x.t.picEasa), '0:00') : 'hors temps de vol'}</em>
                {l === 'Avion' && <em>civil {hm(somCat(c!, (x) => x.civ), '0:00')} · mil. {hm(somCat(c!, (x) => x.mil), '0:00')}</em>}
              </div>
            ))}
          </div>
        </section>
        <TableauDeBord marine={marineToutes} />
        {surveiller(8)}
        {derniersVols(5)}
      </div>
    );

  if (variante === 'B')
    return (
      <div class="page">
        <h1>Carnet de vol</h1>
        <div class="acc-haut">
          <section class="card grand-total">
            <div class="gt-l">Total des heures de vol</div>
            <div class="gt-v">{hm(somCat(['avion', 'ulm', 'planeur', 'tmg'], (x) => x.t.total), '0:00')}</div>
            <table class="acc-cats">
              <thead><tr><th></th><th>Total</th><th>PIC</th></tr></thead>
              <tbody>
                {blocs.map(([l, c]) => (
                  <tr><td>{l}</td><td class="num">{hm(c ? somCat(c, (x) => x.t.total) : sim, '0:00')}</td><td class="num muted">{c ? hm(somCat(c, (x) => x.t.picEasa), '0:00') : '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
          <Card title="EQA / EPA">{jauges}</Card>
        </div>
        <TableauDeBord marine={[]} />
        <div class="acc-deux">
          {surveiller(5)}
          {derniersVols(5)}
        </div>
      </div>
    );

  if (variante === 'C')
    return (
      <div class="page">
        <h1>Carnet de vol</h1>
        <div class="chips-tot">
          <div class="ct main"><span>Total</span><b>{hm(somCat(['avion', 'ulm', 'planeur', 'tmg'], (x) => x.t.total), '0:00')}</b></div>
          {blocs.map(([l, c]) => (
            <div class="ct"><span>{l}</span><b>{hm(c ? somCat(c, (x) => x.t.total) : sim, '0:00')}</b></div>
          ))}
        </div>
        <TableauDeBord marine={marineToutes} />
        <div class="acc-deux">
          {surveiller(4)}
          {derniersVols(4)}
        </div>
      </div>
    );

  return (
    <div class="page">
      <h1>Carnet de vol</h1>
      <GrandTotal cats={cats} />
      <TableauDeBord marine={marineToutes} />
      <div class="tiles">
        {cats.map(({ c, t, mil, civ }) => (
          <div class="tile">
            <div class="k">{CATEGORIES[c]}</div>
            <div class="v">{hm(t.total, '0:00')}</div>
            <div class="s">PIC {hm(t.picEasa, '0:00')}</div>
            {mil > 0 && <div class="s">civil {hm(civ, '0:00')} · militaire {hm(mil)}</div>}
          </div>
        ))}
        {sim > 0 && (
          <div class="tile">
            <div class="k">Simulateur</div>
            <div class="v">{hm(sim)}</div>
            <div class="s">hors temps de vol</div>
          </div>
        )}
      </div>

      <Card title="À surveiller" actions={<a href="#/echeances">Tout voir ›</a>}>
        {alertes.length === 0 && !marine.length && <p class="muted">Rien d'urgent.</p>}
        {false && marine.length > 0 && (
          <ul class="alertes">
            <li class="click" onClick={() => (location.hash = '/echeances')}>
              <Pastille niveau={marine.some((a) => a.niveau === 'rouge') ? 'rouge' : 'orange'} />
              <div>
                <div class="t">EQA / EPA Marine : {marine.filter((a) => a.niveau === 'rouge').length} échu(s) ou jamais enregistré(s), {marine.filter((a) => a.niveau === 'orange').length} à faire ce mois-ci</div>
                <div class="d">{marine.slice(0, 4).map((a) => a.titre).join(' · ')}{marine.length > 4 ? ' …' : ''}</div>
              </div>
            </li>
          </ul>
        )}
        <ul class="alertes">
          {alertes.slice(0, 8).map((a) => (
            <li>
              <Pastille niveau={a.niveau} />
              <div>
                <div class="t">{a.titre}</div>
                <div class="d">{a.detail}</div>
                {a.progres && a.niveau !== 'vert' && <div class="prog">{a.progres.map((p) => <Progres {...p} />)}</div>}
              </div>
            </li>
          ))}
        </ul>
        {alertes.length > 8 && <p class="muted">… et {alertes.length - 8} autres.</p>}
      </Card>

      <Card title="Derniers vols" actions={<a href="#/vols">Carnet ›</a>}>
        <div class="vlist">{derniers.map((v) => <LigneVol v={v} />)}</div>
        {vols.length > 0 && <p class="muted">Dernier vol le {dateFr(derniers[0]?.date)} · {vols.length} vols enregistrés · PIC total {hm(vols.reduce((a, v) => a + picEasa(v), 0))} (hors reports)</p>}
      </Card>
    </div>
  );
}

// Tableau de bord : EQA/EPA et heures sur 1, 4 et 12 mois glissants
function TableauDeBord({ marine }: { marine: Alerte[] }) {
  const j = today();
  const per = [1, 4, 12].map((m) => addMonths(j, -m));
  const vols = list<Vol>('vols').filter((v) => v.date && v.date <= j);
  const lignes: [string, (v: Vol) => number][] = [
    ['Militaire', (v) => (v.regime === 'militaire' ? v.total : 0)],
    ['Avion', (v) => (v.categorie === 'avion' ? v.total : 0)],
    ['ULM', (v) => (v.categorie === 'ulm' ? v.total : 0)],
    ['IFR', (v) => v.ifr],
    ['Total', (v) => v.total],
  ];
  const somme = (f: (v: Vol) => number, du: string) => vols.filter((v) => v.date > du).reduce((a, v) => a + f(v), 0);
  return (
    <Card title="Tableau de bord">
      {marine.length > 0 && (
        <div class="jauges petit">
          <a class="jauge-lien" href="#/echeances/eqa"><Jauge titre="EQA" alertes={marine.filter((a) => a.groupe === 'EQA')} /></a>
          <a class="jauge-lien" href="#/echeances/epa"><Jauge titre="EPA" alertes={marine.filter((a) => a.groupe === 'EPA')} /></a>
        </div>
      )}
      <table class="tdb">
        <thead><tr><th>Heures</th><th>Dernier mois</th><th>4 mois</th><th>12 mois</th></tr></thead>
        <tbody>
          {lignes.map(([l, f]) => (
            <tr class={l === 'Total' ? 'tot' : ''}><td>{l}</td>{per.map((d) => <td class="num">{hm(somme(f, d), '0:00')}</td>)}</tr>
          ))}
        </tbody>
      </table>
      <p class="hint">Périodes glissantes jusqu'à aujourd'hui. Avion = tous régimes ; militaire = vols notés militaires.</p>
    </Card>
  );
}

// Total général bien visible, puis avion / ULM / planeur (TMG compté avec le planeur)
function GrandTotal({ cats }: { cats: { c: Categorie; t: { total: number } }[] }) {
  const tot = (c: Categorie[]) => cats.filter((x) => c.includes(x.c)).reduce((a, x) => a + x.t.total, 0);
  const general = tot(['avion', 'ulm', 'planeur', 'tmg']);
  return (
    <section class="card grand-total">
      <div class="gt-l">Total des heures de vol</div>
      <div class="gt-v">{hm(general, '0:00')}</div>
      <div class="gt-sous">
        <div><span>Avion</span><b>{hm(tot(['avion']), '0:00')}</b></div>
        <div><span>ULM</span><b>{hm(tot(['ulm']), '0:00')}</b></div>
        <div><span>Planeur</span><b>{hm(tot(['planeur', 'tmg']), '0:00')}</b></div>
      </div>
    </section>
  );
}

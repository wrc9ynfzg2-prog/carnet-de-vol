import { Card, Pastille, Progres } from './kit';
import { volsTries, list, reglages } from '../store';
import { totaux, reportsActifs, ajouterReport, estCivil } from '../stats';
import { toutesAlertes, alertesMarine, normeA } from '../alertes';
import { Jauge, JaugeNormeA } from './Jauge';
import { Categorie, hm, Seance, Vol, addMonths, today } from '../model';
import type { Alerte } from '../alertes';
import { LigneVol } from './ListeVols';
import { ChronoVol } from './Chrono';

export function Accueil() {
  const vols = volsTries();
  const toutes = toutesAlertes().filter((a) => a.niveau === 'rouge' || a.niveau === 'orange');
  const alertes = toutes.filter((a) => a.groupe !== 'EQA' && a.groupe !== 'EPA');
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
  const nA = reglages().profilMarine.actif ? normeA() : null;
  const jauges = marineToutes.length > 0 && (
    <div class={'jauges petit' + (nA ? ' acc-trois' : '')}>
      <a class="jauge-lien" href="#/echeances/eqa"><Jauge titre="EQA" alertes={marineToutes.filter((a) => a.groupe === 'EQA')} /></a>
      <a class="jauge-lien" href="#/echeances/epa"><Jauge titre="EPA" alertes={marineToutes.filter((a) => a.groupe === 'EPA')} /></a>
      {nA && <a class="jauge-lien" href="#/echeances/norme"><JaugeNormeA total={nA.total} nuit={nA.nuit} objTotal={nA.objTotal} objNuit={nA.objNuit} etatTotal={nA.etatTotal} etatNuit={nA.etatNuit} compact /></a>}
    </div>
  );
  const parCat = (c: Categorie[]) => cats.filter((x) => c.includes(x.c));
  const somCat = (c: Categorie[], f: (x: (typeof cats)[0]) => number) => parCat(c).reduce((a, x) => a + f(x), 0);
  const blocs: [string, Categorie[] | null][] = [['Avion', ['avion']], ['ULM', ['ulm']], ['Planeur', ['planeur', 'tmg']], ['Simulateur', null]];

  // Accueil « B » choisi par le pilote le 2026-12-12 : total + EQA/EPA côte à côte, heures récentes, alertes et derniers vols côte à côte
  return (
      <div class="page">
        <h1>Carnet de vol</h1>
        <ChronoVol />
        <div class={jauges ? 'acc-haut' : ''}>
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
          {jauges && <Card title={nA ? 'EQA / EPA / Norme A' : 'EQA / EPA'}>{jauges}</Card>}
        </div>
        <TableauDeBord marine={[]} />
        <div class="acc-deux">
          {surveiller(5)}
          {derniersVols(5)}
        </div>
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

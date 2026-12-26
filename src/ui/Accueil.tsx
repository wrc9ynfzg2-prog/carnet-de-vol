import { useEffect, useState } from 'preact/hooks';
import { Card, Pastille, Progres } from './kit';
import { volsTries, list, get, reglages } from '../store';
import { totaux, reportsActifs, ajouterReport, estCivil } from '../stats';
import { toutesAlertes, alertesPeriodiques, objectifHeures, packActif } from '../alertes';
import { familles, pack, SPE, estSpe, libSpe } from '../pack';
import { Jauge, JaugeDouble } from './Jauge';
import { Categorie, hm, Seance, Vol, Qualif, addMonths, addDays, today } from '../model';
import type { Alerte } from '../alertes';
import { LigneVol } from './ListeVols';
import { ChronoVol } from './Chrono';
import { ReposAero, CaseRepos } from './Repos';
import { reposActif } from '../repos';

// Date et heure UTC, à la seconde
function HorlogeUtc() {
  const [t, setT] = useState(() => new Date());
  useEffect(() => {
    let id = 0;
    // Recalé sur le début de chaque seconde, pour ne jamais en sauter une
    const battre = () => { setT(new Date()); id = window.setTimeout(battre, 1000 - (Date.now() % 1000)); };
    battre();
    return () => clearTimeout(id);
  }, []);
  return (
    <div class="bd-utc">
      <span>{t.toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
      <b>{t.toISOString().slice(11, 19)}<small> UTC</small></b>
    </div>
  );
}

export function Accueil() {
  const vols = volsTries();
  const toutes = toutesAlertes().filter((a) => a.niveau === 'rouge' || a.niveau === 'orange');
  const fams = familles();
  const alertes = toutes.filter((a) => !fams.includes(a.groupe));
  const periodiques = alertesPeriodiques();
  const cats = (['avion', 'tmg', 'planeur', 'ulm'] as Categorie[]).map((c) => {
    const vc = vols.filter((v) => v.categorie === c);
    const rc = reportsActifs().filter((r) => r.categorie === c);
    const t = totaux(vc);
    rc.forEach((r) => ajouterReport(t, r));
    const spe = vc.filter((v) => v.regime === SPE).reduce((a, v) => a + v.total, 0);
    const civ = vc.filter(estCivil).reduce((a, v) => a + v.total, 0) + rc.filter((r) => r.regime !== SPE).reduce((a, r) => a + r.total, 0);
    return { c, t, spe, civ, n: vc.length, rep: rc.length };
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
              <div class="t">{a.titre}{estSpe(get<Qualif>('qualifs', a.id)?.regime) && <> <span class="reg spe">{libSpe().libelle}</span></>}</div>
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
  const nA = packActif() ? objectifHeures() : null;
  const jauges = periodiques.length > 0 && (
    <div class={'jauges petit' + (nA ? ' acc-trois' : '')}>
      {fams.map((f, i) => <a class="jauge-lien" href={`#/echeances/f${i}`}><Jauge titre={f} alertes={periodiques.filter((a) => a.groupe === f)} /></a>)}
      {nA && <a class="jauge-lien" href="#/echeances/objectif"><JaugeDouble titre={pack()!.libelles.objectif!} total={nA.total} nuit={nA.nuit} objTotal={nA.objTotal} objNuit={nA.objNuit} etatTotal={nA.etatTotal} etatNuit={nA.etatNuit} compact /></a>}
    </div>
  );
  const parCat = (c: Categorie[]) => cats.filter((x) => c.includes(x.c));
  const somCat = (c: Categorie[], f: (x: (typeof cats)[0]) => number) => parCat(c).reduce((a, x) => a + f(x), 0);
  const blocs: [string, Categorie[] | null][] = [['Avion', ['avion']], ['ULM', ['ulm']], ['Planeur', ['planeur', 'tmg']], ['Simulateur', null]];

  const volantes: Categorie[] = ['avion', 'ulm', 'planeur', 'tmg'];
  const nSim = list<Seance>('seances').length;

  // Accueil choisi le 2026-12-25 : bandeau du total en tête (case repos avec un pack, simulateur sinon), puis cercles et heures récentes, repos, alertes et derniers vols
  return (
    <div class="page">
      <section class="bandeau">
        <HorlogeUtc />
        <div class="bd-l">Total des heures de vol</div>
        <div class="bd-v">{hm(somCat(volantes, (x) => x.t.total), '0:00')}</div>
        <div class="bd-tuiles">
          {blocs.filter(([, c]) => c || !reposActif()).map(([l, c]) => (
            <div>
              <span>{l}</span>
              <b>{hm(c ? somCat(c, (x) => x.t.total) : sim, '0:00')}</b>
              <small>{c ? `PIC ${hm(somCat(c, (x) => x.t.picEasa), '0:00')}` : `${nSim} séance${nSim > 1 ? 's' : ''}`}</small>
            </div>
          ))}
          {reposActif() && <CaseRepos />}
        </div>
      </section>
      <ChronoVol />
      <div class={jauges ? 'acc-haut' : ''}>
        {jauges && <Card title={[...fams, ...(nA ? [pack()!.libelles.objectif!] : [])].join(' / ')}>{jauges}</Card>}
        <TableauDeBord />
      </div>
      <ReposAero />
      <div class="acc-deux">
        {surveiller(5)}
        {derniersVols(5)}
      </div>
    </div>
  );
}

// Tableau de bord : heures sur 30 jours, 4 et 12 mois glissants
function TableauDeBord() {
  const j = today();
  const per = [addDays(j, -30), addMonths(j, -4), addMonths(j, -12)];
  const vols = list<Vol>('vols').filter((v) => v.date && v.date <= j);
  const lignes: [string, (v: Vol) => number][] = [
    ...(SPE ? [[libSpe().libelle, (v: Vol) => (v.regime === SPE ? v.total : 0)] as [string, (v: Vol) => number]] : []),
    ['Avion', (v) => (v.categorie === 'avion' ? v.total : 0)],
    ['ULM', (v) => (v.categorie === 'ulm' ? v.total : 0)],
    ['IFR', (v) => v.ifr],
    ['Total', (v) => v.total],
  ];
  const somme = (f: (v: Vol) => number, du: string) => vols.filter((v) => v.date > du).reduce((a, v) => a + f(v), 0);
  return (
    <Card title="Tableau de bord">
      <table class="tdb">
        <thead><tr><th>Heures</th><th>30 jours</th><th>4 mois</th><th>12 mois</th></tr></thead>
        <tbody>
          {lignes.map(([l, f]) => (
            <tr class={l === 'Total' ? 'tot' : ''}><td>{l}</td>{per.map((d) => <td class="num">{hm(somme(f, d), '0:00')}</td>)}</tr>
          ))}
        </tbody>
      </table>
      <p class="hint">Périodes glissantes jusqu'à aujourd'hui. Avion = tous régimes.</p>
    </Card>
  );
}

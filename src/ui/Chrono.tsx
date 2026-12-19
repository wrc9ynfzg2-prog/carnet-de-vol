// Bouton Démarrer / Arrêter un vol (demande du pilote, 2026-12-19).
// Démarrer note l'heure UTC et le terrain le plus proche (GPS) ; Arrêter fait de même pour l'arrivée.
// Les enregistrements sont synchronisés (collection « chronos ») et se complètent ensuite en vrai vol.
import { useEffect, useState } from 'preact/hooks';
import { Card, go } from './kit';
import { list, put, remove, get } from '../store';
import { Chrono, newId, hm, dateFr } from '../model';
import { adProche, loadAerodromes } from '../aero';
import { volDepuisChrono } from './FormVol';

const hhmm = (iso: string) => iso.slice(11, 16);
const minutes = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000));

function position(): Promise<{ lat: number; lon: number } | null> {
  return new Promise((res) => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude }), () => res(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}
async function terrain(id: string, quoi: 'dep' | 'arr') {
  const p = await position();
  if (!p) return;
  await loadAerodromes();
  const ad = adProche(p.lat, p.lon);
  const c = get<Chrono>('chronos', id);
  if (!c) return;
  await put('chronos', (quoi === 'dep' ? { ...c, depLat: p.lat, depLon: p.lon, dep: ad?.code || c.dep } : { ...c, arrLat: p.lat, arrLon: p.lon, arr: ad?.code || c.arr }) as Chrono);
}

export const chronoEnCours = () => list<Chrono>('chronos').filter((c) => !c.fin).sort((a, b) => b.debut.localeCompare(a.debut))[0];
export const chronosACompleter = () => list<Chrono>('chronos').filter((c) => c.fin && !c.volId).sort((a, b) => b.debut.localeCompare(a.debut));

export function completer(c: Chrono) {
  volDepuisChrono({ date: c.debut.slice(0, 10), depTime: hhmm(c.debut), arrTime: hhmm(c.fin!), ...(c.dep ? { dep: c.dep } : {}), ...(c.arr ? { arr: c.arr } : {}) }, c.id);
  go('/vol/nouveau?' + Date.now());
}

export function ChronoVol() {
  const enCours = chronoEnCours();
  const aFaire = chronosACompleter();
  const [, tic] = useState(0);
  useEffect(() => {
    if (!enCours) return;
    const t = setInterval(() => tic((x) => x + 1), 20000);
    return () => clearInterval(t);
  }, [enCours?.id]);

  async function demarrer() {
    const id = newId('chr');
    await put('chronos', { id, updatedAt: 0, debut: new Date().toISOString() } as Chrono);
    terrain(id, 'dep');
  }
  async function arreter() {
    if (!enCours) return;
    await put('chronos', { ...enCours, fin: new Date().toISOString() } as Chrono);
    terrain(enCours.id, 'arr');
  }

  return (
    <Card title="Enregistrer un vol">
      {enCours ? (
        <div class="chrono">
          <div>
            <div class="chrono-temps">{hm(minutes(enCours.debut, new Date().toISOString()), '0:00')}</div>
            <div class="muted">En vol depuis {hhmm(enCours.debut)} UTC{enCours.dep ? ` · départ ${enCours.dep}` : ''}</div>
          </div>
          <button class="btn danger" onClick={arreter}>Arrêter le vol</button>
        </div>
      ) : (
        <div class="chrono">
          <div class="muted">Note l'heure UTC et le terrain (GPS) au départ puis à l'arrivée. Le vol se complète ensuite.</div>
          <button class="btn primary" onClick={demarrer}>Démarrer un vol</button>
        </div>
      )}
      {aFaire.length > 0 && (
        <>
          <h3 class="chrono-titre">Vols enregistrés à compléter</h3>
          <ul class="chrono-liste">
            {aFaire.map((c) => (
              <li>
                <div>
                  <b>{dateFr(c.debut.slice(0, 10))}</b> · {c.dep || '?'} → {c.arr || '?'}
                  <div class="muted">{hhmm(c.debut)}–{hhmm(c.fin!)} UTC · {hm(minutes(c.debut, c.fin!), '0:00')}</div>
                </div>
                <span>
                  <button class="btn small primary" onClick={() => completer(c)}>Compléter</button>{' '}
                  <button class="btn small" onClick={() => confirm('Supprimer cet enregistrement ?') && remove('chronos', c.id)}>Supprimer</button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

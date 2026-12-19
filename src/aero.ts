// Base des aérodromes (OurAirports, domaine public) + terrains personnels, et calcul de la nuit.
import SunCalc from 'suncalc';
import { list, get } from './store';
import { Terrain } from './model';

export interface Ad {
  code: string;
  nom: string;
  lat: number;
  lon: number;
  pays: string;
}
let base: Map<string, Ad> | null = null;
let loading: Promise<void> | null = null;

export function loadAerodromes(): Promise<void> {
  if (base) return Promise.resolve();
  if (!loading)
    loading = fetch('aerodromes.json')
      .then((r) => r.json())
      .then((rows: any[]) => {
        base = new Map();
        for (const [code, nom, lat, lon, pays] of rows) if (!base.has(code)) base.set(code, { code, nom, lat, lon, pays });
      })
      .catch(() => {
        base = new Map();
      });
  return loading;
}
export function aerodromesCharges() {
  return !!base;
}

export function findAd(code: string): Ad | undefined {
  code = (code || '').trim().toUpperCase();
  if (!code) return;
  const t = get<Terrain>('terrains', code);
  if (t) return { code, nom: t.nom, lat: t.lat, lon: t.lon, pays: t.pays };
  return base?.get(code);
}

export function searchAd(q: string, max = 8): Ad[] {
  q = q.trim().toUpperCase();
  if (q.length < 2) return [];
  const out: Ad[] = [];
  for (const t of list<Terrain>('terrains')) if (t.id.startsWith(q) || t.nom.toUpperCase().includes(q)) out.push({ code: t.id, nom: t.nom, lat: t.lat, lon: t.lon, pays: t.pays });
  if (base) {
    for (const a of base.values()) {
      if (a.code.startsWith(q)) out.push(a);
      if (out.length >= max) break;
    }
    if (out.length < max && q.length >= 3)
      for (const a of base.values()) {
        if (!a.code.startsWith(q) && a.nom.toUpperCase().includes(q)) out.push(a);
        if (out.length >= max) break;
      }
  }
  return out.slice(0, max);
}

// Terrain le plus proche d'une position GPS (terrains personnels compris), à moins de 5 NM
export function adProche(lat: number, lon: number, maxNm = 5): Ad | undefined {
  let best: Ad | undefined, bd = Infinity;
  const d = (a: { lat: number; lon: number }) => {
    const x = (a.lon - lon) * Math.cos(((a.lat + lat) / 2) * (Math.PI / 180)), y = a.lat - lat;
    return Math.sqrt(x * x + y * y) * 60;
  };
  for (const t of list<Terrain>('terrains')) { const v = d(t); if (v < bd) { bd = v; best = { code: t.id, nom: t.nom, lat: t.lat, lon: t.lon, pays: t.pays }; } }
  if (base) for (const a of base.values()) { const v = d(a); if (v < bd) { bd = v; best = a; } }
  return bd <= maxNm ? best : undefined;
}

const RAD = Math.PI / 180;
function sunAlt(t: Date, lat: number, lon: number) {
  return SunCalc.getPosition(t, lat, lon).altitude / RAD;
}
// Nuit (SERA / FCL.010) : entre la fin du crépuscule civil du soir et le début du crépuscule civil du matin,
// soit soleil à plus de 6° sous l'horizon.
export function estNuit(t: Date, lat: number, lon: number) {
  return sunAlt(t, lat, lon) < -6;
}

export interface NuitCalc {
  nuit: number;
  decNuit: boolean;
  attNuit: boolean;
}
// Calcule le temps de nuit d'un vol en suivant la trajectoire directe départ → arrivée, minute par minute.
export function calcNuit(date: string, dep: string, depTime: string, arr: string, arrTime: string): NuitCalc | null {
  const a = findAd(dep), b = findAd(arr);
  if (!a || !b || !date || !/^\d\d?:\d\d$/.test(depTime) || !/^\d\d?:\d\d$/.test(arrTime)) return null;
  const t0 = new Date(`${date}T${depTime.padStart(5, '0')}:00Z`);
  let t1 = new Date(`${date}T${arrTime.padStart(5, '0')}:00Z`);
  if (t1 < t0) t1 = new Date(t1.getTime() + 86400000);
  const dur = Math.round((t1.getTime() - t0.getTime()) / 60000);
  let n = 0;
  for (let i = 0; i < dur; i++) {
    const f = dur ? (i + 0.5) / dur : 0;
    const lat = a.lat + (b.lat - a.lat) * f;
    let dl = b.lon - a.lon;
    if (dl > 180) dl -= 360;
    if (dl < -180) dl += 360;
    const lon = a.lon + dl * f;
    if (estNuit(new Date(t0.getTime() + (i + 0.5) * 60000), lat, lon)) n++;
  }
  return { nuit: n, decNuit: estNuit(t0, a.lat, a.lon), attNuit: estNuit(t1, b.lat, b.lon) };
}

export function distanceNm(a: Ad, b: Ad): number {
  const R = 3440.065;
  const dLat = (b.lat - a.lat) * RAD, dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Heures UTC de la nuit aéronautique à un terrain pour une date : début = fin du crépuscule civil du soir,
// fin = début du crépuscule civil du matin (le lendemain). null si soleil de minuit / nuit polaire.
export function nuitAero(date: string, code: string): { debut: string; fin: string } | null {
  const a = findAd(code);
  if (!a || !date) return null;
  const midi = new Date(`${date}T12:00:00Z`);
  const t = SunCalc.getTimes(midi, a.lat, a.lon);
  const t2 = SunCalc.getTimes(new Date(midi.getTime() + 86400000), a.lat, a.lon);
  const f = (d: Date) => (d && !isNaN(d.getTime()) ? d.toISOString().slice(11, 16) : '');
  const debut = f(t.dusk), fin = f(t2.dawn);
  if (!debut || !fin) return null;
  return { debut, fin };
}

// Nuit sur un vol avec escales moteurs tournants : somme des tronçons (vol et attente au sol à chaque escale).
// Renvoie aussi, pour chaque escale, si l'arrivée et le redépart se font de nuit.
export function calcNuitItin(
  date: string, dep: string, depTime: string, arr: string, arrTime: string,
  etapes: { code: string; date: string; arrTime: string; depTime: string }[] = [],
): (NuitCalc & { escales: { attNuit: boolean; decNuit: boolean }[] }) | null {
  if (!etapes.length) { const c = calcNuit(date, dep, depTime, arr, arrTime); return c && { ...c, escales: [] }; }
  const pts: { code: string; date: string; t: string }[] = [{ code: dep, date, t: depTime }];
  for (const e of etapes) pts.push({ code: e.code, date: e.date || date, t: e.arrTime }, { code: e.code, date: e.date || date, t: e.depTime });
  pts.push({ code: arr, date: etapes[etapes.length - 1].date || date, t: arrTime });
  const seg: NuitCalc[] = [];
  for (let i = 1; i < pts.length; i++) {
    const c = calcNuit(pts[i - 1].date, pts[i - 1].code, pts[i - 1].t, pts[i].code, pts[i].t);
    if (!c) return null;
    seg.push(c);
  }
  return {
    nuit: seg.reduce((s, c) => s + c.nuit, 0), decNuit: seg[0].decNuit, attNuit: seg[seg.length - 1].attNuit,
    escales: etapes.map((_, i) => ({ attNuit: seg[2 * i].attNuit, decNuit: seg[2 * i + 2].decNuit })),
  };
}

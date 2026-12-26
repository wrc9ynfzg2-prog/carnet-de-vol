// Repos et amplitude d'activité, calculés hors ligne. Les règles (types concernés, nuits, coefficients, limites)
// viennent du pack de règles importé sur l'appareil.
import { Vol, Reglages, ReglagesRepos } from './model';
import { findAd } from './aero';
import { FUSEAUX } from './fuseaux';
import { pack, SPE } from './pack';
import { moteur, type ResultatRepos } from './regles';

export const H = 3600000;
const norm = (s: string) => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const regles = () => pack()?.repos;
export const reposActif = () => !!regles()?.zones && !!regles()?.libelles;
export const concerneRepos = (v: Vol) => !v.deleted && v.regime === SPE && (regles()?.types || []).some((t) => norm(v.typeCode).startsWith(norm(t)));

export type ZoneNuit = string; // id d'une zone du pack, ou 'autre'
export const zones = () => regles()!.zones;
export const nomZone = (z: ZoneNuit) => zones().find((x) => x.id === z)?.nom || 'Autre zone';
const nuitZone = (z: ZoneNuit, autre?: [number, number]): [number, number] => zones().find((x) => x.id === z)?.nuit || autre || zones()[0].nuit;

export interface Lieu { code: string; tz: string; zone: ZoneNuit; nuit: [number, number]; lat?: number; lon?: number; connu: boolean }

// Pays à plusieurs fuseaux : ville de référence la plus proche, en pénalisant un fuseau éloigné de l'heure solaire (lon / 15)
const offHiver = new Map<string, number>();
export function fuseauPays(pays: string, lat: number, lon: number): string | undefined {
  const c = FUSEAUX.filter((f) => f[0] === pays);
  if (!c.length) return;
  if (c.length === 1) return c[0][3];
  let best = c[0], bd = Infinity;
  for (const f of c) {
    let o = offHiver.get(f[3]);
    if (o === undefined) { o = Math.min(decalage(f[3], Date.UTC(2026, 0, 15)), decalage(f[3], Date.UTC(2026, 6, 15))) / 60; offHiver.set(f[3], o); }
    const x = (f[2] - lon) * Math.cos(((f[1] + lat) / 2) * (Math.PI / 180)), y = f[1] - lat;
    const d = Math.sqrt(x * x + y * y) + 10 * Math.abs(o - lon / 15);
    if (d < bd) { bd = d; best = f; }
  }
  return best[3];
}
export function zoneDe(tz: string, pays: string): ZoneNuit {
  for (const z of zones()) if ((z.tz && new RegExp(z.tz).test(tz)) || z.pays?.includes(pays)) return z.id;
  return 'autre';
}
export function lieu(code: string, r?: ReglagesRepos): Lieu {
  const a = findAd(code);
  const tz = (a && fuseauPays(a.pays, a.lat, a.lon)) || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
  const zone = a ? zoneDe(tz, a.pays) : zones()[0].id;
  return { code, tz, zone, nuit: nuitZone(zone, r?.autre), lat: a?.lat, lon: a?.lon, connu: !!a };
}

// Décalage de l'heure locale sur UTC (minutes) à un instant donné
const fmtCache = new Map<string, Intl.DateTimeFormat>();
export function decalage(tz: string, t: number): number {
  let f = fmtCache.get(tz);
  if (!f) {
    try { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch { f = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    fmtCache.set(tz, f);
  }
  const p = f.formatToParts(new Date(t));
  const g = (k: string) => +(p.find((x) => x.type === k)?.value || 0);
  const m = Math.floor(t / 60000) * 60000;
  return Math.round((Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute')) - m) / 60000);
}
export const heureLocale = (t: number, off: number) => ((((t / 60000 + off) % 1440) + 1440) % 1440) / 60;
export const dansPlage = (h: number, [a, b]: [number, number]) => (a > b ? h >= a || h < b : h >= a && h < b);

// Tronçons d'un vol (départ, escales, arrivée), instants en ms UTC
export interface Troncon { dep: string; arr: string; t0: number; t1: number; lieu?: Lieu }
const hhmm = /^(\d\d?):(\d\d)$/;
function instant(date: string, t: string, apres?: number): number | null {
  const m = hhmm.exec(t || '');
  if (!date || !m) return null;
  let x = Date.parse(`${date}T${m[1].padStart(2, '0')}:${m[2]}:00Z`);
  if (isNaN(x)) return null;
  if (apres !== undefined) while (x < apres) x += 24 * H;
  return x;
}
export function troncons(v: Vol): Troncon[] {
  const pts: { code: string; date: string; t: string }[] = [{ code: v.dep, date: v.date, t: v.depTime }];
  for (const e of v.etapes || []) pts.push({ code: e.code, date: e.date || v.date, t: e.arrTime }, { code: e.code, date: e.date || v.date, t: e.depTime });
  pts.push({ code: v.arr, date: (v.etapes || []).slice(-1)[0]?.date || v.date, t: v.arrTime });
  const ts: number[] = [];
  for (const p of pts) {
    const x = instant(p.date, p.t, ts.length ? ts[ts.length - 1] : undefined);
    if (x === null) return [];
    ts.push(x);
  }
  const out: Troncon[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) out.push({ dep: pts[i].code, arr: pts[i + 1].code, t0: ts[i], t1: ts[i + 1] });
  return out;
}
function debutActivite(v: Vol, tr: Troncon[]): number {
  const t = tr[0].t0;
  const x = instant(v.date, v.debutActivite || '');
  if (x === null) return t;
  return x > t ? x - 24 * H : x;
}
function finActivite(v: Vol, tr: Troncon[]): number {
  const t = tr[tr.length - 1].t1;
  const x = instant(new Date(t).toISOString().slice(0, 10), v.finActivite || '');
  if (x === null) return t;
  return x < t ? x + 24 * H : x;
}

export interface Amplitude { vols: Vol[]; tr: Troncon[]; debut: number; finAct: number; maxH: number; lieuRepos?: Lieu }
const maxDe = (v: Vol): number => { const a = regles()!.amplitude; return (v.amplitudeOption && a[v.amplitudeOption]) || a.normale; };
export type CalculAmplitude = ResultatRepos & { maxH: number; finAct: number; lieuRepos: Lieu };
export function calculer(a: Amplitude, r?: ReglagesRepos): CalculAmplitude {
  const tr = a.tr.map((t) => ({ ...t, lieu: t.lieu || lieu(t.dep, r) }));
  const dernier = a.tr[a.tr.length - 1];
  const lieuRepos = a.lieuRepos || dernier.lieu || lieu(dernier.arr, r);
  return { ...moteur().calculerRepos({ ...a, tr, lieuRepos }, r?.nuitRepos), maxH: a.maxH, finAct: a.finAct, lieuRepos };
}

// Regroupe les vols en amplitudes : un vol ouvre une nouvelle amplitude si le repos exigé par la précédente est terminé
export function amplitudes(vols: Vol[], r?: ReglagesRepos): Amplitude[] {
  const items = vols.filter(concerneRepos).map((v) => ({ v, tr: troncons(v) })).filter((x) => x.tr.length).sort((a, b) => a.tr[0].t0 - b.tr[0].t0);
  return grouper(items.map(({ v, tr }) => ({ vols: [v], tr, debut: debutActivite(v, tr), finAct: finActivite(v, tr), maxH: maxDe(v) })), r);
}
// Vols dans l'ordre, chacun donné comme une amplitude d'un seul vol
export function grouper(items: Amplitude[], r?: ReglagesRepos): Amplitude[] {
  const out: Amplitude[] = [];
  let cur: Amplitude | null = null;
  for (const x of items) {
    if (cur && x.debut >= calculer(cur, r).fin) cur = null;
    if (!cur) { cur = { ...x, vols: [...x.vols], tr: [...x.tr] }; out.push(cur); }
    else { cur.vols.push(...x.vols); cur.tr.push(...x.tr); cur.finAct = Math.max(cur.finAct, x.finAct); cur.maxH = Math.min(cur.maxH, x.maxH); }
  }
  return out;
}

export interface EtatRepos {
  amp: Amplitude; c: CalculAmplitude;
  ouverte: boolean; // on peut encore voler dans cette amplitude
  reposEnCours: boolean;
  premierDecollage: number; // début de la prochaine amplitude au plus tôt
  decalage: boolean;
  alertes: string[];
}
export function etatRepos(vols: Vol[], reg?: Reglages, now = Date.now()): EtatRepos | null {
  const r = reg?.repos;
  const amps = amplitudes(vols.filter((v) => v.date >= new Date(now - 20 * 24 * H).toISOString().slice(0, 10)), r);
  const amp = amps[amps.length - 1];
  if (!amp) return null;
  const c = calculer(amp, r);
  const reposEnCours = now < c.fin;
  const ouverte = reposEnCours && now < c.limite;
  const premierDecollage = r?.decalage ? moteur().premierDepart(c.fin, c.lieuRepos) : c.fin;
  return { amp, c, ouverte, reposEnCours, premierDecollage, decalage: !!r?.decalage, alertes: c.alertes };
}

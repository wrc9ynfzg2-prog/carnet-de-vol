import { SPE } from '../pack';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { geoInterpolate } from 'd3-geo';
import { Card, Chips } from './kit';
import { volsTries } from '../store';
import { categoriesPresentes, regimesPresents, filtrer, filtreVide, Filtre } from '../stats';
import { findAd, loadAerodromes, Ad } from '../aero';
import { REGIMES, dateFr, Regime, itineraire } from '../model';

const COUL: Record<Regime, string> = { civil: '#1f6feb', national: '#2da44e', ...(SPE ? { [SPE]: '#bf3989' } : {}) };
const etat = { f: filtreVide(), vue: 'mes' };

// Fonds de carte gratuits (attribution obligatoire, affichée en bas à droite)
const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const FONDS: Record<string, () => L.TileLayer> = {
  Plan: () => L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { attribution: 'Fond &copy; Esri, HERE, Garmin, &copy; OpenStreetMap', maxZoom: 19 }),
  OpenStreetMap: () => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: OSM, maxZoom: 19 }),
  Satellite: () => L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: 'Imagerie &copy; Esri, Maxar, Earthstar Geographics', maxZoom: 19 }),
  Relief: () => L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { attribution: `${OSM}, SRTM &copy; <a href="https://opentopomap.org">OpenTopoMap</a>`, subdomains: 'abc', maxZoom: 17 }),
};

interface AdStat { ad: Ad; mvt: number; prem: string; der: string; reg: Set<Regime> }

export function Carte() {
  const [f, setF] = useState<Filtre>(etat.f);
  const [vue, setVue] = useState(etat.vue);
  const [sel, setSel] = useState<string | null>(null);
  const [adv, setAd] = useState(0);
  const [recadre, setRecadre] = useState(0);
  Object.assign(etat, { f, vue });
  const div = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const calque = useRef<L.LayerGroup | null>(null);
  const marqueurs = useRef(new Map<string, L.CircleMarker>());

  useEffect(() => {
    loadAerodromes().then(() => setAd((x) => x + 1));
  }, []);

  const vols = filtrer(volsTries(), f);
  const { ads, routes, inconnus } = useMemo(() => {
    const ads = new Map<string, AdStat>();
    const routes = new Map<string, { a: Ad; b: Ad; n: number; reg: Regime }>();
    const inconnus = new Set<string>();
    for (const v of vols) {
      const it = itineraire(v);
      const pts = it.map((c) => { const x = findAd(c); if (!x) inconnus.add(c); return x; });
      for (const x of pts) {
        if (!x) continue;
        const e = ads.get(x.code) || { ad: x, mvt: 0, prem: v.date, der: v.date, reg: new Set<Regime>() };
        e.mvt++;
        if (v.date && (!e.prem || v.date < e.prem)) e.prem = v.date;
        if (v.date && v.date > e.der) e.der = v.date;
        e.reg.add(v.regime);
        ads.set(x.code, e);
      }
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        if (!a || !b || a.code === b.code) continue;
        const k = [a.code, b.code].sort().join('-');
        const r = routes.get(k) || { a, b, n: 0, reg: v.regime };
        r.n++;
        routes.set(k, r);
      }
    }
    return { ads, routes, inconnus };
  }, [vols.length, f, adv]);

  // Création de la carte (une fois)
  useEffect(() => {
    if (!div.current || map.current) return;
    const m = L.map(div.current, { worldCopyJump: true, zoomSnap: 0.25, wheelPxPerZoomLevel: 90, preferCanvas: true });
    const fonds = Object.fromEntries(Object.entries(FONDS).map(([k, f]) => [k, f()]));
    const choix = localStorage.getItem('fondCarte') || 'Plan';
    (fonds[choix] || fonds.Plan).addTo(m);
    L.control.layers(fonds, undefined, { position: 'topright' }).addTo(m);
    L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(m);
    m.on('baselayerchange', (e: L.LayersControlEvent) => localStorage.setItem('fondCarte', e.name));
    m.setView([46.5, 2.5], 5);
    calque.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  // Terrains et trajets
  useEffect(() => {
    const m = map.current, g = calque.current;
    if (!m || !g) return;
    g.clearLayers();
    marqueurs.current.clear();
    for (const r of routes.values()) {
      const interp = geoInterpolate([r.a.lon, r.a.lat], [r.b.lon, r.b.lat]);
      const pts: L.LatLngTuple[] = [];
      for (let i = 0; i <= 24; i++) {
        const [lon, lat] = interp(i / 24);
        pts.push([lat, lon]);
      }
      L.polyline(pts, { color: COUL[r.reg], weight: 1 + Math.log2(r.n + 1) * 0.8, opacity: 0.6, interactive: false }).addTo(g);
    }
    const tri = [...ads.values()].sort((a, b) => a.mvt - b.mvt);
    for (const e of tri) {
      const reg: Regime = SPE && e.reg.has(SPE) ? SPE : e.reg.has('civil') ? 'civil' : 'national';
      const c = L.circleMarker([e.ad.lat, e.ad.lon], { radius: 4 + Math.sqrt(e.mvt) * 0.8, color: '#fff', weight: 1.5, fillColor: COUL[reg], fillOpacity: 0.9 })
        .bindTooltip(e.ad.code, { direction: 'right', offset: [6, 0] })
        .bindPopup(`<b>${e.ad.code}</b> · ${esc(e.ad.nom)}<br>${e.ad.pays} · ${e.mvt} mouvement${e.mvt > 1 ? 's' : ''}<br>Première visite ${dateFr(e.prem)}<br>Dernière visite ${dateFr(e.der)}`)
        .on('click', () => setSel(e.ad.code))
        .addTo(g);
      marqueurs.current.set(e.ad.code, c);
    }
  }, [ads, routes]);

  // Cadrage
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (vue === 'monde') m.setView([30, 0], 2);
    else if (vue === 'europe') m.fitBounds([[34, -12], [62, 32]]);
    else if (vue === 'france') m.fitBounds([[41.3, -5.5], [51.2, 9.8]]);
    else if (ads.size) m.fitBounds(L.latLngBounds([...ads.values()].map((e) => [e.ad.lat, e.ad.lon] as L.LatLngTuple)), { padding: [30, 30] });
  }, [vue, ads.size, recadre]);

  function voir(code: string) {
    setSel(code);
    const c = marqueurs.current.get(code);
    if (c && map.current) {
      map.current.flyTo(c.getLatLng(), Math.max(map.current.getZoom(), 9), { duration: 0.8 });
      setTimeout(() => c.openPopup(), 850);
      div.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  const pays = new Set([...ads.values()].map((e) => e.ad.pays));
  const liste = [...ads.values()].sort((a, b) => b.mvt - a.mvt);

  return (
    <div class="page wide">
      <h1>Carte des destinations</h1>
      <div class="filters">
        <div class="seg">
          {[['mes', 'Mes terrains'], ['monde', 'Monde'], ['europe', 'Europe'], ['france', 'France']].map(([id, l]) => (
            <button class={vue === id ? 'on' : ''} onClick={() => { setVue(id); setRecadre((x) => x + 1); }}>{l}</button>
          ))}
        </div>
        <Chips options={categoriesPresentes()} value={f.categories} onChange={(v) => setF({ ...f, categories: v })} />
        <Chips options={regimesPresents()} value={f.regimes} onChange={(v) => setF({ ...f, regimes: v })} />
      </div>
      <div class="sumbar"><b>{ads.size}</b> terrains · <b>{pays.size}</b> pays · {routes.size} trajets différents · {vols.length} vols{inconnus.size ? ` · ${inconnus.size} terrain(s) sans coordonnées : ${[...inconnus].join(', ')}` : ''}</div>
      <div class="mapwrap">
        <div ref={div} class="leafmap" />
        <div class="legend">
          {(Object.keys(COUL) as Regime[]).map((r) => <span><i style={{ background: COUL[r] }} />{REGIMES[r]}</span>)}
        </div>
      </div>
      <p class="hint">Le choix du fond (plan, satellite, relief) se fait avec le bouton en haut à droite de la carte. Les zones déjà affichées restent disponibles hors connexion.</p>
      <Card title="Terrains les plus fréquentés">
        <div class="adlist">
          {liste.slice(0, 80).map((e) => (
            <button class={'adi' + (sel === e.ad.code ? ' on' : '')} onClick={() => voir(e.ad.code)}><b>{e.ad.code}</b> <span class="muted">{e.ad.nom}</span> <span class="n">{e.mvt}</span></button>
          ))}
        </div>
      </Card>
    </div>
  );
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

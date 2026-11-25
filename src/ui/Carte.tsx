import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { geoMercator, geoNaturalEarth1, geoPath, geoGraticule10, GeoProjection } from 'd3-geo';
import { feature } from 'topojson-client';
import { Card, Chips } from './kit';
import { volsTries } from '../store';
import { categoriesPresentes, regimesPresents, filtrer, filtreVide, Filtre } from '../stats';
import { findAd, loadAerodromes, Ad } from '../aero';
import { CATEGORIES, REGIMES, dateFr, Regime } from '../model';

let monde: any = null;
const COUL: Record<Regime, string> = { civil: '#1f6feb', national: '#2da44e', militaire: '#bf3989' };
const etat = { f: filtreVide(), vue: 'mes' };

export function Carte() {
  const [geo, setGeo] = useState<any>(monde);
  const [f, setF] = useState<Filtre>(etat.f);
  const [vue, setVue] = useState(etat.vue);
  const [sel, setSel] = useState<string | null>(null);
  const [z, setZ] = useState({ k: 1, x: 0, y: 0 });
  const [, setAd] = useState(0);
  Object.assign(etat, { f, vue });
  useEffect(() => {
    if (!monde)
      import('world-atlas/countries-50m.json').then((m: any) => {
        const topo = m.default || m;
        monde = feature(topo, topo.objects.countries);
        setGeo(monde);
      });
    loadAerodromes().then(() => setAd((x) => x + 1));
  }, []);

  const vols = filtrer(volsTries(), f);
  const { ads, routes, inconnus } = useMemo(() => {
    const ads = new Map<string, { ad: Ad; mvt: number; prem: string; der: string; reg: Set<Regime> }>();
    const routes = new Map<string, { a: Ad; b: Ad; n: number; reg: Regime }>();
    const inconnus = new Set<string>();
    for (const v of vols) {
      const a = findAd(v.dep), b = findAd(v.arr);
      if (v.dep && !a) inconnus.add(v.dep);
      if (v.arr && !b) inconnus.add(v.arr);
      for (const x of [a, b]) {
        if (!x) continue;
        const e = ads.get(x.code) || { ad: x, mvt: 0, prem: v.date, der: v.date, reg: new Set<Regime>() };
        e.mvt++;
        if (v.date && (!e.prem || v.date < e.prem)) e.prem = v.date;
        if (v.date && v.date > e.der) e.der = v.date;
        e.reg.add(v.regime);
        ads.set(x.code, e);
      }
      if (a && b && a.code !== b.code) {
        const k = [a.code, b.code].sort().join('-');
        const r = routes.get(k) || { a, b, n: 0, reg: v.regime };
        r.n++;
        routes.set(k, r);
      }
    }
    return { ads, routes, inconnus };
  }, [vols.length, f, geo]);

  const W = 1000, H = 620;
  const proj: GeoProjection = useMemo(() => {
    let p: GeoProjection;
    if (vue === 'monde') return geoNaturalEarth1().fitExtent([[10, 10], [W - 10, H - 10]], { type: 'Sphere' } as any);
    p = geoMercator();
    const pts = (pts: [number, number][]) => ({ type: 'MultiPoint', coordinates: pts }) as any;
    if (vue === 'europe') return p.fitExtent([[20, 20], [W - 20, H - 20]], pts([[-12, 34], [32, 62]]));
    if (vue === 'france') return p.fitExtent([[20, 20], [W - 20, H - 20]], pts([[-5.5, 41.3], [9.8, 51.2]]));
    const c = [...ads.values()].map((e) => [e.ad.lon, e.ad.lat] as [number, number]);
    if (!c.length) return geoNaturalEarth1().fitExtent([[10, 10], [W - 10, H - 10]], { type: 'Sphere' } as any);
    return p.fitExtent([[40, 40], [W - 40, H - 40]], pts(c));
  }, [vue, ads.size]);
  const path = geoPath(proj);
  const pays = new Set([...ads.values()].map((e) => e.ad.pays));
  const s = sel ? ads.get(sel) : null;
  const tri = [...ads.values()].sort((a, b) => b.mvt - a.mvt);

  // Zoom / déplacement au doigt
  const svg = useRef<SVGSVGElement>(null);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const last = useRef<{ d?: number; x: number; y: number } | null>(null);
  function toSvg(e: PointerEvent | WheelEvent) {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }
  function zoomAt(px: number, py: number, f: number) {
    setZ((o) => {
      const k = Math.min(40, Math.max(1, o.k * f));
      const r = k / o.k;
      return { k, x: px - (px - o.x) * r, y: py - (py - o.y) * r };
    });
  }
  const handlers = {
    onPointerDown: (e: PointerEvent) => { (e.target as Element).setPointerCapture?.(e.pointerId); ptrs.current.set(e.pointerId, toSvg(e)); last.current = null; },
    onPointerMove: (e: PointerEvent) => {
      if (!ptrs.current.has(e.pointerId)) return;
      ptrs.current.set(e.pointerId, toSvg(e));
      const p = [...ptrs.current.values()];
      if (p.length === 1) {
        if (last.current) { const dx = p[0].x - last.current.x, dy = p[0].y - last.current.y; setZ((o) => ({ ...o, x: o.x + dx, y: o.y + dy })); }
        last.current = { x: p[0].x, y: p[0].y };
      } else if (p.length >= 2) {
        const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        const cx = (p[0].x + p[1].x) / 2, cy = (p[0].y + p[1].y) / 2;
        if (last.current?.d) zoomAt(cx, cy, d / last.current.d);
        last.current = { d, x: cx, y: cy };
      }
    },
    onPointerUp: (e: PointerEvent) => { ptrs.current.delete(e.pointerId); last.current = null; },
    onWheel: (e: WheelEvent) => { e.preventDefault(); const p = toSvg(e); zoomAt(p.x, p.y, e.deltaY < 0 ? 1.25 : 0.8); },
  };
  const k = z.k;

  return (
    <div class="page wide">
      <h1>Carte des destinations</h1>
      <div class="filters">
        <div class="seg">
          {[['mes', 'Mes terrains'], ['monde', 'Monde'], ['europe', 'Europe'], ['france', 'France']].map(([id, l]) => (
            <button class={vue === id ? 'on' : ''} onClick={() => { setVue(id); setZ({ k: 1, x: 0, y: 0 }); }}>{l}</button>
          ))}
        </div>
        <Chips options={categoriesPresentes()} value={f.categories} onChange={(v) => setF({ ...f, categories: v })} />
        <Chips options={regimesPresents()} value={f.regimes} onChange={(v) => setF({ ...f, regimes: v })} />
      </div>
      <div class="sumbar"><b>{ads.size}</b> terrains · <b>{pays.size}</b> pays · {routes.size} trajets différents · {vols.length} vols{inconnus.size ? ` · ${inconnus.size} terrain(s) sans coordonnées : ${[...inconnus].join(', ')}` : ''}</div>
      <div class="mapwrap">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} class="map" {...(handlers as any)}>
          <rect width={W} height={H} class="sea" />
          <g transform={`translate(${z.x},${z.y}) scale(${k})`}>
            <path d={path(geoGraticule10()) || ''} class="grat" style={{ strokeWidth: 0.5 / k }} />
            {geo && <path d={path(geo) || ''} class="land" style={{ strokeWidth: 0.6 / k }} />}
            {[...routes.values()].map((r) => (
              <path d={path({ type: 'LineString', coordinates: [[r.a.lon, r.a.lat], [r.b.lon, r.b.lat]] } as any) || ''} class="route" style={{ stroke: COUL[r.reg], strokeWidth: (0.8 + Math.log2(r.n + 1) * 0.6) / k }} />
            ))}
            {tri.slice().reverse().map((e) => {
              const p = proj([e.ad.lon, e.ad.lat]);
              if (!p) return null;
              const reg = e.reg.has('militaire') ? 'militaire' : e.reg.has('civil') ? 'civil' : 'national';
              return (
                <g onClick={() => setSel(e.ad.code)} class="adpt">
                  <circle cx={p[0]} cy={p[1]} r={(3 + Math.sqrt(e.mvt) * 0.9) / k} style={{ fill: COUL[reg as Regime] }} class={sel === e.ad.code ? 'sel' : ''} />
                  {(e.mvt >= 8 || k > 3) && <text x={p[0] + (6 + Math.sqrt(e.mvt)) / k} y={p[1] + 3 / k} style={{ fontSize: 11 / k }}>{e.ad.code}</text>}
                </g>
              );
            })}
          </g>
        </svg>
        <div class="mapctl">
          <button onClick={() => zoomAt(W / 2, H / 2, 1.5)}>＋</button>
          <button onClick={() => zoomAt(W / 2, H / 2, 1 / 1.5)}>－</button>
          <button onClick={() => setZ({ k: 1, x: 0, y: 0 })}>⟲</button>
        </div>
        <div class="legend">
          {(Object.keys(COUL) as Regime[]).map((r) => <span><i style={{ background: COUL[r] }} />{REGIMES[r]}</span>)}
        </div>
      </div>
      {s && (
        <Card title={`${s.ad.code} · ${s.ad.nom}`} actions={<button class="btn small" onClick={() => setSel(null)}>✕</button>}>
          <p>{s.ad.pays} · {s.mvt} mouvements · première visite {dateFr(s.prem)} · dernière {dateFr(s.der)}</p>
        </Card>
      )}
      <Card title="Terrains les plus fréquentés">
        <div class="adlist">
          {tri.slice(0, 60).map((e) => (
            <button class="adi" onClick={() => setSel(e.ad.code)}><b>{e.ad.code}</b> <span class="muted">{e.ad.nom}</span> <span class="n">{e.mvt}</span></button>
          ))}
        </div>
      </Card>
    </div>
  );
}

import { useEffect, useState, useReducer } from 'preact/hooks';
import { ComponentChildren } from 'preact';
import { subscribe, reglages } from '../store';
import { hm, parseHm, dec, parseDec } from '../model';

export function useStore() {
  const [, force] = useReducer((x: number, _a: number) => x + 1, 0);
  useEffect(() => subscribe(() => force(0)), []);
}

export function useHash(): string {
  const [h, setH] = useState(location.hash.slice(1) || '/');
  useEffect(() => {
    const f = () => setH(location.hash.slice(1) || '/');
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return h;
}
export function go(path: string) {
  location.hash = path;
}

export function useMedia(q: string) {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [q]);
  return m;
}

export function Field(p: { label: string; children: ComponentChildren; hint?: string; wide?: boolean }) {
  return (
    <label class={'field' + (p.wide ? ' wide' : '')}>
      <span class="lbl">{p.label}</span>
      {p.children}
      {p.hint && <span class="hint">{p.hint}</span>}
    </label>
  );
}

export function HmInput(p: { value: number; onChange: (m: number) => void; placeholder?: string; disabled?: boolean }) {
  // Saisie en heures décimales par défaut (Réglages > Préférences de saisie), sinon h:mm
  const decimal = reglages().saisieDecimale !== false;
  const aff = (m: number) => (decimal ? dec(m) : hm(m));
  const [txt, setTxt] = useState(aff(p.value));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setTxt(aff(p.value));
  }, [p.value, focus, decimal]);
  return (
    <input
      class="hm" inputMode="decimal" placeholder={p.placeholder ?? (decimal ? '0,0' : '0:00')} value={txt} disabled={p.disabled}
      onFocus={(e) => { setFocus(true); (e.target as HTMLInputElement).select(); }}
      onInput={(e) => setTxt((e.target as HTMLInputElement).value)}
      onBlur={() => {
        setFocus(false);
        if (txt === aff(p.value)) return; // texte inchangé : on garde la valeur exacte (pas d'arrondi)
        const m = decimal ? parseDec(txt) : parseHm(txt);
        if (m !== p.value) p.onChange(m);
        setTxt(aff(m));
      }}
    />
  );
}

export function TimeInput(p: { value: string; onChange: (s: string) => void }) {
  // Saisie rapide : « 1230 » devient « 12:30 »
  const [txt, setTxt] = useState(p.value);
  useEffect(() => setTxt(p.value), [p.value]);
  return (
    <input
      class="hm" inputMode="numeric" placeholder="hh:mm" value={txt}
      onInput={(e) => setTxt((e.target as HTMLInputElement).value)}
      onBlur={() => {
        let s = txt.replace(/[^\d:]/g, '');
        if (/^\d{3,4}$/.test(s)) s = s.padStart(4, '0').replace(/(\d\d)(\d\d)/, '$1:$2');
        if (/^\d:\d\d$/.test(s)) s = '0' + s;
        if (s && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) s = '';
        setTxt(s);
        p.onChange(s);
      }}
    />
  );
}

export function NumInput(p: { value: number; onChange: (n: number) => void; min?: number }) {
  return (
    <div class="stepper">
      <button type="button" onClick={() => p.onChange(Math.max(p.min ?? 0, (p.value || 0) - 1))}>−</button>
      <input inputMode="numeric" value={p.value || 0} onInput={(e) => p.onChange(parseInt((e.target as HTMLInputElement).value, 10) || 0)} />
      <button type="button" onClick={() => p.onChange((p.value || 0) + 1)}>+</button>
    </div>
  );
}

export function Select<T extends string>(p: { value: T; options: Record<string, string> | string[]; onChange: (v: T) => void; vide?: string }) {
  const opts = Array.isArray(p.options) ? p.options.map((o) => [o, o]) : Object.entries(p.options);
  return (
    <select value={p.value} onChange={(e) => p.onChange((e.target as HTMLSelectElement).value as T)}>
      {p.vide !== undefined && <option value="">{p.vide}</option>}
      {opts.map(([k, l]) => <option value={k}>{l}</option>)}
    </select>
  );
}

export function Card(p: { title?: ComponentChildren; children: ComponentChildren; actions?: ComponentChildren; class?: string }) {
  return (
    <section class={'card ' + (p.class || '')}>
      {(p.title || p.actions) && (
        <header>
          <h2>{p.title}</h2>
          <div class="actions">{p.actions}</div>
        </header>
      )}
      {p.children}
    </section>
  );
}

export function Pastille(p: { niveau: string }) {
  return <span class={'pastille ' + p.niveau} />;
}
// État bien visible : pastille + mot (À jour / À renouveler / Échu)
export const ETATS: Record<string, string> = { vert: 'À jour', orange: 'À renouveler', rouge: 'Échu', gris: '—' };
export function Etat(p: { niveau: string; label?: string }) {
  return <span class={'etat ' + p.niveau}><span class="pt" />{p.label || ETATS[p.niveau] || ''}</span>;
}

export function Progres(p: { label: string; fait: number; requis: number; fmt?: 'hm' }) {
  const pc = Math.min(100, (p.fait / p.requis) * 100);
  const f = (n: number) => (p.fmt === 'hm' ? hm(n, '0:00') : String(n));
  return (
    <div class="progres">
      <div class="pl"><span>{p.label}</span><span>{f(p.fait)} / {f(p.requis)}</span></div>
      <div class="bar"><div class={pc >= 100 ? 'ok' : ''} style={{ width: pc + '%' }} /></div>
    </div>
  );
}

export function Toggle(p: { value: boolean; onChange: (b: boolean) => void; label: string }) {
  return (
    <label class="toggle">
      <input type="checkbox" checked={p.value} onChange={(e) => p.onChange((e.target as HTMLInputElement).checked)} />
      <span>{p.label}</span>
    </label>
  );
}

export function Chips<T extends string>(p: { options: Record<string, string>; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <div class="chips">
      {Object.entries(p.options).map(([k, l]) => {
        const on = p.value.includes(k as T);
        return (
          <button type="button" class={'chip' + (on ? ' on' : '')} onClick={() => p.onChange(on ? p.value.filter((x) => x !== k) : [...p.value, k as T])}>
            {l}
          </button>
        );
      })}
    </div>
  );
}

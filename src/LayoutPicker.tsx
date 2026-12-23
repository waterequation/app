import type { Kind, Layout } from './lib/types';
import { parts, shows } from './lib/layout';

/** Tick what appears on the PDF, and change its words. */
export function LayoutPicker({ kind, value, onChange }: { kind: Kind; value: Layout; onChange: (v: Layout) => void }) {
  const show = value.show ?? {}, labels = value.labels ?? {};
  const tick = (key: string, on: boolean) => {
    const next = { ...show }; delete next[key]; if (shows(kind, undefined, key) !== on) next[key] = on;
    onChange({ ...value, show: next });
  };
  const word = (key: string, text: string) => {
    const next = { ...labels }; if (text) next[key] = text; else delete next[key];
    onChange({ ...value, labels: next });
  };
  const changed = Object.keys(show).length + Object.keys(labels).length > 0;
  return (
    <div className="layout">
      <p className="muted">Tick what you want on the PDF. Type in a box to change its words.
        {changed && <> <button type="button" className="link" onClick={() => onChange({})}>Back to the usual</button></>}</p>
      <div className="parts">{parts(kind).map(([group, list]) => (
        <fieldset key={group}><legend>{group}</legend>
          {list.map((p) => (
            <div key={p.key} className={shows(kind, value, p.key) ? 'part' : 'part off'}>
              <label><input type="checkbox" checked={shows(kind, value, p.key)} disabled={p.fixed} onChange={(e) => tick(p.key, e.target.checked)} />{p.name}</label>
              {p.label && <input aria-label={`Words for ${p.name}`} placeholder={p.label} maxLength={60} value={labels[p.key] ?? ''} disabled={!shows(kind, value, p.key)} onChange={(e) => word(p.key, e.target.value)} />}
            </div>))}
        </fieldset>))}</div>
    </div>
  );
}

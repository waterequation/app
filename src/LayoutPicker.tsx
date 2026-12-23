import type { Kind, Layout } from './lib/types';
import { parts } from './lib/layout';

/** Tick what appears on the PDF, and change its words. */
export function LayoutPicker({ kind, value, onChange }: { kind: Kind; value: Layout; onChange: (v: Layout) => void }) {
  const show = value.show ?? {}, labels = value.labels ?? {};
  const tick = (key: string, on: boolean) => {
    const next = { ...show }; if (on) delete next[key]; else next[key] = false;
    onChange({ ...value, show: next });
  };
  const word = (key: string, text: string) => {
    const next = { ...labels }; if (text) next[key] = text; else delete next[key];
    onChange({ ...value, labels: next });
  };
  const changed = Object.keys(show).length + Object.keys(labels).length > 0;
  return (
    <div className="layout">
      <p className="muted">Untick anything you don’t want on the PDF. Type in a box to change its words.
        {changed && <> <button type="button" className="link" onClick={() => onChange({})}>Show everything again</button></>}</p>
      <div className="parts">{parts(kind).map(([group, list]) => (
        <fieldset key={group}><legend>{group}</legend>
          {list.map((p) => (
            <div key={p.key} className={show[p.key] === false ? 'part off' : 'part'}>
              <label><input type="checkbox" checked={show[p.key] !== false} disabled={p.fixed} onChange={(e) => tick(p.key, e.target.checked)} />{p.name}</label>
              {p.label && <input aria-label={`Words for ${p.name}`} placeholder={p.label} maxLength={60} value={labels[p.key] ?? ''} disabled={show[p.key] === false} onChange={(e) => word(p.key, e.target.value)} />}
            </div>))}
        </fieldset>))}</div>
    </div>
  );
}

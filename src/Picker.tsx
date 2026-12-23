import { useId, useRef, useState } from 'react';

export type Option = { id: string; name: string; note: string; find: string };

/** A text box that suggests saved items while typing. Any text is allowed. */
export function Picker({ value, options, onText, onPick, label, required }: { value: string; options: Option[]; onText: (v: string) => void; onPick: (id: string) => void; label?: string; required?: boolean }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const id = useId(), box = useRef<HTMLDivElement>(null);
  const words = value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = open ? options.filter((o) => words.every((w) => o.find.includes(w))).slice(0, 40) : [];
  const pick = (o: Option) => { onPick(o.id); setOpen(false); setAt(-1); };
  return (
    <div className="picker" ref={box} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) setOpen(false); }}>
      <input role="combobox" aria-expanded={found.length > 0} aria-controls={id} aria-autocomplete="list" aria-activedescendant={at >= 0 ? `${id}-${at}` : undefined} aria-label={label}
        required={required} autoComplete="off" value={value} onFocus={() => setOpen(true)} onChange={(e) => { onText(e.target.value); setOpen(true); setAt(-1); }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); if (found.length) setAt((at + (e.key === 'ArrowDown' ? 1 : found.length)) % found.length); }
          else if (e.key === 'Enter' && found[at]) { e.preventDefault(); pick(found[at]); }
        }} />
      {found.length > 0 && (
        <ul role="listbox" id={id} tabIndex={-1}>{found.map((o, i) => (
          <li key={o.id} id={`${id}-${i}`} role="option" aria-selected={i === at} ref={i === at ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
            onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}><span>{o.name}</span><small>{o.note}</small></li>))}</ul>
      )}
    </div>
  );
}

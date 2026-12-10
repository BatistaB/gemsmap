import { useEffect, useState } from 'react';
import { fmt } from '../data/stats';
import { A, useStore } from '../store/store';
import { rangePatch, type MappingRange } from '../viz/evaluate';
import { useEvaluated } from './Canvas';

const PROPERTY_LABEL: Record<string, string> = { color: 'Arrow colour', width: 'Arrow width', opacity: 'Opacity', radius: 'Node size', fill: 'Node colour' };

/**
 * Minimum and maximum of each colour / size scale (legend inspector and Data → Map data → visual).
 * `only` limits the list to one mapping.
 */
export function MappingRanges({ only }: { only?: string }) {
  const { ev } = useEvaluated();
  const compare = useStore((s) => s.view.compare);
  const ranges = ev.ranges.filter((r) => !only || r.mappingId === only);
  if (!ranges.length) return <div className="muted small">No values on the map yet: import or send a result first.</div>;
  return (
    <>
      {ranges.map((r) => <RangeEditor key={`${r.mappingId}:${compare}`} r={r} />)}
      <div className="muted small">Values beyond the range take the colour or size of its nearest end, marked ≤ / ≥ in the legend. The range is the same for every condition{compare === 'absolute' ? '' : ', and is kept apart for each comparison mode'}.</div>
    </>
  );
}

function RangeEditor({ r }: { r: MappingRange }) {
  const compare = useStore((s) => s.view.compare);
  const mapping = useStore((s) => s.mappings.find((m) => m.id === r.mappingId));
  const text = (v: number) => String(+v.toPrecision(6));
  const [lo, setLo] = useState(text(r.domain[0]));
  const [hi, setHi] = useState(text(r.domain[1]));
  const [error, setError] = useState('');
  const mid = r.center;
  const [mirror, setMirror] = useState(r.diverging && Math.abs(r.domain[0] + r.domain[1] - 2 * mid) < 1e-6 * Math.max(1, Math.abs(r.domain[1])));
  // follow changes made elsewhere (undo, new data, the other panel)
  useEffect(() => { setLo(text(r.domain[0])); setHi(text(r.domain[1])); setError(''); }, [r.domain[0], r.domain[1]]);
  if (!mapping) return null;

  const apply = (end: 'lo' | 'hi') => {
    const typed = end === 'lo' ? lo : hi;
    if (typed === text(end === 'lo' ? r.domain[0] : r.domain[1])) { setError(''); return; }
    const v = Number(typed);
    if (typed.trim() === '' || !Number.isFinite(v)) { setError('Type a number.'); return; }
    // an untouched end keeps its exact value, not the rounded text of its field
    const other = (t: string, exact: number) => (t === text(exact) ? exact : t.trim() === '' ? NaN : Number(t));
    let next: [number, number] = end === 'lo' ? [v, other(hi, r.domain[1])] : [other(lo, r.domain[0]), v];
    if (r.diverging && mirror) next = end === 'lo' ? [v, 2 * mid - v] : [2 * mid - v, v];
    if (!(next[0] < next[1])) { setError('The minimum must be smaller than the maximum.'); return; }
    if (r.diverging && !(next[0] < mid && next[1] > mid)) { setError(`This scale is centred on ${mid}: the minimum must be below ${mid} and the maximum above it.`); return; }
    if (!r.diverging && (r.property === 'width' || r.property === 'radius' || r.property === 'opacity' || r.title.startsWith('|')) && next[0] < 0) { setError('This scale shows magnitudes: the minimum cannot be negative.'); return; }
    setError('');
    A().updateMapping(mapping.id, rangePatch(mapping, compare, next));
  };
  const field = (label: string, value: string, set: (v: string) => void, end: 'lo' | 'hi') => (
    <label className="small">{label} <input className="input tiny num" type="number" step="any" value={value} aria-label={`${PROPERTY_LABEL[r.property] ?? r.property}: ${label}`}
      onChange={(e) => set(e.target.value)} onBlur={() => apply(end)} onKeyDown={(e) => { if (e.key === 'Enter') apply(end); }} /></label>
  );
  return (
    <div className="range-editor">
      <div className="small"><b>{PROPERTY_LABEL[r.property] ?? r.property}</b> <span className="muted">· {r.title}{r.unit ? ` (${r.unit})` : ''}</span></div>
      {r.editable ? (
        <div className="row gap wrap">
          {field('min', lo, setLo, 'lo')}
          {field('max', hi, setHi, 'hi')}
          {r.diverging && <label className="check small" title={`Use the same distance on both sides of ${mid}, so equal changes get equal colour strength`}><input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} /> symmetric</label>}
          {r.custom && <button className="link small" onClick={() => A().updateMapping(mapping.id, rangePatch(mapping, compare, undefined))} title="Back to the range of the data">Auto</button>}
        </div>
      ) : <div className="muted small">A percentile scale ranks the values, so it has no minimum or maximum to choose.</div>}
      <div className="muted small">Data on the map: {fmt(r.data[0])} to {fmt(r.data[1])}{r.custom ? '' : ' · automatic range'}</div>
      {error && <div className="small warn-text" role="alert">{error}</div>}
    </div>
  );
}

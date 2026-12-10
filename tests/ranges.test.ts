/**
 * Value ranges of the colour / width scales (legend inspector, Data → Map data → visual).
 *   npm test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Dataset } from '../src/data/types';
import { emptyDoc, defaultStyle } from '../src/store/project';
import { endLabels } from '../src/ui/Legend';
import { customRange, evaluate, rangePatch } from '../src/viz/evaluate';
import { THEMES } from '../src/viz/presets';
import type { CompareMode, VisualizationMapping, VisualDoc } from '../src/viz/types';

/** One arrow per flux value; condition "b" holds the same fluxes doubled. */
function setup(fluxes: number[]) {
  const doc: VisualDoc = emptyDoc();
  const ds: Dataset = { id: 'ds', name: 'Flux', kind: 'flux', target: 'reaction', visible: true, columns: ['a', 'b'], values: {}, unmatched: [], idMap: {} };
  doc.nodes = { n1: { id: 'n1', x: 0, y: 0 }, n2: { id: 'n2', x: 0, y: 100 } };
  fluxes.forEach((v, i) => {
    doc.reactions[`g${i}`] = { id: `g${i}`, reactionId: `R${i}`, sources: ['n1'], targets: ['n2'], routing: 'straight' };
    ds.values[`R${i}`] = [v, 2 * v];
  });
  const style = defaultStyle();
  const run = (m: Partial<VisualizationMapping>, active = 'a', compare: CompareMode = 'absolute') => evaluate(
    doc, [ds],
    [{ id: 'm', datasetId: 'ds', target: 'reaction', property: 'color', scale: 'linear', magnitude: true, enabled: true, ...m }],
    { activeCondition: active, compare, reference: 'a' },
    [{ id: 'a', name: 'a', color: '#000000' }, { id: 'b', name: 'b', color: '#111111' }], style, THEMES[style.preset],
  );
  const colors = (r: ReturnType<typeof run>) => fluxes.map((_, i) => r.reactions[`g${i}`].color);
  const color = (r: ReturnType<typeof run>) => { const it = r.legend.find((l) => l.kind === 'color'); assert.ok(it && it.kind === 'color'); return it; };
  return { run, colors, color };
}

test('automatic range: the largest |flux| over all conditions, nothing marked as clipped', () => {
  const { run, color } = setup([1, 3, 5]);
  const r = run({});
  assert.deepEqual(color(r).domain, [0, 10]);
  assert.deepEqual(color(r).clipped, { low: false, high: false });
  assert.deepEqual(r.ranges[0].data, [1, 10]);
  assert.equal(r.ranges[0].custom, false);
});

test('a range of 0–3: every flux above 3 has the colour of 3, and the legend says ≥ 3', () => {
  const { run, colors, color } = setup([1, 3, 5, -8]);
  const r = run({ domain: [0, 3] });
  const c = colors(r);
  assert.equal(c[2], c[1]);
  assert.equal(c[3], c[1]);
  assert.notEqual(c[0], c[1]);
  assert.deepEqual(endLabels(color(r).domain, color(r).clipped), ['0', '≥ 3']);
  assert.deepEqual(r.ranges[0].data, [1, 16], 'the real extent of the data stays available');
  // the range does not depend on the condition shown
  assert.deepEqual(color(run({ domain: [0, 3] }, 'b')).domain, [0, 3]);
});

test('a minimum above zero: everything below it has the colour of the minimum, and the legend says ≤', () => {
  const { run, colors, color } = setup([0.5, 2, 4]);
  const r = run({ domain: [2, 4] });
  const c = colors(r);
  assert.equal(c[0], c[1]);
  assert.notEqual(c[1], c[2]);
  assert.deepEqual(endLabels(color(r).domain, color(r).clipped), ['≤ 2', '≥ 4']);
});

test('signed colours: each side has its own limit and zero keeps the middle colour', () => {
  const { run, colors, color } = setup([-20, -10, 3, 9]);
  const r = run({ magnitude: false, domain: [-10, 3] });
  const c = colors(r);
  assert.equal(c[0], c[1]);
  assert.equal(c[3], c[2]);
  assert.notEqual(c[1], c[2]);
  assert.deepEqual(color(r).domain, [-10, 3]);
  assert.equal(color(r).center, 0);
  // same colours as a symmetric scale reaching its ends
  assert.equal(c[2], colors(run({ magnitude: false, domain: [-3, 3] }))[2]);
});

test('a signed range reused on a magnitude scale starts at zero', () => {
  const { run, color } = setup([1, 5]);
  assert.deepEqual(color(run({ magnitude: true, domain: [-3, 3] })).domain, [0, 3]);
});

test('widths saturate in the same way', () => {
  const { run } = setup([1, 3, 5]);
  const r = run({ property: 'width', domain: [0, 3] });
  assert.equal(r.reactions.g2.width, r.reactions.g1.width);
  assert.ok(r.reactions.g0.width < r.reactions.g1.width);
});

test('comparison modes keep their own range', () => {
  const { run, color } = setup([1, 3, 5]);
  const m = { domain: [0, 3] as [number, number] };
  assert.deepEqual(color(run(m, 'b', 'difference')).domain, [-5, 5], 'a flux range never clips Δ flux');
  const patch = rangePatch({ id: 'm' } as VisualizationMapping, 'difference', [-2, 2]);
  const r = run({ ...m, ...patch }, 'b', 'difference');
  assert.deepEqual(color(r).domain, [-2, 2]);
  assert.deepEqual(color(run({ ...m, ...patch }, 'b')).domain, [0, 3]);
});

test('fold change: the range is given in the legend units, centred on 1', () => {
  const { run, color } = setup([1, 3]);
  const it = color(run({ compareDomains: { foldchange: [0.5, 2] } }, 'b', 'foldchange'));
  assert.deepEqual(it.domain, [0.5, 2]);
  assert.equal(it.center, 1);
});

test('invalid ranges fall back to automatic', () => {
  const m = { domain: [3, 3] } as unknown as VisualizationMapping;
  assert.equal(customRange(m, 'absolute'), undefined);
  assert.equal(customRange({ domain: [5, 1] } as unknown as VisualizationMapping, 'absolute'), undefined);
});

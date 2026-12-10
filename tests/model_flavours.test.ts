/**
 * COBRA JSON is written by many tools, not only COBRApy: enzyme-constrained splitters (ecGEM/GECKO),
 * thermodynamic ones (pyTFA) and MATLAB exports all take liberties with the field types. A pyTFA
 * model, for instance, writes an object per compartment ({symbol, name, pH, ionicStr, membranePot})
 * where COBRApy writes a plain name — which used to crash the mapping panel (.toLowerCase of an
 * object) and the COBRAGUI inspector (an object rendered as a React child).
 *
 * The importer therefore never trusts a field's type: names stay text, bounds stay finite numbers.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCobraJson } from '../src/model/importers';
import { buildCompartmentRegistry, compartmentText, modelContext } from '../src/templates/mapping/compartments';

/** A COBRApy-shaped model; `over` replaces fields with what another tool would write there. */
const model = (over: Record<string, unknown> = {}) => JSON.stringify({
  id: 'mini',
  name: 'mini model',
  version: '1',
  compartments: { c: 'cytosol', e: 'extracellular', m: 'mitochondria' },
  metabolites: [
    { id: 'pyr_c', name: 'pyruvate', compartment: 'c', formula: 'C3H3O3', charge: -1 },
    { id: 'pyr_m', name: 'pyruvate', compartment: 'm', formula: 'C3H3O3', charge: -1 },
    { id: 'glc_e', name: 'glucose', compartment: 'e', formula: 'C6H12O6', charge: 0 },
  ],
  reactions: [
    { id: 'PYRt2m', name: 'pyruvate transport', metabolites: { pyr_c: -1, pyr_m: 1 }, lower_bound: -1000, upper_bound: 1000, subsystem: 'Transport', gene_reaction_rule: 'g1' },
    { id: 'EX_glc_e', name: 'glucose exchange', metabolites: { glc_e: -1 }, lower_bound: -10, upper_bound: 1000, subsystem: 'Exchange', gene_reaction_rule: '' },
  ],
  genes: [{ id: 'g1', name: 'gene one' }],
  ...over,
});

test('COBRApy JSON: names, bounds and compartments read as written', () => {
  const m = parseCobraJson(model());
  assert.equal(m.metabolites.pyr_c.name, 'pyruvate');
  assert.equal(m.compartments.c, 'cytosol');
  assert.equal(m.reactions.EX_glc_e.lowerBound, -10);
  assert.equal(m.reactions.PYRt2m.subsystem, 'Transport');
});

test('pyTFA JSON: a compartment written as an object keeps its name as text', () => {
  const m = parseCobraJson(model({
    compartments: {
      c: { symbol: 'c', name: 'cytosol', pH: 7.2, ionicStr: 0.25, c_min: 1e-7, c_max: 0.01, membranePot: { c: 0, e: 150 } },
      e: { symbol: 'e', name: 'extracellular', pH: 6.0, membranePot: { c: -150, e: 0 } },
      m: { symbol: 'm', name: '', pH: 7.5 },
    },
  }));
  for (const v of Object.values(m.compartments)) assert.equal(typeof v, 'string', 'every compartment name is text');
  assert.equal(m.compartments.c, 'cytosol');
  assert.equal(m.compartments.e, 'extracellular');
  // no name in the file: the usual name of that compartment id stands in, so it is never "[object Object]"
  assert.equal(m.compartments.m, 'mitochondria');
});

test('pyTFA JSON: compartments still classify, and classifying never throws on an object', () => {
  const m = parseCobraJson(model({
    compartments: { c: { symbol: 'c', name: 'c', pH: 7.2 }, e: { symbol: 'e', name: 'e' }, m: { symbol: 'm', name: 'm' } },
  }));
  const reg = buildCompartmentRegistry(m);
  assert.equal(reg.get('c')?.canonical, 'CYTOSOL');
  assert.equal(reg.get('e')?.canonical, 'EXTRACELLULAR');
  assert.equal(reg.get('m')?.canonical, 'MITOCHONDRION');
  assert.equal(modelContext(reg, m).kind, 'eukaryote-like');
});

test('compartmentText takes the name, the symbol, or nothing — never an object', () => {
  assert.equal(compartmentText('cytosol'), 'cytosol');
  assert.equal(compartmentText({ symbol: 'c', name: 'cytosol', pH: 7.2 }), 'cytosol');
  assert.equal(compartmentText({ symbol: 'c', pH: 7.2 }), 'c');
  assert.equal(compartmentText({ pH: 7.2 }), '');
  assert.equal(compartmentText(undefined), '');
  assert.equal(compartmentText(null), '');
});

test('ecGEM / MATLAB JSON: list and numeric fields where text is expected', () => {
  const m = parseCobraJson(model({
    reactions: [
      // a MATLAB export can write subsystem as a cell array, and bounds as strings
      { id: 'PYRt2m_REV', name: 'pyruvate transport (reverse)', metabolites: { pyr_m: -1, pyr_c: 1 }, lower_bound: '0', upper_bound: '1000', subsystem: ['Transport', 'Mitochondrial'], gene_reaction_rule: 'g1' },
      // an arm/enzyme reaction of an ecGEM, with no name and no subsystem at all
      { id: 'arm_PYRt2m', metabolites: { pyr_c: -1 }, lower_bound: 0, upper_bound: 1000 },
    ],
    genes: [{ id: 'g1', name: 123 }],
  }));
  const r = m.reactions.PYRt2m_REV;
  assert.equal(r.subsystem, 'Transport; Mitochondrial');
  assert.equal(r.lowerBound, 0);
  assert.equal(r.upperBound, 1000);
  // a reaction with no name falls back to its id, so the table always has something to show
  assert.equal(m.reactions.arm_PYRt2m.name, 'arm_PYRt2m');
  assert.equal(m.genes.g1.name, '123');
});

test('bounds that are not numbers fall back to the COBRA defaults instead of NaN', () => {
  const m = parseCobraJson(model({
    reactions: [{ id: 'R1', name: 'r', metabolites: { pyr_c: -1 }, lower_bound: null, upper_bound: 'inf' }],
  }));
  assert.equal(m.reactions.R1.lowerBound, -1000);
  assert.equal(m.reactions.R1.upperBound, 1000);
  assert.ok(Number.isFinite(m.reactions.R1.lowerBound) && Number.isFinite(m.reactions.R1.upperBound));
});

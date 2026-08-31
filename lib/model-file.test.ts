import assert from 'node:assert/strict';
import test from 'node:test';

import { analyzeDiaphragm } from './diaphragm.ts';
import {
  buildWallForceCsv,
  exampleModels,
  MODEL_FILE_SCHEMA,
  MODEL_FILE_VERSION,
  parseModelFile,
  serializeModelFile,
} from './model-file.ts';

test('round-trips the complete versioned model state', () => {
  const state = exampleModels[2].state;
  const json = serializeModelFile(state, '2026-08-30T12:00:00.000Z');
  const parsed = parseModelFile(json);
  assert.equal(parsed.schema, MODEL_FILE_SCHEMA);
  assert.equal(parsed.version, MODEL_FILE_VERSION);
  assert.equal(parsed.savedAt, '2026-08-30T12:00:00.000Z');
  assert.deepEqual(parsed.model, state.model);
  assert.equal(parsed.appliedForce, state.appliedForce);
  assert.equal(parsed.direction, state.direction);
  assert.equal(parsed.accidentalMode, state.accidentalMode);
  assert.equal(parsed.accidentalDistance, state.accidentalDistance);
  assert.equal(parsed.accidentalPercent, state.accidentalPercent);
  assert.equal(parsed.caseMode, state.caseMode);
});

test('rejects malformed, unsupported, and unstable model files', () => {
  assert.throws(() => parseModelFile('{broken'), /not valid JSON/i);
  assert.throws(
    () =>
      parseModelFile(
        JSON.stringify({ schema: MODEL_FILE_SCHEMA, version: 99 }),
      ),
    /unsupported model-file version/i,
  );

  const valid = JSON.parse(serializeModelFile(exampleModels[0].state));
  valid.model.elements = valid.model.elements.filter(
    (element: { axis: { x: number } }) => element.axis.x === 1,
  );
  assert.throws(() => parseModelFile(JSON.stringify(valid)), /unstable/i);
});

test('all benchmark examples are stable and close equilibrium', () => {
  assert.deepEqual(
    exampleModels.map((example) => example.id),
    ['symmetric', 'eccentric', 'multi-wall'],
  );
  for (const example of exampleModels) {
    const result = analyzeDiaphragm(
      example.state.model,
      example.state.direction,
      example.state.appliedForce,
    );
    assert.ok(
      result.equilibrium.passes,
      `${example.name} should close equilibrium`,
    );
  }
});

test('exports a complete CSV schedule and escapes wall names', () => {
  const state = structuredClone(exampleModels[0].state);
  state.model.elements[0].name = 'Wall, “South”';
  const negative = analyzeDiaphragm(
    state.model,
    state.direction,
    state.appliedForce,
    -3,
  );
  const positive = analyzeDiaphragm(
    state.model,
    state.direction,
    state.appliedForce,
    3,
  );
  const csv = buildWallForceCsv(negative, positive);
  assert.match(csv, /Relative Stiffness/);
  assert.match(csv, /Accidental Negative/);
  assert.match(csv, /Governing Absolute/);
  assert.match(csv, /"Wall, “South”"/);
  assert.equal(
    csv.trim().split('\r\n').length,
    state.model.elements.length + 1,
  );
});

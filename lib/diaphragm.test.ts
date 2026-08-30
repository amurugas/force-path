import assert from 'node:assert/strict';
import test from 'node:test';

import {
  analyzeDiaphragm,
  asymmetricPreset,
  centerOfStiffness,
  type DiaphragmModel,
} from './diaphragm.ts';

test('finds the weighted center of stiffness for orthogonal walls', () => {
  const center = centerOfStiffness(asymmetricPreset.elements);
  assert.ok(Math.abs(center.x - 40) < 1e-9);
  assert.ok(Math.abs(center.y - 29.043478260869566) < 1e-9);
});

test('recovers applied force and moment to numerical tolerance', () => {
  const result = analyzeDiaphragm(asymmetricPreset, 'X', 100, 1);
  assert.ok(result.residual < 1e-8);
  assert.ok(Math.abs(result.recovered.fx - result.applied.fx) < 1e-8);
  assert.ok(Math.abs(result.recovered.mz - result.applied.mz) < 1e-8);
});

test('direct load through the center of stiffness produces no torsional contribution', () => {
  const center = centerOfStiffness(asymmetricPreset.elements);
  const centeredModel: DiaphragmModel = { ...asymmetricPreset, massCenter: center };
  const result = analyzeDiaphragm(centeredModel, 'X', 100, 0);
  for (const element of result.elements) {
    assert.ok(Math.abs(element.inherentTorsion) < 1e-9);
    assert.ok(Math.abs(element.accidentalTorsion) < 1e-9);
  }
});

test('reports an unstable layout instead of returning plausible forces', () => {
  const unstable: DiaphragmModel = {
    width: 100,
    height: 60,
    massCenter: { x: 50, y: 30 },
    elements: asymmetricPreset.elements.filter((element) => element.axis.x === 1),
  };
  assert.throws(() => analyzeDiaphragm(unstable, 'X', 100, 0), /unstable|unique center/i);
});

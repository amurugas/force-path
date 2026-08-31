import assert from 'node:assert/strict';
import test from 'node:test';

import {
  analyzeDiaphragm,
  asymmetricPreset,
  centerOfRigidity,
  EQUILIBRIUM_ABSOLUTE_TOLERANCE,
  EQUILIBRIUM_RELATIVE_TOLERANCE,
  validateDiaphragmModel,
  type DiaphragmModel,
  type Point,
  type ResistingElement,
} from './diaphragm.ts';

const NUMERIC_TOLERANCE = 1e-8;

function wall(
  id: string,
  direction: 'X' | 'Y',
  coordinate: number,
  stiffness = 1,
): ResistingElement {
  const point: Point =
    direction === 'X' ? { x: 50, y: coordinate } : { x: coordinate, y: 30 };
  return {
    id,
    name: id,
    point,
    axis: direction === 'X' ? { x: 1, y: 0 } : { x: 0, y: 1 },
    stiffness,
    segment: { start: point, end: point },
  };
}

function model(
  elements: ResistingElement[],
  massCenter: Point = { x: 50, y: 30 },
): DiaphragmModel {
  return { width: 100, height: 60, massCenter, elements };
}

function resultFor(result: ReturnType<typeof analyzeDiaphragm>, id: string) {
  const element = result.elements.find((candidate) => candidate.id === id);
  assert.ok(element, `Expected result for ${id}`);
  return element;
}

test('finds the weighted center of rigidity for orthogonal walls', () => {
  const center = centerOfRigidity(asymmetricPreset.elements);
  assert.ok(Math.abs(center.x - 40) < NUMERIC_TOLERANCE);
  assert.ok(Math.abs(center.y - 29.043478260869566) < NUMERIC_TOLERANCE);
});

test('symmetric layout has zero inherent torsion', () => {
  const symmetric = model([
    wall('x-south', 'X', 10),
    wall('x-north', 'X', 50),
    wall('y-center', 'Y', 50),
  ]);
  const result = analyzeDiaphragm(symmetric, 'X', 100);
  assert.ok(Math.abs(result.inherentEccentricity) < NUMERIC_TOLERANCE);
  for (const element of result.elements) {
    assert.ok(Math.abs(element.inherentTorsion) < NUMERIC_TOLERANCE);
  }
});

test('hand-checkable two-wall direct distribution splits force equally', () => {
  const directModel = model([
    wall('x-south', 'X', 10),
    wall('x-north', 'X', 50),
    wall('y-center', 'Y', 50),
  ]);
  const result = analyzeDiaphragm(directModel, 'X', 120);
  assert.ok(
    Math.abs(resultFor(result, 'x-south').direct - 60) < NUMERIC_TOLERANCE,
  );
  assert.ok(
    Math.abs(resultFor(result, 'x-north').direct - 60) < NUMERIC_TOLERANCE,
  );
  assert.ok(Math.abs(resultFor(result, 'y-center').direct) < NUMERIC_TOLERANCE);
});

test('unequal wall stiffness distributes direct force in stiffness proportion', () => {
  const unequal = model(
    [
      wall('x-light', 'X', 0, 1),
      wall('x-stiff', 'X', 40, 3),
      wall('y-center', 'Y', 50),
    ],
    { x: 50, y: 30 },
  );
  const result = analyzeDiaphragm(unequal, 'X', 100);
  assert.ok(Math.abs(result.centerOfRigidity.y - 30) < NUMERIC_TOLERANCE);
  assert.ok(
    Math.abs(resultFor(result, 'x-light').direct - 25) < NUMERIC_TOLERANCE,
  );
  assert.ok(
    Math.abs(resultFor(result, 'x-stiff').direct - 75) < NUMERIC_TOLERANCE,
  );
});

test('supports three or more walls in each direction', () => {
  const multiWall = model([
    wall('x1', 'X', 5, 1),
    wall('x2', 'X', 25, 2),
    wall('x3', 'X', 55, 1.5),
    wall('y1', 'Y', 5, 1),
    wall('y2', 'Y', 45, 1.2),
    wall('y3', 'Y', 95, 2),
  ]);
  const xResult = analyzeDiaphragm(multiWall, 'X', 135, 3);
  const yResult = analyzeDiaphragm(multiWall, 'Y', 90, -4);
  assert.equal(xResult.elements.length, 6);
  assert.equal(yResult.elements.length, 6);
  assert.ok(xResult.equilibrium.passes);
  assert.ok(yResult.equilibrium.passes);
});

test('eccentric COM produces hand-checkable torsional forces', () => {
  const eccentric = model(
    [
      wall('x-south', 'X', 10),
      wall('x-north', 'X', 50),
      wall('y-center', 'Y', 50),
    ],
    { x: 50, y: 40 },
  );
  const result = analyzeDiaphragm(eccentric, 'X', 100);
  assert.ok(Math.abs(result.inherentEccentricity - 10) < NUMERIC_TOLERANCE);
  assert.ok(
    Math.abs(resultFor(result, 'x-south').inherentTorsion + 25) <
      NUMERIC_TOLERANCE,
  );
  assert.ok(
    Math.abs(resultFor(result, 'x-north').inherentTorsion - 25) <
      NUMERIC_TOLERANCE,
  );
  assert.ok(
    Math.abs(resultFor(result, 'x-south').total - 25) < NUMERIC_TOLERANCE,
  );
  assert.ok(
    Math.abs(resultFor(result, 'x-north').total - 75) < NUMERIC_TOLERANCE,
  );
});

test('X- and Y-direction cases recover their respective applied forces', () => {
  const xResult = analyzeDiaphragm(asymmetricPreset, 'X', 100);
  const yResult = analyzeDiaphragm(asymmetricPreset, 'Y', 80);
  assert.ok(Math.abs(xResult.recovered.fx - 100) < NUMERIC_TOLERANCE);
  assert.ok(Math.abs(xResult.recovered.fy) < NUMERIC_TOLERANCE);
  assert.ok(Math.abs(yResult.recovered.fy - 80) < NUMERIC_TOLERANCE);
  assert.ok(Math.abs(yResult.recovered.fx) < NUMERIC_TOLERANCE);
});

test('positive and negative accidental eccentricity reverse accidental torsion', () => {
  const positive = analyzeDiaphragm(asymmetricPreset, 'X', 100, 4);
  const negative = analyzeDiaphragm(asymmetricPreset, 'X', 100, -4);
  for (const positiveElement of positive.elements) {
    const negativeElement = resultFor(negative, positiveElement.id);
    assert.ok(
      Math.abs(
        positiveElement.accidentalTorsion + negativeElement.accidentalTorsion,
      ) < NUMERIC_TOLERANCE,
    );
  }
});

test('uniform stiffness scaling leaves force distribution unchanged', () => {
  const original = analyzeDiaphragm(asymmetricPreset, 'X', 100, 4);
  const scaled = analyzeDiaphragm(
    {
      ...asymmetricPreset,
      elements: asymmetricPreset.elements.map((element) => ({
        ...element,
        stiffness: element.stiffness * 25,
      })),
    },
    'X',
    100,
    4,
  );
  for (const originalElement of original.elements) {
    assert.ok(
      Math.abs(
        originalElement.total - resultFor(scaled, originalElement.id).total,
      ) < NUMERIC_TOLERANCE,
    );
  }
});

test('applied and recovered force and moment pass documented tolerances', () => {
  const result = analyzeDiaphragm(asymmetricPreset, 'Y', 137, -6);
  assert.equal(EQUILIBRIUM_RELATIVE_TOLERANCE, 1e-9);
  assert.equal(EQUILIBRIUM_ABSOLUTE_TOLERANCE, 1e-8);
  assert.ok(result.equilibrium.fx.passes);
  assert.ok(result.equilibrium.fy.passes);
  assert.ok(result.equilibrium.mz.passes);
  assert.ok(result.equilibrium.passes);
});

test('rejects missing, invalid, and singular resisting-element arrangements', () => {
  assert.match(validateDiaphragmModel(model([]))[0].message, /add resisting/i);

  const invalidStiffness = model([
    wall('x1', 'X', 10, 0),
    wall('x2', 'X', 50),
    wall('y1', 'Y', 50),
  ]);
  assert.ok(
    validateDiaphragmModel(invalidStiffness).some(
      (issue) => issue.code === 'stiffness',
    ),
  );
  assert.throws(
    () => analyzeDiaphragm(invalidStiffness, 'X', 100),
    /stiffness/i,
  );

  const singular = model([wall('x1', 'X', 10), wall('x2', 'X', 50)]);
  assert.ok(
    validateDiaphragmModel(singular).some((issue) => issue.code === 'unstable'),
  );
  assert.throws(() => analyzeDiaphragm(singular, 'X', 100), /unstable/i);

  assert.throws(
    () => analyzeDiaphragm(asymmetricPreset, 'X', Number.NaN),
    /applied inertial force/i,
  );
});

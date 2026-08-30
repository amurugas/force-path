export type Point = { x: number; y: number };

export type ResistingElement = {
  id: string;
  name: string;
  point: Point;
  axis: Point;
  stiffness: number;
  segment: { start: Point; end: Point };
};

export type DiaphragmModel = {
  width: number;
  height: number;
  massCenter: Point;
  elements: ResistingElement[];
};

export type Direction = 'X' | 'Y';

export type ElementResult = {
  id: string;
  name: string;
  direct: number;
  inherentTorsion: number;
  accidentalTorsion: number;
  total: number;
};

export type AnalysisResult = {
  centerOfStiffness: Point;
  displacement: { ux: number; uy: number; theta: number };
  elements: ElementResult[];
  applied: { fx: number; fy: number; mz: number };
  recovered: { fx: number; fy: number; mz: number };
  residual: number;
  inherentEccentricity: number;
  accidentalEccentricity: number;
};

type Vector3 = [number, number, number];
type Matrix3 = [Vector3, Vector3, Vector3];

const EPSILON = 1e-10;

function normalize(point: Point): Point {
  const length = Math.hypot(point.x, point.y);
  if (length < EPSILON) throw new Error('Element axis cannot be zero length.');
  return { x: point.x / length, y: point.y / length };
}

function addMatrixContribution(matrix: Matrix3, row: Vector3, k: number) {
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      matrix[i][j] += k * row[i] * row[j];
    }
  }
}

function compatibilityRow(element: ResistingElement): Vector3 {
  const axis = normalize(element.axis);
  return [
    axis.x,
    axis.y,
    -axis.x * element.point.y + axis.y * element.point.x,
  ];
}

function assembleStiffness(elements: ResistingElement[]): Matrix3 {
  const matrix: Matrix3 = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];

  for (const element of elements) {
    if (!Number.isFinite(element.stiffness) || element.stiffness <= 0) {
      throw new Error(`${element.name} must have a positive stiffness.`);
    }
    addMatrixContribution(matrix, compatibilityRow(element), element.stiffness);
  }

  return matrix;
}

function solve3(matrix: Matrix3, vector: Vector3): Vector3 {
  const augmented = matrix.map((row, index) => [
    ...row,
    vector[index],
  ]) as number[][];

  for (let column = 0; column < 3; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < 3; row += 1) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) {
        pivot = row;
      }
    }

    if (Math.abs(augmented[pivot][column]) < EPSILON) {
      throw new Error('The resisting-element layout is unstable for this rigid-body model.');
    }

    [augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];
    const divisor = augmented[column][column];
    for (let j = column; j < 4; j += 1) augmented[column][j] /= divisor;

    for (let row = 0; row < 3; row += 1) {
      if (row === column) continue;
      const factor = augmented[row][column];
      for (let j = column; j < 4; j += 1) {
        augmented[row][j] -= factor * augmented[column][j];
      }
    }
  }

  return [augmented[0][3], augmented[1][3], augmented[2][3]];
}

function solve2(
  a11: number,
  a12: number,
  a22: number,
  b1: number,
  b2: number,
): [number, number] {
  const determinant = a11 * a22 - a12 * a12;
  if (Math.abs(determinant) < EPSILON) {
    throw new Error('The model has no unique center of stiffness.');
  }
  return [
    (b1 * a22 - a12 * b2) / determinant,
    (a11 * b2 - a12 * b1) / determinant,
  ];
}

export function centerOfStiffness(elements: ResistingElement[]): Point {
  const matrix = assembleStiffness(elements);
  const [shiftX, shiftY] = solve2(
    matrix[0][0],
    matrix[0][1],
    matrix[1][1],
    -matrix[0][2],
    -matrix[1][2],
  );

  return { x: -shiftY, y: shiftX };
}

function elementForces(
  elements: ResistingElement[],
  matrix: Matrix3,
  load: Vector3,
): number[] {
  const displacement = solve3(matrix, load);
  return elements.map((element) => {
    const row = compatibilityRow(element);
    return (
      element.stiffness *
      (row[0] * displacement[0] + row[1] * displacement[1] + row[2] * displacement[2])
    );
  });
}

function cross(point: Point, force: Point) {
  return point.x * force.y - point.y * force.x;
}

export function analyzeDiaphragm(
  model: DiaphragmModel,
  direction: Direction,
  forceMagnitude: number,
  accidentalSign: -1 | 0 | 1,
  accidentalPercent = 0.05,
): AnalysisResult {
  const matrix = assembleStiffness(model.elements);
  const center = centerOfStiffness(model.elements);
  const force = direction === 'X'
    ? { x: forceMagnitude, y: 0 }
    : { x: 0, y: forceMagnitude };
  const accidentalDistance =
    accidentalSign * accidentalPercent * (direction === 'X' ? model.height : model.width);
  const accidentalVector = direction === 'X'
    ? { x: 0, y: accidentalDistance }
    : { x: accidentalDistance, y: 0 };
  const shiftedMassCenter = {
    x: model.massCenter.x + accidentalVector.x,
    y: model.massCenter.y + accidentalVector.y,
  };

  const directMoment = cross(center, force);
  const massMoment = cross(model.massCenter, force);
  const totalMoment = cross(shiftedMassCenter, force);
  const directLoad: Vector3 = [force.x, force.y, directMoment];
  const inherentLoad: Vector3 = [0, 0, massMoment - directMoment];
  const accidentalLoad: Vector3 = [0, 0, totalMoment - massMoment];
  const totalLoad: Vector3 = [force.x, force.y, totalMoment];

  const direct = elementForces(model.elements, matrix, directLoad);
  const inherent = elementForces(model.elements, matrix, inherentLoad);
  const accidental = elementForces(model.elements, matrix, accidentalLoad);
  const displacement = solve3(matrix, totalLoad);

  const results = model.elements.map((element, index) => ({
    id: element.id,
    name: element.name,
    direct: direct[index],
    inherentTorsion: inherent[index],
    accidentalTorsion: accidental[index],
    total: direct[index] + inherent[index] + accidental[index],
  }));

  const recovered = results.reduce(
    (sum, result, index) => {
      const axis = normalize(model.elements[index].axis);
      const forceX = result.total * axis.x;
      const forceY = result.total * axis.y;
      sum.fx += forceX;
      sum.fy += forceY;
      sum.mz += cross(model.elements[index].point, { x: forceX, y: forceY });
      return sum;
    },
    { fx: 0, fy: 0, mz: 0 },
  );

  const residual = Math.max(
    Math.abs(recovered.fx - totalLoad[0]),
    Math.abs(recovered.fy - totalLoad[1]),
    Math.abs(recovered.mz - totalLoad[2]) / Math.max(model.width, model.height, 1),
  );

  const inherentEccentricity = direction === 'X'
    ? model.massCenter.y - center.y
    : model.massCenter.x - center.x;

  return {
    centerOfStiffness: center,
    displacement: { ux: displacement[0], uy: displacement[1], theta: displacement[2] },
    elements: results,
    applied: { fx: totalLoad[0], fy: totalLoad[1], mz: totalLoad[2] },
    recovered,
    residual,
    inherentEccentricity,
    accidentalEccentricity: accidentalDistance,
  };
}

export const asymmetricPreset: DiaphragmModel = {
  width: 120,
  height: 80,
  massCenter: { x: 60, y: 40 },
  elements: [
    {
      id: 'w1',
      name: 'W1 · North',
      point: { x: 28, y: 68 },
      axis: { x: 1, y: 0 },
      stiffness: 1.4,
      segment: { start: { x: 16, y: 68 }, end: { x: 40, y: 68 } },
    },
    {
      id: 'w2',
      name: 'W2 · South',
      point: { x: 84, y: 12 },
      axis: { x: 1, y: 0 },
      stiffness: 3.2,
      segment: { start: { x: 72, y: 12 }, end: { x: 96, y: 12 } },
    },
    {
      id: 'w3',
      name: 'W3 · West',
      point: { x: 16, y: 42 },
      axis: { x: 0, y: 1 },
      stiffness: 2.4,
      segment: { start: { x: 16, y: 28 }, end: { x: 16, y: 56 } },
    },
    {
      id: 'w4',
      name: 'W4 · East',
      point: { x: 104, y: 52 },
      axis: { x: 0, y: 1 },
      stiffness: 0.9,
      segment: { start: { x: 104, y: 40 }, end: { x: 104, y: 64 } },
    },
  ],
};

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
  direction: Direction;
  relativeStiffness: number;
  direct: number;
  inherentTorsion: number;
  accidentalTorsion: number;
  total: number;
};

export type EquilibriumComponent = {
  applied: number;
  recovered: number;
  residual: number;
  tolerance: number;
  passes: boolean;
};

export type AnalysisResult = {
  centerOfRigidity: Point;
  elements: ElementResult[];
  applied: { fx: number; fy: number; mz: number };
  recovered: { fx: number; fy: number; mz: number };
  equilibrium: {
    fx: EquilibriumComponent;
    fy: EquilibriumComponent;
    mz: EquilibriumComponent;
    passes: boolean;
  };
  inherentEccentricity: number;
  accidentalEccentricity: number;
};

export type ValidationIssue = {
  code:
    | 'dimensions'
    | 'mass-center'
    | 'element'
    | 'stiffness'
    | 'duplicate-id'
    | 'unstable';
  message: string;
  elementId?: string;
};

type Vector3 = [number, number, number];
type Matrix3 = [Vector3, Vector3, Vector3];

const MATRIX_EPSILON = 1e-10;
export const EQUILIBRIUM_RELATIVE_TOLERANCE = 1e-9;
export const EQUILIBRIUM_ABSOLUTE_TOLERANCE = 1e-8;

function normalize(point: Point): Point {
  const length = Math.hypot(point.x, point.y);
  if (!Number.isFinite(length) || length < MATRIX_EPSILON) {
    throw new Error('Element axis must contain a finite, non-zero direction.');
  }
  return { x: point.x / length, y: point.y / length };
}

function addMatrixContribution(
  matrix: Matrix3,
  row: Vector3,
  stiffness: number,
) {
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      matrix[i][j] += stiffness * row[i] * row[j];
    }
  }
}

function compatibilityRow(element: ResistingElement): Vector3 {
  const axis = normalize(element.axis);
  return [axis.x, axis.y, -axis.x * element.point.y + axis.y * element.point.x];
}

function assembleStiffness(elements: ResistingElement[]): Matrix3 {
  const matrix: Matrix3 = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const element of elements) {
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
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column]))
        pivot = row;
    }
    if (Math.abs(augmented[pivot][column]) < MATRIX_EPSILON) {
      throw new Error(
        'The resisting-element layout is unstable for the rigid-diaphragm model.',
      );
    }

    [augmented[column], augmented[pivot]] = [
      augmented[pivot],
      augmented[column],
    ];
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
  if (Math.abs(determinant) < MATRIX_EPSILON) {
    throw new Error('The model has no unique center of rigidity.');
  }
  return [
    (b1 * a22 - a12 * b2) / determinant,
    (a11 * b2 - a12 * b1) / determinant,
  ];
}

function basicValidationIssues(model: DiaphragmModel): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (
    !Number.isFinite(model.width) ||
    !Number.isFinite(model.height) ||
    model.width <= 0 ||
    model.height <= 0
  ) {
    issues.push({
      code: 'dimensions',
      message:
        'Diaphragm width and depth must be finite and greater than zero.',
    });
  }
  if (
    !Number.isFinite(model.massCenter.x) ||
    !Number.isFinite(model.massCenter.y)
  ) {
    issues.push({
      code: 'mass-center',
      message: 'COM coordinates must be finite numbers.',
    });
  }
  if (model.elements.length === 0) {
    issues.push({
      code: 'unstable',
      message: 'Add resisting elements before running the analysis.',
    });
  }

  const ids = new Set<string>();
  for (const element of model.elements) {
    if (!element.id || ids.has(element.id)) {
      issues.push({
        code: 'duplicate-id',
        elementId: element.id,
        message: element.id
          ? `Resisting-element ID “${element.id}” is duplicated.`
          : 'Every resisting element needs a stable ID.',
      });
    }
    ids.add(element.id);

    if (!element.name.trim()) {
      issues.push({
        code: 'element',
        elementId: element.id,
        message: 'Every resisting element needs a name.',
      });
    }
    if (
      !Number.isFinite(element.point.x) ||
      !Number.isFinite(element.point.y) ||
      !Number.isFinite(element.axis.x) ||
      !Number.isFinite(element.axis.y) ||
      Math.hypot(element.axis.x, element.axis.y) < MATRIX_EPSILON
    ) {
      issues.push({
        code: 'element',
        elementId: element.id,
        message: `${element.name || 'A resisting element'} has an invalid location or direction.`,
      });
    }
    if (!Number.isFinite(element.stiffness) || element.stiffness <= 0) {
      issues.push({
        code: 'stiffness',
        elementId: element.id,
        message: `${element.name || 'A resisting element'} needs a finite relative stiffness greater than zero.`,
      });
    }
  }

  return issues;
}

export function validateDiaphragmModel(
  model: DiaphragmModel,
): ValidationIssue[] {
  const issues = basicValidationIssues(model);
  if (issues.length > 0) return issues;

  try {
    solve3(assembleStiffness(model.elements), [0, 0, 0]);
  } catch (error) {
    issues.push({
      code: 'unstable',
      message:
        error instanceof Error
          ? error.message
          : 'The resisting-element layout is unstable.',
    });
  }
  return issues;
}

function assertValidModel(model: DiaphragmModel) {
  const issues = validateDiaphragmModel(model);
  if (issues.length > 0)
    throw new Error(issues.map((issue) => issue.message).join(' '));
}

export function centerOfRigidity(elements: ResistingElement[]): Point {
  const provisionalModel: DiaphragmModel = {
    width: 1,
    height: 1,
    massCenter: { x: 0, y: 0 },
    elements,
  };
  const issues = basicValidationIssues(provisionalModel);
  if (issues.length > 0)
    throw new Error(issues.map((issue) => issue.message).join(' '));

  const matrix = assembleStiffness(elements);
  solve3(matrix, [0, 0, 0]);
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
  const response = solve3(matrix, load);
  return elements.map((element) => {
    const row = compatibilityRow(element);
    return (
      element.stiffness *
      (row[0] * response[0] + row[1] * response[1] + row[2] * response[2])
    );
  });
}

function cross(point: Point, force: Point) {
  return point.x * force.y - point.y * force.x;
}

function equilibriumComponent(
  applied: number,
  recovered: number,
  scale: number,
): EquilibriumComponent {
  const residual = recovered - applied;
  const tolerance = Math.max(
    EQUILIBRIUM_ABSOLUTE_TOLERANCE,
    Math.abs(scale) * EQUILIBRIUM_RELATIVE_TOLERANCE,
  );
  return {
    applied,
    recovered,
    residual,
    tolerance,
    passes: Math.abs(residual) <= tolerance,
  };
}

/**
 * Sign convention:
 * - Global +X is right, +Y is up in plan, and +Mz is counterclockwise.
 * - A positive accidental eccentricity shifts the COM in +Y for X loading and +X for Y loading.
 * - Element force is positive along the element's axis vector.
 */
export function analyzeDiaphragm(
  model: DiaphragmModel,
  direction: Direction,
  appliedForce: number,
  accidentalDistance = 0,
): AnalysisResult {
  assertValidModel(model);
  if (!Number.isFinite(appliedForce) || appliedForce <= 0) {
    throw new Error(
      'Applied inertial force must be a finite number greater than zero.',
    );
  }
  if (!Number.isFinite(accidentalDistance)) {
    throw new Error('Accidental eccentricity must be a finite distance.');
  }

  const matrix = assembleStiffness(model.elements);
  const center = centerOfRigidity(model.elements);
  const force =
    direction === 'X' ? { x: appliedForce, y: 0 } : { x: 0, y: appliedForce };
  const accidentalVector =
    direction === 'X'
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

  const results = model.elements.map((element, index) => {
    const axis = normalize(element.axis);
    return {
      id: element.id,
      name: element.name,
      direction:
        Math.abs(axis.x) >= Math.abs(axis.y) ? ('X' as const) : ('Y' as const),
      relativeStiffness: element.stiffness,
      direct: direct[index],
      inherentTorsion: inherent[index],
      accidentalTorsion: accidental[index],
      total: direct[index] + inherent[index] + accidental[index],
    };
  });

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

  const forceScale = Math.max(
    Math.abs(totalLoad[0]),
    Math.abs(totalLoad[1]),
    appliedForce,
  );
  const momentScale = Math.max(
    Math.abs(totalLoad[2]),
    appliedForce * Math.max(model.width, model.height, 1),
  );
  const fx = equilibriumComponent(totalLoad[0], recovered.fx, forceScale);
  const fy = equilibriumComponent(totalLoad[1], recovered.fy, forceScale);
  const mz = equilibriumComponent(totalLoad[2], recovered.mz, momentScale);

  const inherentEccentricity =
    direction === 'X'
      ? model.massCenter.y - center.y
      : model.massCenter.x - center.x;

  return {
    centerOfRigidity: center,
    elements: results,
    applied: { fx: totalLoad[0], fy: totalLoad[1], mz: totalLoad[2] },
    recovered,
    equilibrium: { fx, fy, mz, passes: fx.passes && fy.passes && mz.passes },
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

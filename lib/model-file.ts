import {
  validateDiaphragmModel,
  type AnalysisResult,
  type DiaphragmModel,
  type Direction,
  type Point,
  type ResistingElement,
} from './diaphragm.ts';

export const MODEL_FILE_SCHEMA = 'force-path-model';
export const MODEL_FILE_VERSION = 1;

export type AccidentalMode = 'none' | 'distance' | 'percent';
export type CaseMode = 'negative' | 'positive' | 'envelope';

export type ForcePathState = {
  model: DiaphragmModel;
  appliedForce: number;
  direction: Direction;
  accidentalMode: AccidentalMode;
  accidentalDistance: number;
  accidentalPercent: number;
  caseMode: CaseMode;
};

export type ForcePathModelFile = ForcePathState & {
  schema: typeof MODEL_FILE_SCHEMA;
  version: typeof MODEL_FILE_VERSION;
  savedAt: string;
};

export type ExampleId = 'symmetric' | 'eccentric' | 'multi-wall';

export type ExampleDefinition = {
  id: ExampleId;
  name: string;
  description: string;
  state: ForcePathState;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown, label: string) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  return value;
}

function point(value: unknown, label: string): Point {
  if (!isRecord(value)) throw new Error(`${label} must be an object.`);
  return {
    x: finiteNumber(value.x, `${label}.x`),
    y: finiteNumber(value.y, `${label}.y`),
  };
}

function element(value: unknown, index: number): ResistingElement {
  if (!isRecord(value)) throw new Error(`Wall ${index + 1} must be an object.`);
  if (typeof value.id !== 'string' || !value.id)
    throw new Error(`Wall ${index + 1} needs an ID.`);
  if (typeof value.name !== 'string')
    throw new Error(`Wall ${index + 1} needs a name.`);
  if (!isRecord(value.segment))
    throw new Error(`Wall ${index + 1} needs a segment.`);
  return {
    id: value.id,
    name: value.name,
    point: point(value.point, `Wall ${index + 1} point`),
    axis: point(value.axis, `Wall ${index + 1} axis`),
    stiffness: finiteNumber(value.stiffness, `Wall ${index + 1} stiffness`),
    segment: {
      start: point(value.segment.start, `Wall ${index + 1} segment start`),
      end: point(value.segment.end, `Wall ${index + 1} segment end`),
    },
  };
}

function diaphragmModel(value: unknown): DiaphragmModel {
  if (!isRecord(value)) throw new Error('model must be an object.');
  if (!Array.isArray(value.elements))
    throw new Error('model.elements must be an array.');
  const model: DiaphragmModel = {
    width: finiteNumber(value.width, 'model.width'),
    height: finiteNumber(value.height, 'model.height'),
    massCenter: point(value.massCenter, 'model.massCenter'),
    elements: value.elements.map(element),
  };
  const issues = validateDiaphragmModel(model);
  if (issues.length > 0)
    throw new Error(issues.map((issue) => issue.message).join(' '));
  return model;
}

export function serializeModelFile(
  state: ForcePathState,
  savedAt = new Date().toISOString(),
) {
  return JSON.stringify(
    {
      schema: MODEL_FILE_SCHEMA,
      version: MODEL_FILE_VERSION,
      savedAt,
      ...state,
    } satisfies ForcePathModelFile,
    null,
    2,
  );
}

export function parseModelFile(json: string): ForcePathModelFile {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }
  if (!isRecord(value))
    throw new Error('The model file must contain a JSON object.');
  if (value.schema !== MODEL_FILE_SCHEMA)
    throw new Error('This is not a Force Path model file.');
  if (value.version !== MODEL_FILE_VERSION) {
    throw new Error(
      `Unsupported model-file version. Expected version ${MODEL_FILE_VERSION}.`,
    );
  }
  if (
    typeof value.savedAt !== 'string' ||
    Number.isNaN(Date.parse(value.savedAt))
  ) {
    throw new Error('The model file has an invalid savedAt timestamp.');
  }

  const appliedForce = finiteNumber(value.appliedForce, 'appliedForce');
  if (appliedForce <= 0)
    throw new Error('appliedForce must be greater than zero.');
  if (value.direction !== 'X' && value.direction !== 'Y')
    throw new Error('direction must be X or Y.');
  if (
    value.accidentalMode !== 'none' &&
    value.accidentalMode !== 'distance' &&
    value.accidentalMode !== 'percent'
  ) {
    throw new Error('accidentalMode must be none, distance, or percent.');
  }
  const accidentalDistance = finiteNumber(
    value.accidentalDistance,
    'accidentalDistance',
  );
  const accidentalPercent = finiteNumber(
    value.accidentalPercent,
    'accidentalPercent',
  );
  if (accidentalDistance < 0 || accidentalPercent < 0) {
    throw new Error('Accidental-eccentricity magnitudes cannot be negative.');
  }
  if (
    value.caseMode !== 'negative' &&
    value.caseMode !== 'positive' &&
    value.caseMode !== 'envelope'
  ) {
    throw new Error('caseMode must be negative, positive, or envelope.');
  }

  return {
    schema: MODEL_FILE_SCHEMA,
    version: MODEL_FILE_VERSION,
    savedAt: value.savedAt,
    model: diaphragmModel(value.model),
    appliedForce,
    direction: value.direction,
    accidentalMode: value.accidentalMode,
    accidentalDistance,
    accidentalPercent,
    caseMode: value.caseMode,
  };
}

function csvCell(value: string | number) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function buildWallForceCsv(
  negative: AnalysisResult,
  positive: AnalysisResult,
) {
  const rows: (string | number)[][] = [
    [
      'Wall',
      'Direction',
      'Relative Stiffness',
      'Direct (kip)',
      'Inherent Torsion (kip)',
      'Accidental Negative (kip)',
      'Total Negative (kip)',
      'Accidental Positive (kip)',
      'Total Positive (kip)',
      'Governing Absolute (kip)',
    ],
  ];

  for (const negativeElement of negative.elements) {
    const positiveElement = positive.elements.find(
      (candidate) => candidate.id === negativeElement.id,
    );
    if (!positiveElement)
      throw new Error(
        `Positive-case result is missing ${negativeElement.name}.`,
      );
    rows.push([
      negativeElement.name,
      negativeElement.direction,
      negativeElement.relativeStiffness,
      negativeElement.direct,
      negativeElement.inherentTorsion,
      negativeElement.accidentalTorsion,
      negativeElement.total,
      positiveElement.accidentalTorsion,
      positiveElement.total,
      Math.max(
        Math.abs(negativeElement.total),
        Math.abs(positiveElement.total),
      ),
    ]);
  }

  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

function wall(
  id: string,
  name: string,
  direction: Direction,
  coordinate: number,
  parallelCoordinate: number,
  stiffness: number,
): ResistingElement {
  const pointValue =
    direction === 'X'
      ? { x: parallelCoordinate, y: coordinate }
      : { x: coordinate, y: parallelCoordinate };
  const halfLength = 10;
  return {
    id,
    name,
    point: pointValue,
    axis: direction === 'X' ? { x: 1, y: 0 } : { x: 0, y: 1 },
    stiffness,
    segment:
      direction === 'X'
        ? {
            start: { x: parallelCoordinate - halfLength, y: coordinate },
            end: { x: parallelCoordinate + halfLength, y: coordinate },
          }
        : {
            start: { x: coordinate, y: parallelCoordinate - halfLength },
            end: { x: coordinate, y: parallelCoordinate + halfLength },
          },
  };
}

export const exampleModels: ExampleDefinition[] = [
  {
    id: 'symmetric',
    name: 'Symmetric four-wall',
    description:
      'Equal stiffness about centered COM; inherent torsion is zero.',
    state: {
      model: {
        width: 100,
        height: 60,
        massCenter: { x: 50, y: 30 },
        elements: [
          wall('sym-x-south', 'X South', 'X', 10, 30, 1),
          wall('sym-x-north', 'X North', 'X', 50, 70, 1),
          wall('sym-y-west', 'Y West', 'Y', 10, 22, 1),
          wall('sym-y-east', 'Y East', 'Y', 90, 38, 1),
        ],
      },
      appliedForce: 100,
      direction: 'X',
      accidentalMode: 'none',
      accidentalDistance: 0,
      accidentalPercent: 5,
      caseMode: 'envelope',
    },
  },
  {
    id: 'eccentric',
    name: 'Eccentric COM',
    description:
      'Centered wall layout with a 10 ft inherent X-load eccentricity.',
    state: {
      model: {
        width: 100,
        height: 60,
        massCenter: { x: 50, y: 40 },
        elements: [
          wall('ecc-x-south', 'X South', 'X', 10, 30, 1),
          wall('ecc-x-north', 'X North', 'X', 50, 70, 1),
          wall('ecc-y-center', 'Y Center', 'Y', 50, 30, 1),
        ],
      },
      appliedForce: 100,
      direction: 'X',
      accidentalMode: 'percent',
      accidentalDistance: 0,
      accidentalPercent: 5,
      caseMode: 'envelope',
    },
  },
  {
    id: 'multi-wall',
    name: 'Six-wall mixed stiffness',
    description:
      'Three walls in each direction with nonuniform stiffness and COM.',
    state: {
      model: {
        width: 140,
        height: 90,
        massCenter: { x: 76, y: 39 },
        elements: [
          wall('multi-x-1', 'X South', 'X', 8, 28, 1),
          wall('multi-x-2', 'X Mid', 'X', 44, 70, 2.25),
          wall('multi-x-3', 'X North', 'X', 82, 112, 1.4),
          wall('multi-y-1', 'Y West', 'Y', 9, 24, 1.8),
          wall('multi-y-2', 'Y Mid', 'Y', 73, 45, 1),
          wall('multi-y-3', 'Y East', 'Y', 132, 66, 2.6),
        ],
      },
      appliedForce: 175,
      direction: 'Y',
      accidentalMode: 'distance',
      accidentalDistance: 6,
      accidentalPercent: 5,
      caseMode: 'envelope',
    },
  },
];

'use client';

import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  CircleDot,
  Copy,
  Download,
  FileDown,
  FolderOpen,
  Info,
  MoveRight,
  Plus,
  Printer,
  RotateCcw,
  Sigma,
  Trash2,
  X,
} from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  analyzeDiaphragm,
  asymmetricPreset,
  EQUILIBRIUM_ABSOLUTE_TOLERANCE,
  EQUILIBRIUM_RELATIVE_TOLERANCE,
  validateDiaphragmModel,
  type AnalysisResult,
  type DiaphragmModel,
  type Direction,
  type Point,
  type ResistingElement,
  type ValidationIssue,
} from '@/lib/diaphragm';
import {
  buildWallForceCsv,
  exampleModels,
  parseModelFile,
  serializeModelFile,
  type AccidentalMode,
  type CaseMode,
  type ForcePathState,
} from '@/lib/model-file';

type WorkflowTab = 'geometry' | 'loads' | 'results';
type PlanMode = 'geometry' | 'loads' | 'results';
type EditableElement = Omit<ResistingElement, 'stiffness'> & {
  stiffnessInput: string;
};
type AnalysisBundle = {
  zero: AnalysisResult;
  negative: AnalysisResult;
  positive: AnalysisResult;
};

const DEFAULT_APPLIED_FORCE = 100;

function clonePresetElements(): EditableElement[] {
  return modelElementsToEditable(asymmetricPreset.elements);
}

function modelElementsToEditable(
  elements: ResistingElement[],
): EditableElement[] {
  return elements.map((element) => ({
    ...element,
    point: { ...element.point },
    axis: { ...element.axis },
    segment: {
      start: { ...element.segment.start },
      end: { ...element.segment.end },
    },
    stiffnessInput: String(element.stiffness),
  }));
}

function downloadTextFile(contents: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

function signed(value: number, digits = 1) {
  if (Math.abs(value) < 10 ** -(digits + 1)) return (0).toFixed(digits);
  return `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(digits)}`;
}

function sliderNumber(value: number | readonly number[]) {
  return typeof value === 'number' ? value : value[0];
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function isXResisting(element: Pick<ResistingElement, 'axis'>) {
  return Math.abs(element.axis.x) >= Math.abs(element.axis.y);
}

function wallCoordinate(element: Pick<ResistingElement, 'axis' | 'point'>) {
  return isXResisting(element) ? element.point.y : element.point.x;
}

function createSegment(
  point: Point,
  direction: Direction,
  dimensions: { width: number; height: number },
) {
  const halfLength = Math.min(
    12,
    (direction === 'X' ? dimensions.width : dimensions.height) * 0.125,
  );
  return direction === 'X'
    ? {
        start: { x: point.x - halfLength, y: point.y },
        end: { x: point.x + halfLength, y: point.y },
      }
    : {
        start: { x: point.x, y: point.y - halfLength },
        end: { x: point.x, y: point.y + halfLength },
      };
}

function uniqueWallId() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `wall-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

function editableToElement(element: EditableElement): ResistingElement {
  return {
    ...element,
    stiffness:
      element.stiffnessInput.trim() === ''
        ? Number.NaN
        : Number(element.stiffnessInput),
  };
}

function getWallWarnings(
  element: EditableElement,
  dimensions: { width: number; height: number },
) {
  const warnings: string[] = [];
  const stiffness =
    element.stiffnessInput.trim() === ''
      ? Number.NaN
      : Number(element.stiffnessInput);
  if (element.stiffnessInput.trim() === '')
    warnings.push('Relative stiffness is required.');
  else if (!Number.isFinite(stiffness))
    warnings.push('Relative stiffness must be a finite number.');
  else if (stiffness === 0) warnings.push('Relative stiffness cannot be zero.');
  else if (stiffness < 0)
    warnings.push('Relative stiffness cannot be negative.');

  const coordinate = wallCoordinate(element);
  const limit = isXResisting(element) ? dimensions.height : dimensions.width;
  if (coordinate < 0 || coordinate > limit) {
    warnings.push(
      `Wall lies outside the diaphragm (valid coordinate: 0–${limit.toFixed(1)} ft).`,
    );
  }
  if (!element.name.trim()) warnings.push('Wall name is required.');
  return warnings;
}

export default function Home() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<WorkflowTab>('geometry');
  const [direction, setDirection] = useState<Direction>('X');
  const [dimensions, setDimensions] = useState({
    width: asymmetricPreset.width,
    height: asymmetricPreset.height,
  });
  const [massCenter, setMassCenter] = useState({
    ...asymmetricPreset.massCenter,
  });
  const [appliedForce, setAppliedForce] = useState(DEFAULT_APPLIED_FORCE);
  const [elements, setElements] =
    useState<EditableElement[]>(clonePresetElements);
  const [selectedId, setSelectedId] = useState('w2');
  const [accidentalMode, setAccidentalMode] =
    useState<AccidentalMode>('percent');
  const [accidentalPercent, setAccidentalPercent] = useState(5);
  const [accidentalDistance, setAccidentalDistance] = useState(4);
  const [caseMode, setCaseMode] = useState<CaseMode>('envelope');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [modelLabel, setModelLabel] = useState('Custom model');

  const model = useMemo<DiaphragmModel>(
    () => ({
      ...dimensions,
      massCenter,
      elements: elements.map(editableToElement),
    }),
    [dimensions, elements, massCenter],
  );

  const validationIssues = useMemo(
    () => validateDiaphragmModel(model),
    [model],
  );
  const accidentalMagnitude =
    accidentalMode === 'none'
      ? 0
      : accidentalMode === 'distance'
        ? accidentalDistance
        : (accidentalPercent / 100) *
          (direction === 'X' ? model.height : model.width);

  const analysisBundle = useMemo<AnalysisBundle | null>(() => {
    if (
      validationIssues.length > 0 ||
      !Number.isFinite(appliedForce) ||
      appliedForce <= 0
    )
      return null;
    try {
      return {
        zero: analyzeDiaphragm(model, direction, appliedForce, 0),
        negative: analyzeDiaphragm(
          model,
          direction,
          appliedForce,
          -accidentalMagnitude,
        ),
        positive: analyzeDiaphragm(
          model,
          direction,
          appliedForce,
          accidentalMagnitude,
        ),
      };
    } catch {
      return null;
    }
  }, [
    accidentalMagnitude,
    appliedForce,
    direction,
    model,
    validationIssues.length,
  ]);

  const currentAnalysis = analysisBundle
    ? accidentalMode === 'none'
      ? analysisBundle.zero
      : caseMode === 'negative'
        ? analysisBundle.negative
        : caseMode === 'positive'
          ? analysisBundle.positive
          : Math.abs(
                analysisBundle.negative.elements.find(
                  (element) => element.id === selectedId,
                )?.total ?? 0,
              ) >=
              Math.abs(
                analysisBundle.positive.elements.find(
                  (element) => element.id === selectedId,
                )?.total ?? 0,
              )
            ? analysisBundle.negative
            : analysisBundle.positive
    : null;
  const selectedEditable =
    elements.find((element) => element.id === selectedId) ?? null;
  const selectedElement =
    model.elements.find((element) => element.id === selectedId) ?? null;

  const updateElement = (
    id: string,
    update: (element: EditableElement) => EditableElement,
  ) => {
    setElements((current) =>
      current.map((element) => (element.id === id ? update(element) : element)),
    );
  };

  const updateDimension = (key: 'width' | 'height', value: number) => {
    const nextValue = clamp(value, 10, 500);
    const previousValue = dimensions[key];
    const scale = nextValue / previousValue;
    setDimensions((current) => ({ ...current, [key]: nextValue }));
    setMassCenter((current) =>
      key === 'width'
        ? { ...current, x: current.x * scale }
        : { ...current, y: current.y * scale },
    );
    setElements((current) =>
      current.map((element) => ({
        ...element,
        point:
          key === 'width'
            ? { ...element.point, x: element.point.x * scale }
            : { ...element.point, y: element.point.y * scale },
        segment: {
          start:
            key === 'width'
              ? { ...element.segment.start, x: element.segment.start.x * scale }
              : {
                  ...element.segment.start,
                  y: element.segment.start.y * scale,
                },
          end:
            key === 'width'
              ? { ...element.segment.end, x: element.segment.end.x * scale }
              : { ...element.segment.end, y: element.segment.end.y * scale },
        },
      })),
    );
  };

  const updateWallCoordinate = (value: number) => {
    if (!selectedEditable) return;
    updateElement(selectedEditable.id, (element) => {
      const point = isXResisting(element)
        ? { ...element.point, y: value }
        : { ...element.point, x: value };
      return {
        ...element,
        point,
        segment: createSegment(
          point,
          isXResisting(element) ? 'X' : 'Y',
          dimensions,
        ),
      };
    });
  };

  const updateWallDirection = (nextDirection: Direction) => {
    if (!selectedEditable) return;
    updateElement(selectedEditable.id, (element) => ({
      ...element,
      axis: nextDirection === 'X' ? { x: 1, y: 0 } : { x: 0, y: 1 },
      segment: createSegment(element.point, nextDirection, dimensions),
    }));
  };

  const addWall = () => {
    const xCount = elements.filter(isXResisting).length;
    const yCount = elements.length - xCount;
    const nextDirection: Direction = xCount <= yCount ? 'X' : 'Y';
    const sameDirectionCount = nextDirection === 'X' ? xCount : yCount;
    const fraction = sameDirectionCount % 2 === 0 ? 0.25 : 0.75;
    const point =
      nextDirection === 'X'
        ? { x: dimensions.width / 2, y: dimensions.height * fraction }
        : { x: dimensions.width * fraction, y: dimensions.height / 2 };
    const id = uniqueWallId();
    const next: EditableElement = {
      id,
      name: `W${elements.length + 1}`,
      point,
      axis: nextDirection === 'X' ? { x: 1, y: 0 } : { x: 0, y: 1 },
      segment: createSegment(point, nextDirection, dimensions),
      stiffnessInput: '1',
    };
    setElements((current) => [...current, next]);
    setSelectedId(id);
  };

  const duplicateWall = () => {
    if (!selectedEditable) return;
    const id = uniqueWallId();
    const limit = isXResisting(selectedEditable)
      ? dimensions.height
      : dimensions.width;
    const nextCoordinate = clamp(
      wallCoordinate(selectedEditable) + Math.max(limit * 0.08, 2),
      0,
      limit,
    );
    const point = isXResisting(selectedEditable)
      ? { ...selectedEditable.point, y: nextCoordinate }
      : { ...selectedEditable.point, x: nextCoordinate };
    const copy: EditableElement = {
      ...selectedEditable,
      id,
      name: `${selectedEditable.name || 'Wall'} copy`,
      point,
      axis: { ...selectedEditable.axis },
      segment: createSegment(
        point,
        isXResisting(selectedEditable) ? 'X' : 'Y',
        dimensions,
      ),
    };
    setElements((current) => [...current, copy]);
    setSelectedId(id);
  };

  const deleteWall = (id: string) => {
    setElements((current) => {
      const remaining = current.filter((element) => element.id !== id);
      if (selectedId === id) setSelectedId(remaining[0]?.id ?? '');
      return remaining;
    });
    setPendingDeleteId(null);
  };

  const requestDeleteWall = () => {
    if (!selectedEditable) return;
    const remainingModel = {
      ...model,
      elements: model.elements.filter(
        (element) => element.id !== selectedEditable.id,
      ),
    };
    const currentlyStable = validationIssues.length === 0;
    const removalIsUnstable = validateDiaphragmModel(remainingModel).some(
      (issue) => issue.code === 'unstable',
    );
    if (currentlyStable && removalIsUnstable)
      setPendingDeleteId(selectedEditable.id);
    else deleteWall(selectedEditable.id);
  };

  const applyState = (state: ForcePathState, label: string) => {
    setDimensions({ width: state.model.width, height: state.model.height });
    setMassCenter({ ...state.model.massCenter });
    setElements(modelElementsToEditable(state.model.elements));
    setSelectedId(state.model.elements[0]?.id ?? '');
    setAppliedForce(state.appliedForce);
    setDirection(state.direction);
    setAccidentalMode(state.accidentalMode);
    setAccidentalDistance(state.accidentalDistance);
    setAccidentalPercent(state.accidentalPercent);
    setCaseMode(state.caseMode);
    setModelLabel(label);
  };

  const saveModel = () => {
    if (
      validationIssues.length > 0 ||
      !Number.isFinite(appliedForce) ||
      appliedForce <= 0
    ) {
      setNotice({
        kind: 'error',
        message: 'Correct the model before saving it.',
      });
      return;
    }
    const state: ForcePathState = {
      model,
      appliedForce,
      direction,
      accidentalMode,
      accidentalDistance,
      accidentalPercent,
      caseMode,
    };
    downloadTextFile(
      serializeModelFile(state),
      `force-path-model-${dateStamp()}.json`,
      'application/json',
    );
    setNotice({ kind: 'success', message: 'Version 1 model JSON saved.' });
  };

  const loadModel = async (file: File) => {
    try {
      const loaded = parseModelFile(await file.text());
      applyState(loaded, file.name.replace(/\.json$/i, ''));
      setNotice({
        kind: 'success',
        message: `Loaded and validated ${file.name}.`,
      });
    } catch (error) {
      setNotice({
        kind: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'The model file could not be loaded.',
      });
    }
  };

  const exportCsv = () => {
    if (!analysisBundle) {
      setNotice({
        kind: 'error',
        message: 'Run a valid analysis before exporting CSV.',
      });
      return;
    }
    downloadTextFile(
      buildWallForceCsv(analysisBundle.negative, analysisBundle.positive),
      `force-path-wall-forces-${dateStamp()}.csv`,
      'text/csv;charset=utf-8',
    );
    setNotice({
      kind: 'success',
      message: 'Wall-force schedule exported to CSV.',
    });
  };

  const loadExample = (id: (typeof exampleModels)[number]['id']) => {
    const example = exampleModels.find((candidate) => candidate.id === id);
    if (!example) return;
    applyState(example.state, example.name);
    setNotice({ kind: 'success', message: `${example.name} example loaded.` });
  };

  const reset = () => {
    setActiveTab('geometry');
    setDirection('X');
    setDimensions({
      width: asymmetricPreset.width,
      height: asymmetricPreset.height,
    });
    setMassCenter({ ...asymmetricPreset.massCenter });
    setAppliedForce(DEFAULT_APPLIED_FORCE);
    setElements(clonePresetElements());
    setSelectedId('w2');
    setAccidentalMode('percent');
    setAccidentalPercent(5);
    setAccidentalDistance(4);
    setCaseMode('envelope');
    setModelLabel('Custom model');
    setNotice(null);
  };

  const selectedWarnings = selectedEditable
    ? getWallWarnings(selectedEditable, dimensions)
    : [];

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="screen-only flex h-16 items-center justify-between border-b bg-card px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid size-9 shrink-0 place-items-center bg-primary text-primary-foreground">
            <Sigma className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold tracking-[-0.02em]">
              Force Path
            </h1>
            <p className="hidden text-xs text-muted-foreground sm:block">
              Rigid-diaphragm force distribution
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="hidden font-mono text-[10px] sm:inline-flex"
          >
            IDEALIZED · LINEAR
          </Badge>
          <Button variant="outline" size="sm" onClick={reset}>
            <RotateCcw data-icon="inline-start" /> Reset
          </Button>
        </div>
      </header>

      <div
        className="release-toolbar screen-only"
        aria-label="Model and export actions"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void loadModel(file);
            event.target.value = '';
          }}
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm">
                Examples <ChevronDown data-icon="inline-end" />
              </Button>
            }
          />
          <DropdownMenuContent className="w-72">
            <DropdownMenuLabel>Benchmark models</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {exampleModels.map((example) => (
              <DropdownMenuItem
                key={example.id}
                onClick={() => loadExample(example.id)}
                className="items-start py-2"
              >
                <span>
                  <span className="block font-medium">{example.name}</span>
                  <span className="block text-xs leading-4 text-muted-foreground">
                    {example.description}
                  </span>
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="outline" size="sm" onClick={saveModel}>
          <Download /> <span>Save JSON</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
        >
          <FolderOpen /> <span>Load JSON</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={exportCsv}
          disabled={!analysisBundle}
        >
          <FileDown /> <span>Export CSV</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => window.print()}
          disabled={!analysisBundle}
        >
          <Printer /> <span>Print summary</span>
        </Button>
        <span className="ml-auto hidden truncate text-xs text-muted-foreground md:block">
          {modelLabel}
        </span>
      </div>

      {notice && (
        <div className="screen-only border-b bg-card px-3 py-2 sm:px-6">
          <Alert variant={notice.kind === 'error' ? 'destructive' : 'default'}>
            {notice.kind === 'error' ? <AlertTriangle /> : <Check />}
            <AlertTitle>
              {notice.kind === 'error' ? 'Action failed' : 'Ready'}
            </AlertTitle>
            <AlertDescription>{notice.message}</AlertDescription>
            <Button
              variant="ghost"
              size="icon-xs"
              className="absolute top-1.5 right-1.5"
              onClick={() => setNotice(null)}
              aria-label="Dismiss message"
            >
              <X />
            </Button>
          </Alert>
        </div>
      )}

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as WorkflowTab)}
        className="screen-only gap-0"
      >
        <TabsList
          variant="line"
          className="h-14 w-full justify-start gap-3 border-b bg-card px-3 sm:gap-7 sm:px-6"
        >
          <WorkflowTrigger value="geometry" number="1" label="Geometry" />
          <WorkflowTrigger value="loads" number="2" label="Loads & COM" />
          <WorkflowTrigger
            value="results"
            number="3"
            label="Diaphragm calculation"
          />
        </TabsList>

        <AnalysisBasis />

        <TabsContent value="geometry" className="mt-0">
          <div className="workspace-grid">
            <aside className="workspace-controls">
              <SectionHeading
                eyebrow="Step 01"
                title="Define the geometry"
                description="Set the diaphragm rectangle, then add, select, and edit each resisting wall."
              />

              <div className="space-y-5">
                <div>
                  <p className="control-label">Diaphragm rectangle</p>
                  <div className="grid grid-cols-2 gap-2">
                    <DimensionInput
                      label="Width"
                      value={dimensions.width}
                      onChange={(value) => updateDimension('width', value)}
                    />
                    <DimensionInput
                      label="Depth"
                      value={dimensions.height}
                      onChange={(value) => updateDimension('height', value)}
                    />
                  </div>
                </div>

                <div className="border-t pt-5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="control-label mb-0">Resisting walls</p>
                    <Button size="xs" variant="outline" onClick={addWall}>
                      <Plus /> Add
                    </Button>
                  </div>
                  <WallSelector
                    elements={model.elements}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                </div>

                {selectedEditable ? (
                  <div className="space-y-5 border-t pt-5">
                    <label
                      htmlFor="selected-wall-name"
                      className="space-y-1.5 text-xs text-muted-foreground"
                    >
                      Wall name
                      <Input
                        id="selected-wall-name"
                        value={selectedEditable.name}
                        onChange={(event) =>
                          updateElement(selectedEditable.id, (element) => ({
                            ...element,
                            name: event.target.value,
                          }))
                        }
                        aria-invalid={!selectedEditable.name.trim()}
                      />
                    </label>

                    <fieldset>
                      <legend className="control-label">
                        Resisting direction
                      </legend>
                      <SegmentedControl
                        values={['X', 'Y'] as const}
                        current={isXResisting(selectedEditable) ? 'X' : 'Y'}
                        label={(value) => `${value}-resisting`}
                        onChange={updateWallDirection}
                      />
                    </fieldset>

                    <StiffnessControl
                      value={selectedEditable.stiffnessInput}
                      onInput={(value) =>
                        updateElement(selectedEditable.id, (element) => ({
                          ...element,
                          stiffnessInput: value,
                        }))
                      }
                    />

                    <NumericSlider
                      label={`${isXResisting(selectedEditable) ? 'Y' : 'X'} coordinate`}
                      detail="Perpendicular wall coordinate"
                      value={wallCoordinate(selectedEditable)}
                      min={0}
                      max={
                        isXResisting(selectedEditable)
                          ? dimensions.height
                          : dimensions.width
                      }
                      step={1}
                      unit="ft"
                      allowOutside
                      onChange={updateWallCoordinate}
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={duplicateWall}
                      >
                        <Copy /> Duplicate
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-destructive"
                        onClick={requestDeleteWall}
                      >
                        <Trash2 /> Delete
                      </Button>
                    </div>

                    {selectedWarnings.length > 0 && (
                      <WallWarnings warnings={selectedWarnings} />
                    )}
                  </div>
                ) : (
                  <Alert>
                    <Info />
                    <AlertTitle>No wall selected</AlertTitle>
                    <AlertDescription>
                      Add a wall to continue editing the resisting system.
                    </AlertDescription>
                  </Alert>
                )}
              </div>

              <StepButton onClick={() => setActiveTab('loads')}>
                Continue to loads
              </StepButton>
            </aside>

            <PlanCanvas
              mode="geometry"
              model={model}
              analysis={currentAnalysis}
              direction={direction}
              forceMagnitude={appliedForce}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />

            <WallSchedule
              editableElements={elements}
              model={model}
              selectedId={selectedId}
              onSelect={setSelectedId}
              validationIssues={validationIssues}
            />
          </div>
        </TabsContent>

        <TabsContent value="loads" className="mt-0">
          <div className="workspace-grid">
            <aside className="workspace-controls">
              <SectionHeading
                eyebrow="Step 02"
                title="Set demand and COM"
                description="Enter the already-determined inertial force, its direction, and the center of mass."
              />

              <div className="space-y-6">
                <label
                  htmlFor="applied-force"
                  className="space-y-1.5 text-xs text-muted-foreground"
                >
                  <span className="control-label mb-0">
                    Applied inertial force
                  </span>
                  <UnitInput
                    id="applied-force"
                    value={appliedForce}
                    unit="kip"
                    min={0.1}
                    step={1}
                    onChange={setAppliedForce}
                    invalid={
                      !Number.isFinite(appliedForce) || appliedForce <= 0
                    }
                  />
                  <span className="block leading-5">
                    User-supplied demand. Force Path does not calculate the
                    design force level.
                  </span>
                </label>

                <fieldset>
                  <legend className="control-label">Load direction</legend>
                  <SegmentedControl
                    values={['X', 'Y'] as const}
                    current={direction}
                    label={(value) => `+${value} direction`}
                    onChange={setDirection}
                  />
                </fieldset>

                <NumericSlider
                  label="COM · X coordinate"
                  detail="Measured from the left plan edge"
                  value={massCenter.x}
                  min={0}
                  max={model.width}
                  step={1}
                  unit="ft"
                  onChange={(value) =>
                    setMassCenter((current) => ({ ...current, x: value }))
                  }
                />

                <NumericSlider
                  label="COM · Y coordinate"
                  detail="Measured from the bottom plan edge"
                  value={massCenter.y}
                  min={0}
                  max={model.height}
                  step={1}
                  unit="ft"
                  onChange={(value) =>
                    setMassCenter((current) => ({ ...current, y: value }))
                  }
                />

                <fieldset>
                  <legend className="control-label">
                    Accidental eccentricity input
                  </legend>
                  <SegmentedControl
                    values={['none', 'distance', 'percent'] as const}
                    current={accidentalMode}
                    label={(value) =>
                      value === 'none'
                        ? 'None'
                        : value === 'distance'
                          ? 'Distance'
                          : 'Percent'
                    }
                    onChange={setAccidentalMode}
                  />
                </fieldset>

                {accidentalMode !== 'none' && (
                  <label className="space-y-1.5 text-xs text-muted-foreground">
                    <span className="control-label mb-0">
                      Accidental magnitude
                    </span>
                    <UnitInput
                      value={
                        accidentalMode === 'distance'
                          ? accidentalDistance
                          : accidentalPercent
                      }
                      unit={accidentalMode === 'distance' ? 'ft' : '%'}
                      min={0}
                      step={0.5}
                      onChange={
                        accidentalMode === 'distance'
                          ? setAccidentalDistance
                          : setAccidentalPercent
                      }
                    />
                    <span className="block leading-5">
                      Analysis distance = {accidentalMagnitude.toFixed(2)} ft
                      perpendicular to the applied force.
                    </span>
                  </label>
                )}

                <fieldset>
                  <legend className="control-label">Cases to analyze</legend>
                  <SegmentedControl
                    values={['negative', 'positive', 'envelope'] as const}
                    current={caseMode}
                    label={(value) =>
                      value === 'negative'
                        ? 'Negative'
                        : value === 'positive'
                          ? 'Positive'
                          : 'Both / envelope'
                    }
                    onChange={setCaseMode}
                  />
                </fieldset>

                <SignConventionHelp direction={direction} />
              </div>

              <StepButton onClick={() => setActiveTab('results')}>
                Run diaphragm calculation
              </StepButton>
            </aside>

            <PlanCanvas
              mode="loads"
              model={model}
              analysis={currentAnalysis}
              direction={direction}
              forceMagnitude={appliedForce}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />

            <aside className="workspace-summary">
              <p className="eyebrow">Load & center summary</p>
              <SummaryGroup title="Applied inertial load">
                <SummaryRow
                  label="User-supplied force"
                  value={`${appliedForce.toFixed(1)} kip`}
                  emphasized
                />
                <SummaryRow label="Direction" value={`+${direction}`} />
                <SummaryRow
                  label="COM"
                  value={`(${massCenter.x.toFixed(1)}, ${massCenter.y.toFixed(1)}) ft`}
                />
              </SummaryGroup>
              {currentAnalysis ? (
                <SummaryGroup title="Calculated geometry">
                  <SummaryRow
                    label="Center of rigidity"
                    value={`(${currentAnalysis.centerOfRigidity.x.toFixed(1)}, ${currentAnalysis.centerOfRigidity.y.toFixed(1)}) ft`}
                  />
                  <SummaryRow
                    label="Inherent eccentricity"
                    value={`${signed(currentAnalysis.inherentEccentricity)} ft`}
                    emphasized
                  />
                  <SummaryRow
                    label="Accidental magnitude"
                    value={`${accidentalMagnitude.toFixed(2)} ft`}
                  />
                </SummaryGroup>
              ) : (
                <AnalysisAlert
                  issues={validationIssues}
                  appliedForce={appliedForce}
                />
              )}
              <div className="mt-6 border bg-muted/40 p-4 text-xs leading-5 text-muted-foreground">
                COM is independent of the force value and is entered directly.
                No mass-to-force coefficient is assumed.
              </div>
            </aside>
          </div>
        </TabsContent>

        <TabsContent value="results" className="mt-0">
          <div className="results-grid">
            <aside className="workspace-controls">
              <SectionHeading
                eyebrow="Step 03"
                title="Review wall forces"
                description="The schedule is primary; select a wall for a visual component check."
              />
              <div className="space-y-6">
                <fieldset>
                  <legend className="control-label">Load direction</legend>
                  <SegmentedControl
                    values={['X', 'Y'] as const}
                    current={direction}
                    label={(value) => `+${value} direction`}
                    onChange={setDirection}
                  />
                </fieldset>
                <fieldset>
                  <legend className="control-label">Result case</legend>
                  <SegmentedControl
                    values={['negative', 'positive', 'envelope'] as const}
                    current={caseMode}
                    label={(value) =>
                      value === 'negative'
                        ? 'Negative'
                        : value === 'positive'
                          ? 'Positive'
                          : 'Envelope'
                    }
                    onChange={setCaseMode}
                  />
                </fieldset>
                <div>
                  <p className="control-label">Selected wall</p>
                  <WallSelector
                    elements={model.elements}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                </div>
                {currentAnalysis && (
                  <div className="border-y py-3">
                    <SummaryRow
                      label="Applied force"
                      value={`${appliedForce.toFixed(1)} kip`}
                    />
                    <SummaryRow
                      label="Center of rigidity"
                      value={`(${currentAnalysis.centerOfRigidity.x.toFixed(1)}, ${currentAnalysis.centerOfRigidity.y.toFixed(1)}) ft`}
                    />
                    <SummaryRow
                      label="Inherent eccentricity"
                      value={`${signed(currentAnalysis.inherentEccentricity)} ft`}
                    />
                  </div>
                )}
                <SignConventionHelp direction={direction} />
              </div>
            </aside>

            <section className="results-workspace">
              {analysisBundle && currentAnalysis ? (
                <>
                  <ResultsTable
                    negative={analysisBundle.negative}
                    positive={analysisBundle.positive}
                    accidentalMode={accidentalMode}
                    accidentalMagnitude={accidentalMagnitude}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                  <EquilibriumPanel
                    analyses={
                      caseMode === 'envelope' && accidentalMode !== 'none'
                        ? [
                            {
                              label: 'Negative case',
                              result: analysisBundle.negative,
                            },
                            {
                              label: 'Positive case',
                              result: analysisBundle.positive,
                            },
                          ]
                        : [
                            {
                              label:
                                accidentalMode === 'none'
                                  ? 'No accidental eccentricity'
                                  : `${caseMode === 'negative' ? 'Negative' : 'Positive'} case`,
                              result: currentAnalysis,
                            },
                          ]
                    }
                  />
                  <div className="results-detail-grid">
                    <PlanCanvas
                      mode="results"
                      model={model}
                      analysis={currentAnalysis}
                      direction={direction}
                      forceMagnitude={appliedForce}
                      selectedId={selectedId}
                      onSelect={setSelectedId}
                    />
                    {selectedElement && (
                      <SelectedWallInspection
                        selectedElement={selectedElement}
                        current={currentAnalysis}
                        negative={analysisBundle.negative}
                        positive={analysisBundle.positive}
                        caseMode={caseMode}
                        accidentalMagnitude={accidentalMagnitude}
                      />
                    )}
                  </div>
                </>
              ) : (
                <div className="p-5 sm:p-8">
                  <AnalysisAlert
                    issues={validationIssues}
                    appliedForce={appliedForce}
                    prominent
                  />
                </div>
              )}
            </section>
          </div>
        </TabsContent>
      </Tabs>

      {analysisBundle && currentAnalysis && (
        <PrintSummary
          label={modelLabel}
          model={model}
          direction={direction}
          appliedForce={appliedForce}
          accidentalMode={accidentalMode}
          accidentalMagnitude={accidentalMagnitude}
          negative={analysisBundle.negative}
          positive={analysisBundle.positive}
        />
      )}

      <AlertDialog
        open={pendingDeleteId !== null}
        onOpenChange={(open) => !open && setPendingDeleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <AlertTriangle />
            </AlertDialogMedia>
            <AlertDialogTitle>
              Delete this wall and make the model unstable?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Removing this wall leaves the rigid diaphragm without a unique
              three-degree-of-freedom resisting system. Results will be hidden
              until the layout is stabilized.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep wall</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => pendingDeleteId && deleteWall(pendingDeleteId)}
            >
              Delete anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

function AnalysisBasis() {
  return (
    <div className="analysis-basis" aria-label="Analysis basis">
      <span className="font-semibold text-foreground">Analysis basis</span>
      <span>
        <Check /> Rigid diaphragm confirmed by user
      </span>
      <span>
        <Check /> Demand supplied by user
      </span>
      <span>
        <Check /> Inertial load only
      </span>
      <span>
        <X /> No transfer forces
      </span>
    </div>
  );
}

function PrintSummary({
  label,
  model,
  direction,
  appliedForce,
  accidentalMode,
  accidentalMagnitude,
  negative,
  positive,
}: {
  label: string;
  model: DiaphragmModel;
  direction: Direction;
  appliedForce: number;
  accidentalMode: AccidentalMode;
  accidentalMagnitude: number;
  negative: AnalysisResult;
  positive: AnalysisResult;
}) {
  return (
    <article className="print-summary">
      <header className="print-heading">
        <div>
          <p className="print-kicker">Force Path</p>
          <h1>Rigid-diaphragm force distribution</h1>
          <p>{label}</p>
        </div>
        <div className="print-status">ENGINEERING CALCULATION SUMMARY</div>
      </header>

      <section className="print-basis">
        <strong>Analysis basis:</strong> rigid diaphragm confirmed by user ·
        user-supplied inertial demand · linear relative stiffness · no transfer
        forces
      </section>

      <section className="print-inputs">
        <div>
          <span>Plan</span>
          <strong>
            {model.width.toFixed(1)} × {model.height.toFixed(1)} ft
          </strong>
        </div>
        <div>
          <span>COM</span>
          <strong>
            ({model.massCenter.x.toFixed(2)}, {model.massCenter.y.toFixed(2)})
            ft
          </strong>
        </div>
        <div>
          <span>Applied force</span>
          <strong>
            {appliedForce.toFixed(2)} kip in +{direction}
          </strong>
        </div>
        <div>
          <span>Center of rigidity</span>
          <strong>
            ({positive.centerOfRigidity.x.toFixed(2)},{' '}
            {positive.centerOfRigidity.y.toFixed(2)}) ft
          </strong>
        </div>
        <div>
          <span>Inherent eccentricity</span>
          <strong>{signed(positive.inherentEccentricity, 2)} ft</strong>
        </div>
        <div>
          <span>Accidental eccentricity</span>
          <strong>
            {accidentalMode === 'none'
              ? 'None'
              : `±${accidentalMagnitude.toFixed(2)} ft (${accidentalMode})`}
          </strong>
        </div>
      </section>

      <h2>Wall-force schedule</h2>
      <table className="print-table">
        <thead>
          <tr>
            <th>Wall</th>
            <th>Dir.</th>
            <th>k rel.</th>
            <th>Direct</th>
            <th>Inherent</th>
            <th>Acc. −</th>
            <th>Total −</th>
            <th>Acc. +</th>
            <th>Total +</th>
            <th>|Gov.|</th>
          </tr>
        </thead>
        <tbody>
          {negative.elements.map((negativeElement) => {
            const positiveElement = positive.elements.find(
              (candidate) => candidate.id === negativeElement.id,
            )!;
            return (
              <tr key={negativeElement.id}>
                <td>{negativeElement.name}</td>
                <td>{negativeElement.direction}</td>
                <td>{negativeElement.relativeStiffness.toFixed(2)}</td>
                <td>{signed(negativeElement.direct, 2)}</td>
                <td>{signed(negativeElement.inherentTorsion, 2)}</td>
                <td>{signed(negativeElement.accidentalTorsion, 2)}</td>
                <td>{signed(negativeElement.total, 2)}</td>
                <td>{signed(positiveElement.accidentalTorsion, 2)}</td>
                <td>{signed(positiveElement.total, 2)}</td>
                <td>
                  {Math.max(
                    Math.abs(negativeElement.total),
                    Math.abs(positiveElement.total),
                  ).toFixed(2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="print-units">
        Wall forces are kip. Positive element force acts in the listed global
        direction.
      </p>

      <h2>Equilibrium</h2>
      <div className="print-equilibrium">
        {[
          { label: 'Negative case', result: negative },
          { label: 'Positive case', result: positive },
        ].map(({ label: caseLabel, result }) => (
          <table className="print-table" key={caseLabel}>
            <caption>
              {caseLabel} — {result.equilibrium.passes ? 'PASS' : 'FAIL'}
            </caption>
            <thead>
              <tr>
                <th>Action</th>
                <th>Applied</th>
                <th>Recovered</th>
                <th>Residual</th>
                <th>Check</th>
              </tr>
            </thead>
            <tbody>
              {(['fx', 'fy', 'mz'] as const).map((key) => {
                const component = result.equilibrium[key];
                return (
                  <tr key={key}>
                    <td>{key.toUpperCase()}</td>
                    <td>{component.applied.toFixed(3)}</td>
                    <td>{component.recovered.toFixed(3)}</td>
                    <td>{component.residual.toExponential(2)}</td>
                    <td>{component.passes ? 'PASS' : 'FAIL'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ))}
      </div>
      <footer className="print-footer">
        +X right, +Y up in plan, +Mz counterclockwise. This summary distributes
        user-supplied inertial demand only and does not determine demand, verify
        diaphragm rigidity, or calculate transfer forces.
      </footer>
    </article>
  );
}

function WorkflowTrigger({
  value,
  number,
  label,
}: {
  value: WorkflowTab;
  number: string;
  label: string;
}) {
  return (
    <TabsTrigger value={value} className="h-11 gap-2 px-1.5 text-xs sm:text-sm">
      <span className="grid size-5 place-items-center rounded-full border font-mono text-[10px] group-data-[variant=line]/tabs-list:data-active:border-primary group-data-[variant=line]/tabs-list:data-active:bg-primary group-data-[variant=line]/tabs-list:data-active:text-primary-foreground">
        {number}
      </span>
      <span className="hidden sm:inline">{label}</span>
    </TabsTrigger>
  );
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mb-6">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mt-1 text-lg font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm leading-5 text-muted-foreground">
        {description}
      </p>
    </div>
  );
}

function DimensionInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="space-y-1.5 text-xs text-muted-foreground">
      {label}
      <UnitInput
        value={value}
        unit="ft"
        min={10}
        max={500}
        step={5}
        onChange={onChange}
      />
    </label>
  );
}

function UnitInput({
  id,
  value,
  unit,
  min,
  max,
  step,
  invalid = false,
  onChange,
}: {
  id?: string;
  value: number;
  unit: string;
  min?: number;
  max?: number;
  step: number;
  invalid?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <span className="relative block">
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-invalid={invalid}
        onChange={(event) => {
          const nextValue = Number(event.target.value);
          if (Number.isFinite(nextValue)) onChange(nextValue);
        }}
        className="pr-10 font-mono"
      />
      <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center font-mono text-[10px] text-muted-foreground">
        {unit}
      </span>
    </span>
  );
}

function NumericSlider({
  label,
  detail,
  value,
  min,
  max,
  step,
  unit,
  allowOutside = false,
  onChange,
}: {
  label: string;
  detail: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  allowOutside?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="mb-2 flex items-end justify-between gap-3">
        <div>
          <p className="control-label mb-1">{label}</p>
          <p className="text-xs text-muted-foreground">{detail}</p>
        </div>
        <div className="w-24">
          <UnitInput
            value={value}
            unit={unit}
            min={allowOutside ? undefined : min}
            max={allowOutside ? undefined : max}
            step={step}
            onChange={onChange}
          />
        </div>
      </div>
      <Slider
        min={min}
        max={max}
        step={step}
        value={[clamp(value, min, max)]}
        onValueChange={(rawValue) => onChange(sliderNumber(rawValue))}
        aria-label={label}
      />
      <div className="mt-2 flex justify-between font-mono text-[10px] text-muted-foreground">
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}

function StiffnessControl({
  value,
  onInput,
}: {
  value: string;
  onInput: (value: string) => void;
}) {
  const parsed = Number(value);
  const sliderValue =
    Number.isFinite(parsed) && parsed > 0 ? clamp(parsed, 0.1, 10) : 0.1;
  const invalid =
    value.trim() === '' || !Number.isFinite(parsed) || parsed <= 0;
  return (
    <div>
      <div className="mb-2 flex items-end justify-between gap-3">
        <div>
          <p className="control-label mb-1">Relative stiffness</p>
          <p className="text-xs text-muted-foreground">
            Unitless; only stiffness ratios affect force distribution
          </p>
        </div>
        <Input
          type="number"
          value={value}
          step={0.1}
          aria-label="Relative stiffness value"
          aria-invalid={invalid}
          onChange={(event) => onInput(event.target.value)}
          className="w-24 font-mono"
        />
      </div>
      <Slider
        min={0.1}
        max={10}
        step={0.1}
        value={[sliderValue]}
        onValueChange={(rawValue) => onInput(sliderNumber(rawValue).toFixed(1))}
        aria-label="Relative stiffness slider"
      />
      <div className="mt-2 flex justify-between font-mono text-[10px] text-muted-foreground">
        <span>0.1</span>
        <span>10</span>
      </div>
    </div>
  );
}

function WallSelector({
  elements,
  selectedId,
  onSelect,
}: {
  elements: ResistingElement[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  if (elements.length === 0)
    return (
      <p className="text-xs text-muted-foreground">No walls in the model.</p>
    );
  return (
    <div className="grid grid-cols-2 gap-1" aria-label="Select a wall">
      {elements.map((element) => (
        <Button
          key={element.id}
          type="button"
          size="xs"
          variant={selectedId === element.id ? 'default' : 'outline'}
          onClick={() => onSelect(element.id)}
          aria-pressed={selectedId === element.id}
          className="truncate"
        >
          {element.name || 'Unnamed wall'}
        </Button>
      ))}
    </div>
  );
}

function SegmentedControl<T extends string | number>({
  values,
  current,
  label,
  onChange,
}: {
  values: readonly T[];
  current: T;
  label: (value: T) => string;
  onChange: (value: T) => void;
}) {
  return (
    <div
      className="grid gap-1 bg-muted p-1"
      style={{
        gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))`,
      }}
    >
      {values.map((value) => (
        <Button
          key={String(value)}
          type="button"
          variant={current === value ? 'default' : 'ghost'}
          size="sm"
          onClick={() => onChange(value)}
          aria-pressed={current === value}
          className="h-auto min-h-8 whitespace-normal px-2 text-[11px] leading-4"
        >
          {label(value)}
        </Button>
      ))}
    </div>
  );
}

function StepButton({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <Button className="mt-7 w-full" size="lg" onClick={onClick}>
      {children}
      <MoveRight data-icon="inline-end" />
    </Button>
  );
}

function SummaryGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-6">
      <p className="control-label">{title}</p>
      <div className="divide-y border-y">{children}</div>
    </div>
  );
}

function SummaryRow({
  label,
  value,
  emphasized = false,
}: {
  label: string;
  value: string;
  emphasized?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={`text-right font-mono ${emphasized ? 'font-semibold text-primary' : 'font-medium'}`}
      >
        {value}
      </span>
    </div>
  );
}

function WallWarnings({ warnings }: { warnings: string[] }) {
  return (
    <Alert variant="destructive">
      <AlertTriangle />
      <AlertTitle>Wall input needs attention</AlertTitle>
      <AlertDescription>{warnings.join(' ')}</AlertDescription>
    </Alert>
  );
}

function WallSchedule({
  editableElements,
  model,
  selectedId,
  onSelect,
  validationIssues,
}: {
  editableElements: EditableElement[];
  model: DiaphragmModel;
  selectedId: string;
  onSelect: (id: string) => void;
  validationIssues: ValidationIssue[];
}) {
  return (
    <aside className="workspace-summary">
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow">Wall schedule</p>
        <Badge
          variant={validationIssues.length === 0 ? 'secondary' : 'destructive'}
        >
          {validationIssues.length === 0 ? 'Stable' : 'Check model'}
        </Badge>
      </div>
      <div className="mt-3 divide-y border-y">
        {editableElements.length === 0 && (
          <p className="py-5 text-sm text-muted-foreground">
            No walls. Use Add to begin.
          </p>
        )}
        {editableElements.map((element) => {
          const parsed = editableToElement(element);
          const warnings = getWallWarnings(element, {
            width: model.width,
            height: model.height,
          });
          return (
            <button
              key={element.id}
              type="button"
              onClick={() => onSelect(element.id)}
              className={`grid w-full grid-cols-[1fr_auto] items-center gap-3 px-2 py-3 text-left transition-colors hover:bg-muted/60 ${selectedId === element.id ? 'bg-muted text-primary' : ''}`}
            >
              <span>
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  {element.name || 'Unnamed wall'}
                  {warnings.length > 0 && (
                    <AlertTriangle
                      className="size-3.5 text-destructive"
                      aria-label="Wall warning"
                    />
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {isXResisting(element) ? 'X-resisting' : 'Y-resisting'} ·{' '}
                  {isXResisting(element) ? 'Y' : 'X'} ={' '}
                  {wallCoordinate(element).toFixed(1)} ft
                </span>
              </span>
              <span className="font-mono text-xs font-semibold">
                {Number.isFinite(parsed.stiffness)
                  ? parsed.stiffness.toFixed(2)
                  : '—'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-6 border bg-muted/40 p-4">
        <p className="control-label">Calculation limitations</p>
        <ul className="space-y-2 text-xs leading-5 text-muted-foreground">
          <li>• User-confirmed rigid, single-level diaphragm</li>
          <li>• Linear elements with unitless positive relative stiffness</li>
          <li>• Inertial force distribution only</li>
          <li>
            • No demand generation, rigidity check, transfer force, collector,
            chord, connection, or wall design
          </li>
        </ul>
      </div>
    </aside>
  );
}

function SignConventionHelp({ direction }: { direction: Direction }) {
  return (
    <Alert>
      <Info />
      <AlertTitle>Coordinate and force signs</AlertTitle>
      <AlertDescription>
        +X is right, +Y is up in plan, and +Mz is counterclockwise. The applied
        force acts in +{direction}. Positive accidental eccentricity shifts COM
        in +{direction === 'X' ? 'Y' : 'X'}; wall force is positive along its
        listed direction.
      </AlertDescription>
    </Alert>
  );
}

function AnalysisAlert({
  issues,
  appliedForce,
  prominent = false,
}: {
  issues: ValidationIssue[];
  appliedForce: number;
  prominent?: boolean;
}) {
  const messages = issues.map((issue) => issue.message);
  if (!Number.isFinite(appliedForce) || appliedForce <= 0)
    messages.push('Applied inertial force must be greater than zero.');
  if (messages.length === 0)
    messages.push('The current inputs cannot be analyzed.');
  return (
    <Alert
      variant="destructive"
      className={prominent ? 'mx-auto max-w-2xl p-5' : 'mt-6'}
    >
      <AlertTriangle />
      <AlertTitle>
        Analysis unavailable — model is unstable or invalid
      </AlertTitle>
      <AlertDescription>{messages.join(' ')}</AlertDescription>
    </Alert>
  );
}

function pointToSvg(point: Point) {
  return `${point.x} ${point.y}`;
}

function PlanCanvas({
  mode,
  model,
  analysis,
  direction,
  forceMagnitude,
  selectedId,
  onSelect,
}: {
  mode: PlanMode;
  model: DiaphragmModel;
  analysis: AnalysisResult | null;
  direction: Direction;
  forceMagnitude: number;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const drawingUnit =
    Math.max(model.width, model.height) / asymmetricPreset.width;
  const drawingMarginX = Math.max(8, model.width * 0.1);
  const drawingMarginY = Math.max(8, model.height * 0.12);
  const showLoads = mode !== 'geometry';
  const title =
    mode === 'geometry'
      ? 'Wall layout and relative stiffness'
      : mode === 'loads'
        ? 'Centers and applied load'
        : 'Selected-case wall forces';

  return (
    <section className="min-w-0 bg-[var(--canvas)] p-3 sm:p-5 lg:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Plan view</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight">{title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {showLoads && (
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-[var(--mass)]" /> COM
            </span>
          )}
          {analysis && (
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full border-2 border-[var(--stiffness)]" />{' '}
              CR
            </span>
          )}
        </div>
      </div>

      <div className="plan-grid relative min-h-[430px] overflow-hidden border bg-card p-3 sm:min-h-[520px] sm:p-6">
        <svg
          className="h-full min-h-[400px] w-full sm:min-h-[470px]"
          viewBox={`${-drawingMarginX} ${-drawingMarginY} ${model.width + drawingMarginX * 2} ${model.height + drawingMarginY * 2}`}
        >
          <title>{`${title} plan`}</title>
          <defs>
            <marker
              id={`load-arrow-${mode}`}
              markerWidth="7"
              markerHeight="7"
              refX="5"
              refY="3.5"
              orient="auto"
            >
              <path d="M0,0 L7,3.5 L0,7 Z" fill="var(--force)" />
            </marker>
            <filter
              id={`selected-glow-${mode}`}
              x="-50%"
              y="-50%"
              width="200%"
              height="200%"
            >
              <feDropShadow
                dx="0"
                dy="0"
                stdDeviation="2.2"
                floodColor="var(--selected)"
                floodOpacity="0.9"
              />
            </filter>
          </defs>

          <rect
            x="0"
            y="0"
            width={model.width}
            height={model.height}
            fill="var(--paper)"
            stroke="var(--drawing)"
            strokeWidth={0.8 * drawingUnit}
          />
          <path
            d={`M${model.width / 3} 0V${model.height} M${(model.width * 2) / 3} 0V${model.height} M0 ${model.height / 2}H${model.width}`}
            stroke="var(--grid-line)"
            strokeWidth={0.35 * drawingUnit}
            strokeDasharray={`${2 * drawingUnit} ${2 * drawingUnit}`}
          />
          <text
            x={model.width / 2}
            y={-drawingMarginY * 0.45}
            textAnchor="middle"
            className="dimension-label"
            style={{ fontSize: `${2.8 * drawingUnit}px` }}
          >
            {model.width.toFixed(0)} ft
          </text>
          <text
            x={-drawingMarginX * 0.5}
            y={model.height / 2}
            textAnchor="middle"
            className="dimension-label"
            style={{ fontSize: `${2.8 * drawingUnit}px` }}
            transform={`rotate(-90 ${-drawingMarginX * 0.5} ${model.height / 2})`}
          >
            {model.height.toFixed(0)} ft
          </text>

          {showLoads && analysis && (
            <line
              x1={analysis.centerOfRigidity.x}
              y1={analysis.centerOfRigidity.y}
              x2={model.massCenter.x}
              y2={model.massCenter.y}
              stroke="var(--eccentricity)"
              strokeWidth={0.8 * drawingUnit}
              strokeDasharray={`${2 * drawingUnit} ${1.5 * drawingUnit}`}
            />
          )}

          {model.elements.map((element) => {
            const result = analysis?.elements.find(
              (candidate) => candidate.id === element.id,
            );
            const selected = element.id === selectedId;
            const horizontal = isXResisting(element);
            const labelX = horizontal
              ? element.point.x
              : element.point.x + 5 * drawingUnit;
            const labelY = horizontal
              ? element.point.y - 5 * drawingUnit
              : element.point.y;
            const label =
              mode === 'geometry'
                ? `${element.name || 'Wall'} · ${Number.isFinite(element.stiffness) ? element.stiffness.toFixed(2) : 'invalid'}`
                : mode === 'results' && result
                  ? `${element.name || 'Wall'} ${signed(result.total)}`
                  : element.name || 'Wall';
            const validStiffness =
              Number.isFinite(element.stiffness) && element.stiffness > 0
                ? element.stiffness
                : 0.25;
            const wallStrokeWidth =
              (1.5 + Math.min(validStiffness, 10) * 0.5) * drawingUnit;
            return (
              <g
                key={element.id}
                className="plan-wall-focus cursor-pointer"
                onClick={() => onSelect(element.id)}
              >
                <line
                  x1={element.segment.start.x}
                  y1={element.segment.start.y}
                  x2={element.segment.end.x}
                  y2={element.segment.end.y}
                  stroke="transparent"
                  strokeWidth={9 * drawingUnit}
                  style={{ pointerEvents: 'stroke' }}
                />
                <line
                  x1={element.segment.start.x}
                  y1={element.segment.start.y}
                  x2={element.segment.end.x}
                  y2={element.segment.end.y}
                  stroke={selected ? 'var(--selected)' : 'var(--wall)'}
                  strokeWidth={
                    selected ? wallStrokeWidth + 2.4 * drawingUnit : wallStrokeWidth
                  }
                  strokeLinecap="square"
                  filter={selected ? `url(#selected-glow-${mode})` : undefined}
                  className="pointer-events-none transition-all"
                />
                <text
                  x={labelX}
                  y={labelY}
                  textAnchor={horizontal ? 'middle' : 'start'}
                  dominantBaseline="middle"
                  className="wall-label pointer-events-none"
                  fill={selected ? 'var(--selected)' : undefined}
                  style={{
                    fontSize: `${3 * drawingUnit}px`,
                    fontWeight: selected ? 800 : undefined,
                  }}
                >
                  {label}
                </text>
              </g>
            );
          })}

          {analysis && (
            <g
              transform={`translate(${analysis.centerOfRigidity.x} ${analysis.centerOfRigidity.y})`}
            >
              <circle
                r={3.4 * drawingUnit}
                fill="var(--paper)"
                stroke="var(--stiffness)"
                strokeWidth={1.2 * drawingUnit}
              />
              <path
                d={`M${-5 * drawingUnit} 0H${5 * drawingUnit} M0 ${-5 * drawingUnit}V${5 * drawingUnit}`}
                stroke="var(--stiffness)"
                strokeWidth={0.7 * drawingUnit}
              />
              <text
                x={5 * drawingUnit}
                y={-5 * drawingUnit}
                className="point-label"
                style={{ fontSize: `${2.8 * drawingUnit}px` }}
              >
                CR
              </text>
            </g>
          )}

          {showLoads && (
            <>
              <g transform={`translate(${pointToSvg(model.massCenter)})`}>
                <circle
                  r={3.1 * drawingUnit}
                  fill="var(--mass)"
                  stroke="var(--paper)"
                  strokeWidth={0.8 * drawingUnit}
                />
                <circle r={0.7 * drawingUnit} fill="var(--drawing)" />
                <text
                  x={5 * drawingUnit}
                  y={6 * drawingUnit}
                  className="point-label"
                  style={{ fontSize: `${2.8 * drawingUnit}px` }}
                >
                  COM
                </text>
              </g>
              {direction === 'X' ? (
                <g>
                  <line
                    x1={-drawingMarginX * 0.8}
                    y1={model.massCenter.y}
                    x2={model.width * 0.07}
                    y2={model.massCenter.y}
                    stroke="var(--force)"
                    strokeWidth={1.4 * drawingUnit}
                    markerEnd={`url(#load-arrow-${mode})`}
                  />
                  <text
                    x={-drawingMarginX * 0.8}
                    y={model.massCenter.y - 4 * drawingUnit}
                    className="load-label"
                    style={{ fontSize: `${2.8 * drawingUnit}px` }}
                  >
                    {forceMagnitude.toFixed(1)} kip
                  </text>
                </g>
              ) : (
                <g>
                  <line
                    x1={model.massCenter.x}
                    y1={model.height + drawingMarginY * 0.8}
                    x2={model.massCenter.x}
                    y2={model.height * 0.9}
                    stroke="var(--force)"
                    strokeWidth={1.4 * drawingUnit}
                    markerEnd={`url(#load-arrow-${mode})`}
                  />
                  <text
                    x={model.massCenter.x + 4 * drawingUnit}
                    y={model.height + drawingMarginY * 0.7}
                    className="load-label"
                    style={{ fontSize: `${2.8 * drawingUnit}px` }}
                  >
                    {forceMagnitude.toFixed(1)} kip
                  </text>
                </g>
              )}
            </>
          )}
        </svg>

        <div className="absolute bottom-3 left-3 flex items-center gap-2 border bg-card/95 px-2.5 py-2 text-xs text-muted-foreground shadow-sm sm:bottom-5 sm:left-5">
          <CircleDot className="size-3.5 text-primary" />
          {analysis
            ? mode === 'geometry'
              ? 'Select a wall to edit it'
              : mode === 'results'
                ? 'Select a wall to inspect its forces'
                : 'COM and force are entered directly'
            : 'Correct the model inputs to restore results'}
        </div>
      </div>
    </section>
  );
}

function ResultsTable({
  negative,
  positive,
  accidentalMode,
  accidentalMagnitude,
  selectedId,
  onSelect,
}: {
  negative: AnalysisResult;
  positive: AnalysisResult;
  accidentalMode: AccidentalMode;
  accidentalMagnitude: number;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <section className="border-b bg-card p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Complete wall-force schedule</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight">
            Negative, positive, and governing envelope
          </h2>
        </div>
        <Badge variant="outline">
          {accidentalMode === 'none'
            ? 'No accidental eccentricity'
            : `±${accidentalMagnitude.toFixed(2)} ft`}
        </Badge>
      </div>
      <Table className="text-xs">
        <TableHeader>
          <TableRow>
            <TableHead>Wall</TableHead>
            <TableHead>Dir.</TableHead>
            <TableHead className="text-right">k rel.</TableHead>
            <TableHead className="text-right">Direct</TableHead>
            <TableHead className="text-right">Inherent</TableHead>
            <TableHead className="text-right">Acc. −</TableHead>
            <TableHead className="text-right">Total −</TableHead>
            <TableHead className="text-right">Acc. +</TableHead>
            <TableHead className="text-right">Total +</TableHead>
            <TableHead className="text-right">|Governing|</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {negative.elements.map((negativeElement) => {
            const positiveElement = positive.elements.find(
              (element) => element.id === negativeElement.id,
            )!;
            const governing = Math.max(
              Math.abs(negativeElement.total),
              Math.abs(positiveElement.total),
            );
            return (
              <TableRow
                key={negativeElement.id}
                data-state={
                  selectedId === negativeElement.id ? 'selected' : undefined
                }
                className="cursor-pointer"
                onClick={() => onSelect(negativeElement.id)}
              >
                <TableCell className="font-medium">
                  {negativeElement.name}
                </TableCell>
                <TableCell>{negativeElement.direction}</TableCell>
                <TableCell className="text-right font-mono">
                  {negativeElement.relativeStiffness.toFixed(2)}
                </TableCell>
                <ForceCell value={negativeElement.direct} />
                <ForceCell value={negativeElement.inherentTorsion} />
                <ForceCell value={negativeElement.accidentalTorsion} />
                <ForceCell value={negativeElement.total} strong />
                <ForceCell value={positiveElement.accidentalTorsion} />
                <ForceCell value={positiveElement.total} strong />
                <TableCell className="text-right font-mono font-semibold text-primary">
                  {governing.toFixed(2)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <p className="mt-3 text-[11px] leading-5 text-muted-foreground">
        Forces are kip. Signed values follow each wall’s +X or +Y resisting
        direction. |Governing| is the larger absolute total from the two
        accidental-eccentricity cases.
      </p>
    </section>
  );
}

function ForceCell({
  value,
  strong = false,
}: {
  value: number;
  strong?: boolean;
}) {
  return (
    <TableCell
      className={`text-right font-mono ${strong ? 'font-semibold' : ''}`}
    >
      {signed(value, 2)}
    </TableCell>
  );
}

function EquilibriumPanel({
  analyses,
}: {
  analyses: { label: string; result: AnalysisResult }[];
}) {
  return (
    <section className="border-b bg-[var(--verification)] p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">Equilibrium verification</p>
          <h2 className="mt-1 text-lg font-semibold">
            Applied versus recovered actions
          </h2>
        </div>
        <p className="font-mono text-[10px] text-muted-foreground">
          Tolerance: max({EQUILIBRIUM_ABSOLUTE_TOLERANCE.toExponential(0)},
          scale × {EQUILIBRIUM_RELATIVE_TOLERANCE.toExponential(0)})
        </p>
      </div>
      <div
        className={`grid gap-4 ${analyses.length > 1 ? 'xl:grid-cols-2' : ''}`}
      >
        {analyses.map(({ label, result }) => (
          <div key={label} className="border bg-card/90 p-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">{label}</p>
              <Badge
                variant={
                  result.equilibrium.passes ? 'secondary' : 'destructive'
                }
              >
                {result.equilibrium.passes ? 'PASS' : 'FAIL'}
              </Badge>
            </div>
            <Table className="text-xs">
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead className="text-right">Applied</TableHead>
                  <TableHead className="text-right">Recovered</TableHead>
                  <TableHead className="text-right">Residual</TableHead>
                  <TableHead className="text-right">Check</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(['fx', 'fy', 'mz'] as const).map((key) => {
                  const component = result.equilibrium[key];
                  return (
                    <TableRow key={key}>
                      <TableCell className="font-medium">
                        {key === 'fx'
                          ? 'Fx (kip)'
                          : key === 'fy'
                            ? 'Fy (kip)'
                            : 'Mz (kip-ft)'}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {signed(component.applied, 3)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {signed(component.recovered, 3)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {component.residual.toExponential(2)}
                      </TableCell>
                      <TableCell
                        className={`text-right font-semibold ${component.passes ? 'text-[var(--success)]' : 'text-destructive'}`}
                      >
                        {component.passes ? 'PASS' : 'FAIL'}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ))}
      </div>
    </section>
  );
}

function SelectedWallInspection({
  selectedElement,
  current,
  negative,
  positive,
  caseMode,
  accidentalMagnitude,
}: {
  selectedElement: ResistingElement;
  current: AnalysisResult;
  negative: AnalysisResult;
  positive: AnalysisResult;
  caseMode: CaseMode;
  accidentalMagnitude: number;
}) {
  const result = current.elements.find(
    (element) => element.id === selectedElement.id,
  )!;
  const negativeResult = negative.elements.find(
    (element) => element.id === selectedElement.id,
  )!;
  const positiveResult = positive.elements.find(
    (element) => element.id === selectedElement.id,
  )!;
  const governing =
    Math.abs(negativeResult.total) >= Math.abs(positiveResult.total)
      ? negativeResult.total
      : positiveResult.total;
  const componentScale = Math.max(
    Math.abs(result.direct),
    Math.abs(result.inherentTorsion),
    Math.abs(result.accidentalTorsion),
    Math.abs(result.total),
    1,
  );
  return (
    <aside className="workspace-summary flex flex-col">
      <div className="border-b pb-5">
        <p className="eyebrow">Selected-wall inspection</p>
        <div className="mt-2 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {selectedElement.name}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {isXResisting(selectedElement) ? 'X' : 'Y'}-resisting · k rel.{' '}
              {selectedElement.stiffness.toFixed(2)}
            </p>
          </div>
          <output className="font-mono text-lg font-semibold text-primary">
            {caseMode === 'envelope'
              ? Math.abs(governing).toFixed(1)
              : signed(result.total)}
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              kip
            </span>
          </output>
        </div>
      </div>
      <div className="space-y-5 py-5">
        <ForceComponent
          label="Direct translation"
          value={result.direct}
          scale={componentScale}
          color="var(--direct)"
        />
        <ForceComponent
          label="Inherent torsion"
          value={result.inherentTorsion}
          scale={componentScale}
          color="var(--torsion)"
        />
        <ForceComponent
          label={`Accidental torsion (${signed(current.accidentalEccentricity)} ft)`}
          value={result.accidentalTorsion}
          scale={componentScale}
          color="var(--accidental)"
        />
        <div className="border-y py-4">
          <SummaryRow
            label={`Negative (−${accidentalMagnitude.toFixed(2)} ft)`}
            value={`${signed(negativeResult.total)} kip`}
          />
          <SummaryRow
            label={`Positive (+${accidentalMagnitude.toFixed(2)} ft)`}
            value={`${signed(positiveResult.total)} kip`}
          />
          <SummaryRow
            label="Absolute envelope"
            value={`${Math.abs(governing).toFixed(1)} kip`}
            emphasized
          />
        </div>
        <div>
          <p className="control-label mb-3">Why this changed</p>
          <ul className="space-y-2.5 text-xs leading-5 text-muted-foreground">
            <li className="flex gap-2">
              <ArrowRight className="mt-1 size-3 shrink-0 text-primary" />
              COM is {Math.abs(current.inherentEccentricity).toFixed(1)} ft from
              CR perpendicular to the load.
            </li>
            <li className="flex gap-2">
              <ArrowRight className="mt-1 size-3 shrink-0 text-primary" />
              This wall is{' '}
              {Math.hypot(
                selectedElement.point.x - current.centerOfRigidity.x,
                selectedElement.point.y - current.centerOfRigidity.y,
              ).toFixed(1)}{' '}
              ft from CR.
            </li>
            <li className="flex gap-2">
              <ArrowRight className="mt-1 size-3 shrink-0 text-primary" />
              Direct and torsional forces are combined by linear superposition.
            </li>
          </ul>
        </div>
      </div>
    </aside>
  );
}

function ForceComponent({
  label,
  value,
  scale,
  color,
}: {
  label: string;
  value: number;
  scale: number;
  color: string;
}) {
  const width = Math.max(2, (Math.abs(value) / scale) * 50);
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono font-medium">{signed(value)} kip</span>
      </div>
      <div className="relative h-2 bg-muted">
        <span className="absolute inset-y-[-2px] left-1/2 w-px bg-border" />
        <span
          className="absolute top-0 h-2 transition-all duration-200"
          style={{
            width: `${width}%`,
            left: value >= 0 ? '50%' : `${50 - width}%`,
            backgroundColor: color,
          }}
        />
      </div>
    </div>
  );
}

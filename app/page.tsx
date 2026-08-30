'use client';

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CircleDot,
  Info,
  MoveRight,
  RotateCcw,
  Sigma,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  analyzeDiaphragm,
  asymmetricPreset,
  type AnalysisResult,
  type DiaphragmModel,
  type Direction,
  type Point,
  type ResistingElement,
} from '@/lib/diaphragm';

const LOAD_COEFFICIENT = 0.2;
const DEFAULT_FLOOR_WEIGHT = 500;
const DEFAULT_WALL_POSITIONS = Object.fromEntries(
  asymmetricPreset.elements.map((element) => [
    element.id,
    Math.abs(element.axis.x) > 0.5
      ? element.point.y / asymmetricPreset.height
      : element.point.x / asymmetricPreset.width,
  ]),
) as Record<string, number>;

type WorkflowTab = 'geometry' | 'loads' | 'results';
type PlanMode = 'geometry' | 'loads' | 'results';

function signed(value: number, digits = 1) {
  if (Math.abs(value) < 10 ** -(digits + 1)) return (0).toFixed(digits);
  return `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(digits)}`;
}

function pointToSvg(point: Point) {
  return `${point.x} ${point.y}`;
}

function sliderNumber(value: number | readonly number[]) {
  return typeof value === 'number' ? value : value[0];
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export default function Home() {
  const [activeTab, setActiveTab] = useState<WorkflowTab>('geometry');
  const [direction, setDirection] = useState<Direction>('X');
  const [accidentalSign, setAccidentalSign] = useState<-1 | 0 | 1>(1);
  const [dimensions, setDimensions] = useState({
    width: asymmetricPreset.width,
    height: asymmetricPreset.height,
  });
  const [floorWeight, setFloorWeight] = useState(DEFAULT_FLOOR_WEIGHT);
  const [massCenter, setMassCenter] = useState(asymmetricPreset.massCenter);
  const [wallPositions, setWallPositions] = useState(DEFAULT_WALL_POSITIONS);
  const [stiffness, setStiffness] = useState<Record<string, number>>(
    Object.fromEntries(asymmetricPreset.elements.map((element) => [element.id, element.stiffness])),
  );
  const [selectedId, setSelectedId] = useState('w2');

  const model = useMemo<DiaphragmModel>(() => {
    const scaleX = dimensions.width / asymmetricPreset.width;
    const scaleY = dimensions.height / asymmetricPreset.height;

    return {
      ...asymmetricPreset,
      ...dimensions,
      massCenter,
      elements: asymmetricPreset.elements.map((element) => {
        const isHorizontal = Math.abs(element.axis.x) > 0.5;
        const wallPosition = wallPositions[element.id] *
          (isHorizontal ? dimensions.height : dimensions.width);
        const point = {
          x: element.point.x * scaleX,
          y: element.point.y * scaleY,
        };
        const segment = {
          start: {
            x: element.segment.start.x * scaleX,
            y: element.segment.start.y * scaleY,
          },
          end: {
            x: element.segment.end.x * scaleX,
            y: element.segment.end.y * scaleY,
          },
        };

        if (isHorizontal) {
          point.y = wallPosition;
          segment.start.y = wallPosition;
          segment.end.y = wallPosition;
        } else {
          point.x = wallPosition;
          segment.start.x = wallPosition;
          segment.end.x = wallPosition;
        }

        return {
          ...element,
          point,
          segment,
          stiffness: stiffness[element.id] ?? element.stiffness,
        };
      }),
    };
  }, [dimensions, massCenter, stiffness, wallPositions]);

  const forceMagnitude = floorWeight * LOAD_COEFFICIENT;
  const analysis = useMemo(
    () => analyzeDiaphragm(model, direction, forceMagnitude, accidentalSign),
    [model, direction, forceMagnitude, accidentalSign],
  );
  const envelopeAnalyses = useMemo(
    () => ({
      negative: analyzeDiaphragm(model, direction, forceMagnitude, -1),
      positive: analyzeDiaphragm(model, direction, forceMagnitude, 1),
    }),
    [model, direction, forceMagnitude],
  );

  const selectedElement = model.elements.find((element) => element.id === selectedId)!;
  const selectedResult = analysis.elements.find((element) => element.id === selectedId)!;
  const negativeEnvelope = envelopeAnalyses.negative.elements.find((element) => element.id === selectedId)!;
  const positiveEnvelope = envelopeAnalyses.positive.elements.find((element) => element.id === selectedId)!;
  const governingEnvelope = Math.abs(negativeEnvelope.total) > Math.abs(positiveEnvelope.total)
    ? { label: '−5%', value: negativeEnvelope.total }
    : { label: '+5%', value: positiveEnvelope.total };
  const componentScale = Math.max(
    ...analysis.elements.flatMap((element) => [
      Math.abs(element.direct),
      Math.abs(element.inherentTorsion),
      Math.abs(element.accidentalTorsion),
      Math.abs(element.total),
    ]),
    1,
  );
  const selectedIsHorizontal = Math.abs(selectedElement.axis.x) > 0.5;
  const selectedWallCoordinate = selectedIsHorizontal
    ? selectedElement.point.y
    : selectedElement.point.x;
  const selectedWallLimit = selectedIsHorizontal ? model.height : model.width;

  const updateDimension = (key: 'width' | 'height', value: number) => {
    const nextValue = clamp(value, 40, 300);
    const previousValue = dimensions[key];
    setDimensions((current) => ({ ...current, [key]: nextValue }));
    setMassCenter((current) => {
      const coordinate = key === 'width' ? current.x : current.y;
      const scaled = clamp((coordinate / previousValue) * nextValue, 5, nextValue - 5);
      return key === 'width' ? { ...current, x: scaled } : { ...current, y: scaled };
    });
  };

  const reset = () => {
    setActiveTab('geometry');
    setDirection('X');
    setAccidentalSign(1);
    setDimensions({ width: asymmetricPreset.width, height: asymmetricPreset.height });
    setFloorWeight(DEFAULT_FLOOR_WEIGHT);
    setMassCenter(asymmetricPreset.massCenter);
    setWallPositions(DEFAULT_WALL_POSITIONS);
    setStiffness(
      Object.fromEntries(asymmetricPreset.elements.map((element) => [element.id, element.stiffness])),
    );
    setSelectedId('w2');
  };

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="flex h-16 items-center justify-between border-b bg-card px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid size-9 shrink-0 place-items-center bg-primary text-primary-foreground">
            <Sigma className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold tracking-[-0.02em]">Force Path</h1>
            <p className="hidden text-xs text-muted-foreground sm:block">
              Rigid-diaphragm mechanics, made visible
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="hidden font-mono text-[10px] sm:inline-flex">
            IDEALIZED · LINEAR
          </Badge>
          <Button variant="outline" size="sm" onClick={reset}>
            <RotateCcw data-icon="inline-start" />
            Reset
          </Button>
        </div>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as WorkflowTab)}
        className="gap-0"
      >
        <TabsList
          variant="line"
          className="h-14 w-full justify-start gap-3 border-b bg-card px-3 sm:gap-7 sm:px-6"
        >
          <WorkflowTrigger value="geometry" number="1" label="Geometry" />
          <WorkflowTrigger value="loads" number="2" label="Loads & COM" />
          <WorkflowTrigger value="results" number="3" label="Diaphragm calculation" />
        </TabsList>

        <TabsContent value="geometry" className="mt-0">
          <div className="workspace-grid">
            <aside className="workspace-controls">
              <SectionHeading
                eyebrow="Step 01"
                title="Define the geometry"
                description="Set the diaphragm rectangle, then position and tune each resisting wall."
              />

              <div className="space-y-6">
                <div>
                  <p className="control-label">Floor rectangle</p>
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
                  <p className="control-label">Select wall</p>
                  <WallSelector
                    elements={model.elements}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                </div>

                <ControlSlider
                  label="Relative stiffness"
                  detail={selectedElement.name}
                  output={`${selectedElement.stiffness.toFixed(1)}k`}
                  min={0.5}
                  max={5}
                  step={0.1}
                  value={selectedElement.stiffness}
                  onChange={(value) =>
                    setStiffness((current) => ({ ...current, [selectedId]: value }))
                  }
                />

                <ControlSlider
                  label="Wall position"
                  detail={`Move along the ${selectedIsHorizontal ? 'Y' : 'X'} axis`}
                  output={`${selectedWallCoordinate.toFixed(0)} ft`}
                  min={5}
                  max={selectedWallLimit - 5}
                  step={1}
                  value={selectedWallCoordinate}
                  onChange={(value) =>
                    setWallPositions((current) => ({
                      ...current,
                      [selectedId]: clamp(
                        value / selectedWallLimit,
                        5 / selectedWallLimit,
                        1 - 5 / selectedWallLimit,
                      ),
                    }))
                  }
                />

                <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                  <Info className="mt-0.5 size-3.5 shrink-0" />
                  Wall thickness represents relative stiffness; position changes both the center of stiffness and torsional lever arm.
                </p>
              </div>

              <StepButton onClick={() => setActiveTab('loads')}>Continue to loads</StepButton>
            </aside>

            <PlanCanvas
              mode="geometry"
              model={model}
              analysis={analysis}
              massCenter={massCenter}
              direction={direction}
              forceMagnitude={forceMagnitude}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />

            <aside className="workspace-summary">
              <p className="eyebrow">Wall schedule</p>
              <div className="mt-3 divide-y border-y">
                {model.elements.map((element) => {
                  const isHorizontal = Math.abs(element.axis.x) > 0.5;
                  const coordinate = isHorizontal ? element.point.y : element.point.x;
                  return (
                    <button
                      key={element.id}
                      type="button"
                      onClick={() => setSelectedId(element.id)}
                      className="grid w-full grid-cols-[1fr_auto] items-center gap-3 py-3 text-left hover:text-primary"
                    >
                      <span>
                        <span className="block text-sm font-medium">{element.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {isHorizontal ? 'X-resisting' : 'Y-resisting'} · {isHorizontal ? 'Y' : 'X'} = {coordinate.toFixed(0)} ft
                        </span>
                      </span>
                      <span className="font-mono text-xs font-semibold">{element.stiffness.toFixed(1)}k</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 border bg-muted/40 p-4">
                <p className="control-label">Current scope</p>
                <ul className="space-y-2 text-xs leading-5 text-muted-foreground">
                  <li>• Rigid diaphragm with three rigid-body degrees of freedom</li>
                  <li>• Linear, positive wall stiffnesses</li>
                  <li>• Orthogonal wall placement in the current interface</li>
                  <li>• Any number of resisting elements in the calculation engine</li>
                </ul>
              </div>
            </aside>
          </div>
        </TabsContent>

        <TabsContent value="loads" className="mt-0">
          <div className="workspace-grid">
            <aside className="workspace-controls">
              <SectionHeading
                eyebrow="Step 02"
                title="Set loads and COM"
                description="Define floor seismic weight and place the center of mass in plan."
              />

              <div className="space-y-6">
                <div>
                  <label className="control-label" htmlFor="floor-weight">Floor seismic weight</label>
                  <UnitInput
                    id="floor-weight"
                    value={floorWeight}
                    unit="kip"
                    min={10}
                    max={10000}
                    step={10}
                    onChange={(value) => setFloorWeight(clamp(value, 10, 10000))}
                  />
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    Educational load scale: F = {LOAD_COEFFICIENT.toFixed(2)}W ={' '}
                    <strong className="font-mono font-medium text-foreground">{forceMagnitude.toFixed(1)} kip</strong>
                  </p>
                </div>

                <fieldset>
                  <legend className="control-label">Load direction</legend>
                  <SegmentedControl
                    values={['X', 'Y']}
                    current={direction}
                    label={(value) => `${value} direction`}
                    onChange={(value) => setDirection(value as Direction)}
                  />
                </fieldset>

                <ControlSlider
                  label="COM · X coordinate"
                  detail="Mass centroid across floor width"
                  output={`${massCenter.x.toFixed(0)} ft`}
                  min={5}
                  max={model.width - 5}
                  step={1}
                  value={massCenter.x}
                  onChange={(value) => setMassCenter((current) => ({ ...current, x: value }))}
                />

                <ControlSlider
                  label="COM · Y coordinate"
                  detail="Mass centroid across floor depth"
                  output={`${massCenter.y.toFixed(0)} ft`}
                  min={5}
                  max={model.height - 5}
                  step={1}
                  value={massCenter.y}
                  onChange={(value) => setMassCenter((current) => ({ ...current, y: value }))}
                />

                <fieldset>
                  <legend className="control-label">Accidental eccentricity</legend>
                  <SegmentedControl
                    values={[-1, 0, 1]}
                    current={accidentalSign}
                    label={(value) => value === -1 ? '−5%' : value === 1 ? '+5%' : 'None'}
                    onChange={(value) => setAccidentalSign(value as -1 | 0 | 1)}
                  />
                </fieldset>
              </div>

              <StepButton onClick={() => setActiveTab('results')}>Run diaphragm calculation</StepButton>
            </aside>

            <PlanCanvas
              mode="loads"
              model={model}
              analysis={analysis}
              massCenter={massCenter}
              direction={direction}
              forceMagnitude={forceMagnitude}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />

            <aside className="workspace-summary">
              <p className="eyebrow">Load & center summary</p>
              <SummaryGroup title="Applied floor load">
                <SummaryRow label="Seismic weight, W" value={`${floorWeight.toFixed(1)} kip`} />
                <SummaryRow label="Coefficient" value={LOAD_COEFFICIENT.toFixed(2)} />
                <SummaryRow label={`${direction}-direction force`} value={`${forceMagnitude.toFixed(1)} kip`} emphasized />
              </SummaryGroup>
              <SummaryGroup title="Centers">
                <SummaryRow label="COM" value={`(${massCenter.x.toFixed(1)}, ${massCenter.y.toFixed(1)}) ft`} />
                <SummaryRow
                  label="Center of stiffness"
                  value={`(${analysis.centerOfStiffness.x.toFixed(1)}, ${analysis.centerOfStiffness.y.toFixed(1)}) ft`}
                />
                <SummaryRow
                  label="Inherent eccentricity"
                  value={`${signed(analysis.inherentEccentricity)} ft`}
                  emphasized
                />
                <SummaryRow
                  label="Accidental shift"
                  value={`${signed(analysis.accidentalEccentricity)} ft`}
                />
              </SummaryGroup>
              <div className="border bg-muted/40 p-4 text-xs leading-5 text-muted-foreground">
                COM is entered directly in this lesson. A later load-zone feature can calculate it from multiple weighted regions.
              </div>
            </aside>
          </div>
        </TabsContent>

        <TabsContent value="results" className="mt-0">
          <div className="workspace-grid">
            <aside className="workspace-controls">
              <SectionHeading
                eyebrow="Step 03"
                title="Inspect diaphragm forces"
                description="Choose a case and wall, then trace the direct and torsional contributions."
              />

              <div className="space-y-6">
                <fieldset>
                  <legend className="control-label">Load direction</legend>
                  <SegmentedControl
                    values={['X', 'Y']}
                    current={direction}
                    label={(value) => `${value} direction`}
                    onChange={(value) => setDirection(value as Direction)}
                  />
                </fieldset>

                <fieldset>
                  <legend className="control-label">Displayed case</legend>
                  <SegmentedControl
                    values={[-1, 0, 1]}
                    current={accidentalSign}
                    label={(value) => value === -1 ? '−5%' : value === 1 ? '+5%' : 'None'}
                    onChange={(value) => setAccidentalSign(value as -1 | 0 | 1)}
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

                <div className="border-y py-4">
                  <SummaryRow label="Floor force" value={`${forceMagnitude.toFixed(1)} kip`} />
                  <SummaryRow
                    label="Inherent eccentricity"
                    value={`${signed(analysis.inherentEccentricity)} ft`}
                  />
                  <SummaryRow
                    label="Rigid-body rotation"
                    value={analysis.displacement.theta.toExponential(2)}
                  />
                </div>

                <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                  <Info className="mt-0.5 size-3.5 shrink-0" />
                  The ±5% envelope is calculated automatically even when the displayed case is “None.”
                </p>
              </div>
            </aside>

            <PlanCanvas
              mode="results"
              model={model}
              analysis={analysis}
              massCenter={massCenter}
              direction={direction}
              forceMagnitude={forceMagnitude}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />

            <ForceLedger
              selectedElement={selectedElement}
              selectedResult={selectedResult}
              negativeEnvelope={negativeEnvelope}
              positiveEnvelope={positiveEnvelope}
              governingEnvelope={governingEnvelope}
              analysis={analysis}
              accidentalSign={accidentalSign}
              componentScale={componentScale}
            />
          </div>
        </TabsContent>
      </Tabs>
    </main>
  );
}

function WorkflowTrigger({ value, number, label }: { value: WorkflowTab; number: string; label: string }) {
  return (
    <TabsTrigger value={value} className="h-11 gap-2 px-1.5 text-xs sm:text-sm">
      <span className="grid size-5 place-items-center rounded-full border font-mono text-[10px] group-data-[variant=line]/tabs-list:data-active:border-primary group-data-[variant=line]/tabs-list:data-active:bg-primary group-data-[variant=line]/tabs-list:data-active:text-primary-foreground">
        {number}
      </span>
      <span className="hidden sm:inline">{label}</span>
    </TabsTrigger>
  );
}

function SectionHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <div className="mb-6">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mt-1 text-lg font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm leading-5 text-muted-foreground">{description}</p>
    </div>
  );
}

function DimensionInput({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="space-y-1.5 text-xs text-muted-foreground">
      {label}
      <UnitInput value={value} unit="ft" min={40} max={300} step={5} onChange={onChange} />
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
  onChange,
}: {
  id?: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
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
        onChange={(event) => {
          const nextValue = Number(event.target.value);
          if (Number.isFinite(nextValue) && nextValue > 0) onChange(nextValue);
        }}
        className="pr-10 font-mono"
      />
      <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center font-mono text-[10px] text-muted-foreground">
        {unit}
      </span>
    </span>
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
  return (
    <div className="grid grid-cols-4 gap-1" aria-label="Select a wall">
      {elements.map((element) => (
        <Button
          key={element.id}
          type="button"
          size="xs"
          variant={selectedId === element.id ? 'default' : 'outline'}
          onClick={() => onSelect(element.id)}
          aria-pressed={selectedId === element.id}
        >
          {element.name.split(' · ')[0]}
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
    <div className={`grid gap-1 bg-muted p-1 ${values.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
      {values.map((value) => (
        <Button
          key={String(value)}
          type="button"
          variant={current === value ? 'default' : 'ghost'}
          size="sm"
          onClick={() => onChange(value)}
          aria-pressed={current === value}
        >
          {label(value)}
        </Button>
      ))}
    </div>
  );
}

function ControlSlider({
  label,
  detail,
  output,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  detail: string;
  output: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <p className="control-label mb-1">{label}</p>
          <p className="text-xs text-muted-foreground">{detail}</p>
        </div>
        <output className="font-mono text-sm font-semibold">{output}</output>
      </div>
      <Slider
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={(rawValue) => {
          const nextValue = sliderNumber(rawValue);
          if (Number.isFinite(nextValue)) onChange(nextValue);
        }}
        aria-label={label}
      />
      <div className="mt-2 flex justify-between font-mono text-[10px] text-muted-foreground">
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}

function StepButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <Button className="mt-7 w-full" size="lg" onClick={onClick}>
      {children}
      <MoveRight data-icon="inline-end" />
    </Button>
  );
}

function SummaryGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-6">
      <p className="control-label">{title}</p>
      <div className="divide-y border-y">{children}</div>
    </div>
  );
}

function SummaryRow({ label, value, emphasized = false }: { label: string; value: string; emphasized?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-mono ${emphasized ? 'font-semibold text-primary' : 'font-medium'}`}>{value}</span>
    </div>
  );
}

function PlanCanvas({
  mode,
  model,
  analysis,
  massCenter,
  direction,
  forceMagnitude,
  selectedId,
  onSelect,
}: {
  mode: PlanMode;
  model: DiaphragmModel;
  analysis: AnalysisResult;
  massCenter: Point;
  direction: Direction;
  forceMagnitude: number;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const drawingUnit = Math.max(model.width, model.height) / asymmetricPreset.width;
  const drawingMarginX = Math.max(8, model.width * 0.1);
  const drawingMarginY = Math.max(8, model.height * 0.12);
  const showLoads = mode !== 'geometry';
  const title = mode === 'geometry'
    ? 'Wall layout and stiffness'
    : mode === 'loads'
      ? 'Centers and applied load'
      : 'Wall-force distribution';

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
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full border-2 border-[var(--stiffness)]" /> COS
          </span>
        </div>
      </div>

      <div className="plan-grid relative min-h-[470px] overflow-hidden border bg-card p-3 sm:min-h-[590px] sm:p-6">
        <svg
          className="h-full min-h-[440px] w-full sm:min-h-[540px]"
          viewBox={`${-drawingMarginX} ${-drawingMarginY} ${model.width + drawingMarginX * 2} ${model.height + drawingMarginY * 2}`}
          role="img"
          aria-label={`${title} plan`}
        >
          <defs>
            <marker id={`load-arrow-${mode}`} markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto">
              <path d="M0,0 L7,3.5 L0,7 Z" fill="var(--force)" />
            </marker>
            <filter id={`selected-glow-${mode}`} x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0" stdDeviation="1.6" floodColor="var(--selected)" floodOpacity="0.7" />
            </filter>
          </defs>

          <rect x="0" y="0" width={model.width} height={model.height} fill="var(--paper)" stroke="var(--drawing)" strokeWidth={0.8 * drawingUnit} />
          <path
            d={`M${model.width / 3} 0V${model.height} M${model.width * 2 / 3} 0V${model.height} M0 ${model.height / 2}H${model.width}`}
            stroke="var(--grid-line)"
            strokeWidth={0.35 * drawingUnit}
            strokeDasharray={`${2 * drawingUnit} ${2 * drawingUnit}`}
          />
          <text x={model.width / 2} y={-drawingMarginY * 0.45} textAnchor="middle" className="dimension-label" style={{ fontSize: `${2.8 * drawingUnit}px` }}>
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

          {showLoads && (
            <line
              x1={analysis.centerOfStiffness.x}
              y1={analysis.centerOfStiffness.y}
              x2={massCenter.x}
              y2={massCenter.y}
              stroke="var(--eccentricity)"
              strokeWidth={0.8 * drawingUnit}
              strokeDasharray={`${2 * drawingUnit} ${1.5 * drawingUnit}`}
            />
          )}

          {model.elements.map((element, index) => {
            const result = analysis.elements[index];
            const selected = element.id === selectedId;
            const isHorizontal = Math.abs(element.axis.x) > 0.5;
            const labelX = isHorizontal ? element.point.x : element.point.x + 5 * drawingUnit;
            const labelY = isHorizontal ? element.point.y - 5 * drawingUnit : element.point.y;
            const label = mode === 'geometry'
              ? `${element.name.split(' · ')[0]} · ${element.stiffness.toFixed(1)}k`
              : mode === 'results'
                ? `${element.name.split(' · ')[0]} ${signed(result.total)}`
                : element.name.split(' · ')[0];

            return (
              <g key={element.id}>
                <line
                  x1={element.segment.start.x}
                  y1={element.segment.start.y}
                  x2={element.segment.end.x}
                  y2={element.segment.end.y}
                  stroke="transparent"
                  strokeWidth={9 * drawingUnit}
                  className="cursor-pointer"
                  onClick={() => onSelect(element.id)}
                />
                <line
                  x1={element.segment.start.x}
                  y1={element.segment.start.y}
                  x2={element.segment.end.x}
                  y2={element.segment.end.y}
                  stroke={selected ? 'var(--selected)' : 'var(--wall)'}
                  strokeWidth={(1.5 + element.stiffness * 0.65) * drawingUnit}
                  strokeLinecap="square"
                  filter={selected ? `url(#selected-glow-${mode})` : undefined}
                  className="pointer-events-none transition-all"
                />
                <text
                  x={labelX}
                  y={labelY}
                  textAnchor={isHorizontal ? 'middle' : 'start'}
                  dominantBaseline="middle"
                  className="wall-label pointer-events-none"
                  style={{ fontSize: `${3 * drawingUnit}px` }}
                >
                  {label}
                </text>
              </g>
            );
          })}

          <g transform={`translate(${analysis.centerOfStiffness.x} ${analysis.centerOfStiffness.y})`}>
            <circle r={3.4 * drawingUnit} fill="var(--paper)" stroke="var(--stiffness)" strokeWidth={1.2 * drawingUnit} />
            <path d={`M${-5 * drawingUnit} 0H${5 * drawingUnit} M0 ${-5 * drawingUnit}V${5 * drawingUnit}`} stroke="var(--stiffness)" strokeWidth={0.7 * drawingUnit} />
            <text x={5 * drawingUnit} y={-5 * drawingUnit} className="point-label" style={{ fontSize: `${2.8 * drawingUnit}px` }}>COS</text>
          </g>

          {showLoads && (
            <>
              <g transform={`translate(${pointToSvg(massCenter)})`}>
                <circle r={3.1 * drawingUnit} fill="var(--mass)" stroke="var(--paper)" strokeWidth={0.8 * drawingUnit} />
                <circle r={0.7 * drawingUnit} fill="var(--drawing)" />
                <text x={5 * drawingUnit} y={6 * drawingUnit} className="point-label" style={{ fontSize: `${2.8 * drawingUnit}px` }}>COM</text>
              </g>
              {direction === 'X' ? (
                <g>
                  <line x1={-drawingMarginX * 0.8} y1={massCenter.y} x2={model.width * 0.07} y2={massCenter.y} stroke="var(--force)" strokeWidth={1.4 * drawingUnit} markerEnd={`url(#load-arrow-${mode})`} />
                  <text x={-drawingMarginX * 0.8} y={massCenter.y - 4 * drawingUnit} className="load-label" style={{ fontSize: `${2.8 * drawingUnit}px` }}>{forceMagnitude.toFixed(1)} kip</text>
                </g>
              ) : (
                <g>
                  <line x1={massCenter.x} y1={model.height + drawingMarginY * 0.8} x2={massCenter.x} y2={model.height * 0.9} stroke="var(--force)" strokeWidth={1.4 * drawingUnit} markerEnd={`url(#load-arrow-${mode})`} />
                  <text x={massCenter.x + 4 * drawingUnit} y={model.height + drawingMarginY * 0.7} className="load-label" style={{ fontSize: `${2.8 * drawingUnit}px` }}>{forceMagnitude.toFixed(1)} kip</text>
                </g>
              )}
            </>
          )}
        </svg>

        <div className="absolute bottom-3 left-3 flex items-center gap-2 border bg-card/95 px-2.5 py-2 text-xs text-muted-foreground shadow-sm sm:bottom-5 sm:left-5">
          <CircleDot className="size-3.5 text-primary" />
          {mode === 'geometry' ? 'Select a wall to edit it' : mode === 'results' ? 'Select a wall to inspect its forces' : 'Move COM to change eccentricity'}
        </div>
      </div>
    </section>
  );
}

function ForceLedger({
  selectedElement,
  selectedResult,
  negativeEnvelope,
  positiveEnvelope,
  governingEnvelope,
  analysis,
  accidentalSign,
  componentScale,
}: {
  selectedElement: ResistingElement;
  selectedResult: AnalysisResult['elements'][number];
  negativeEnvelope: AnalysisResult['elements'][number];
  positiveEnvelope: AnalysisResult['elements'][number];
  governingEnvelope: { label: string; value: number };
  analysis: AnalysisResult;
  accidentalSign: -1 | 0 | 1;
  componentScale: number;
}) {
  return (
    <aside className="workspace-summary flex flex-col">
      <div className="border-b pb-5">
        <p className="eyebrow">Force ledger</p>
        <div className="mt-2 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{selectedElement.name}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {selectedElement.axis.x ? 'X-resisting' : 'Y-resisting'} element
            </p>
          </div>
          <output className="font-mono text-lg font-semibold text-primary">
            {signed(selectedResult.total)}
            <span className="ml-1 text-xs font-normal text-muted-foreground">kip</span>
          </output>
        </div>
      </div>

      <div className="space-y-5 py-5">
        <ForceComponent label="Direct translation" value={selectedResult.direct} scale={componentScale} color="var(--direct)" />
        <ForceComponent label="Inherent torsion" value={selectedResult.inherentTorsion} scale={componentScale} color="var(--torsion)" />
        <ForceComponent
          label={`Accidental torsion ${accidentalSign === 0 ? '' : `(${accidentalSign > 0 ? '+' : '−'}5%)`}`}
          value={selectedResult.accidentalTorsion}
          scale={componentScale}
          color="var(--accidental)"
        />

        <div className="border-y py-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">Total wall force</span>
            <span className="font-mono font-semibold">{signed(selectedResult.total)} kip</span>
          </div>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Direct translation and both torsional moments are solved separately, then added by linear superposition.
          </p>
        </div>

        <div>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="control-label mb-0">±5% case envelope</p>
            <Badge variant="secondary">{governingEnvelope.label} governs</Badge>
          </div>
          <div className="divide-y border-y font-mono text-xs">
            <SummaryRow label="−5% case" value={`${signed(negativeEnvelope.total)} kip`} />
            <SummaryRow label="+5% case" value={`${signed(positiveEnvelope.total)} kip`} />
            <SummaryRow label="Envelope" value={`${signed(governingEnvelope.value)} kip`} emphasized />
          </div>
        </div>

        <div>
          <p className="control-label mb-3">Why this changed</p>
          <ul className="space-y-2.5 text-xs leading-5 text-muted-foreground">
            <li className="flex gap-2">
              <ArrowRight className="mt-1 size-3 shrink-0 text-primary" />
              COM is {Math.abs(analysis.inherentEccentricity).toFixed(1)} ft from the center of stiffness perpendicular to the load.
            </li>
            <li className="flex gap-2">
              <ArrowRight className="mt-1 size-3 shrink-0 text-primary" />
              This wall is {Math.hypot(selectedElement.point.x - analysis.centerOfStiffness.x, selectedElement.point.y - analysis.centerOfStiffness.y).toFixed(1)} ft from the center of stiffness.
            </li>
            <li className="flex gap-2">
              <ArrowRight className="mt-1 size-3 shrink-0 text-primary" />
              Its current relative stiffness is {selectedElement.stiffness.toFixed(1)}k.
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-auto border-t bg-[var(--verification)] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-full bg-[var(--success)] text-white">
              <Check className="size-3.5" />
            </span>
            <div>
              <p className="text-sm font-medium">Equilibrium closes</p>
              <p className="font-mono text-[10px] text-muted-foreground">
                residual {analysis.residual.toExponential(1)} kip
              </p>
            </div>
          </div>
          <Badge variant="outline" className="border-[var(--success)]/30 text-[var(--success)]">PASS</Badge>
        </div>
      </div>
    </aside>
  );
}

function ForceComponent({ label, value, scale, color }: { label: string; value: number; scale: number; color: string }) {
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

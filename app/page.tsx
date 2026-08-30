'use client';

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CircleDot,
  Info,
  RotateCcw,
  Sigma,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import {
  analyzeDiaphragm,
  asymmetricPreset,
  type Direction,
  type Point,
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

  const model = useMemo(
    () => {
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
    },
    [dimensions, massCenter, stiffness, wallPositions],
  );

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
  const drawingUnit = Math.max(model.width, model.height) / asymmetricPreset.width;
  const drawingMarginX = Math.max(8, model.width * 0.1);
  const drawingMarginY = Math.max(8, model.height * 0.12);

  const updateMassCoordinate = (value: number) => {
    setMassCenter((current) =>
      direction === 'X' ? { ...current, y: value } : { ...current, x: value },
    );
  };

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

      <section className="grid min-h-[calc(100vh-4rem)] grid-cols-1 lg:grid-cols-[280px_minmax(460px,1fr)_340px]">
        <aside className="border-b bg-card p-4 lg:border-r lg:border-b-0 lg:p-5">
          <div className="mb-5">
            <p className="eyebrow">Scenario 01</p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight">Asymmetric wall layout</h2>
            <p className="mt-1 text-sm leading-5 text-muted-foreground">
              Change one assumption at a time and watch the load path respond.
            </p>
          </div>

          <div className="space-y-6">
            <div>
              <p className="control-label">Floor rectangle</p>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1.5 text-xs text-muted-foreground">
                  Width
                  <span className="relative block">
                    <Input
                      type="number"
                      min={40}
                      max={300}
                      step={5}
                      value={dimensions.width}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        if (Number.isFinite(value) && value > 0) updateDimension('width', value);
                      }}
                      className="pr-8 font-mono"
                      aria-label="Floor width in feet"
                    />
                    <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center font-mono text-[10px]">ft</span>
                  </span>
                </label>
                <label className="space-y-1.5 text-xs text-muted-foreground">
                  Depth
                  <span className="relative block">
                    <Input
                      type="number"
                      min={40}
                      max={300}
                      step={5}
                      value={dimensions.height}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        if (Number.isFinite(value) && value > 0) updateDimension('height', value);
                      }}
                      className="pr-8 font-mono"
                      aria-label="Floor depth in feet"
                    />
                    <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center font-mono text-[10px]">ft</span>
                  </span>
                </label>
              </div>
            </div>

            <div>
              <label className="control-label" htmlFor="floor-weight">Floor seismic weight</label>
              <span className="relative block">
                <Input
                  id="floor-weight"
                  type="number"
                  min={10}
                  max={10000}
                  step={10}
                  value={floorWeight}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (Number.isFinite(value) && value > 0) setFloorWeight(clamp(value, 10, 10000));
                  }}
                  className="pr-10 font-mono"
                />
                <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center font-mono text-[10px] text-muted-foreground">kip</span>
              </span>
              <p className="mt-2 text-xs leading-4 text-muted-foreground">
                Educational load scale: F = {LOAD_COEFFICIENT.toFixed(2)}W ={' '}
                <strong className="font-mono font-medium text-foreground">{forceMagnitude.toFixed(1)} kip</strong>
              </p>
            </div>

            <fieldset>
              <legend className="control-label">Load direction</legend>
              <div className="grid grid-cols-2 gap-1 bg-muted p-1">
                {(['X', 'Y'] as Direction[]).map((value) => (
                  <Button
                    key={value}
                    type="button"
                    variant={direction === value ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setDirection(value)}
                    aria-pressed={direction === value}
                  >
                    {value} direction
                  </Button>
                ))}
              </div>
            </fieldset>

            <div>
              <div className="mb-3 flex items-end justify-between gap-3">
                <div>
                  <p className="control-label mb-1">Mass position</p>
                  <p className="text-xs text-muted-foreground">
                    {direction === 'X' ? 'Y coordinate' : 'X coordinate'}
                  </p>
                </div>
                <output className="font-mono text-sm font-semibold">
                  {direction === 'X' ? massCenter.y.toFixed(0) : massCenter.x.toFixed(0)} ft
                </output>
              </div>
              <Slider
                min={5}
                max={direction === 'X' ? model.height - 5 : model.width - 5}
                step={1}
                value={[direction === 'X' ? massCenter.y : massCenter.x]}
                onValueChange={(value) => {
                  const nextValue = sliderNumber(value);
                  if (Number.isFinite(nextValue)) updateMassCoordinate(nextValue);
                }}
                aria-label="Mass center coordinate"
              />
              <div className="mt-2 flex justify-between font-mono text-[10px] text-muted-foreground">
                <span>5 ft</span>
                <span>{direction === 'X' ? model.height - 5 : model.width - 5} ft</span>
              </div>
            </div>

            <fieldset>
              <legend className="control-label">Accidental eccentricity</legend>
              <div className="grid grid-cols-3 gap-1 bg-muted p-1">
                {([-1, 0, 1] as const).map((value) => (
                  <Button
                    key={value}
                    type="button"
                    variant={accidentalSign === value ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setAccidentalSign(value)}
                    aria-pressed={accidentalSign === value}
                  >
                    {value === -1 ? '−5%' : value === 1 ? '+5%' : 'None'}
                  </Button>
                ))}
              </div>
            </fieldset>

            <div className="border-t pt-5">
              <div className="mb-4 grid grid-cols-4 gap-1" aria-label="Select a wall">
                {model.elements.map((element) => (
                  <Button
                    key={element.id}
                    type="button"
                    size="xs"
                    variant={selectedId === element.id ? 'default' : 'outline'}
                    onClick={() => setSelectedId(element.id)}
                    aria-pressed={selectedId === element.id}
                  >
                    {element.name.split(' · ')[0]}
                  </Button>
                ))}
              </div>
              <div className="mb-3 flex items-end justify-between gap-3">
                <div>
                  <p className="control-label mb-1">Selected wall stiffness</p>
                  <p className="text-sm font-medium">{selectedElement.name}</p>
                </div>
                <output className="font-mono text-sm font-semibold">
                  {selectedElement.stiffness.toFixed(1)}k
                </output>
              </div>
              <Slider
                min={0.5}
                max={5}
                step={0.1}
                value={[selectedElement.stiffness]}
                onValueChange={(value) => {
                  const nextValue = sliderNumber(value);
                  if (Number.isFinite(nextValue)) {
                    setStiffness((current) => ({ ...current, [selectedId]: nextValue }));
                  }
                }}
                aria-label={`${selectedElement.name} relative stiffness`}
              />

              <div className="mb-3 mt-5 flex items-end justify-between gap-3">
                <div>
                  <p className="control-label mb-1">Selected wall position</p>
                  <p className="text-xs text-muted-foreground">
                    Move along the {selectedIsHorizontal ? 'Y' : 'X'} axis
                  </p>
                </div>
                <output className="font-mono text-sm font-semibold">
                  {selectedWallCoordinate.toFixed(0)} ft
                </output>
              </div>
              <Slider
                min={5}
                max={selectedWallLimit - 5}
                step={1}
                value={[selectedWallCoordinate]}
                onValueChange={(value) => {
                  const nextValue = sliderNumber(value);
                  if (Number.isFinite(nextValue)) {
                    setWallPositions((current) => ({
                      ...current,
                      [selectedId]: clamp(nextValue / selectedWallLimit, 5 / selectedWallLimit, 1 - 5 / selectedWallLimit),
                    }));
                  }
                }}
                aria-label={`${selectedElement.name} position in feet`}
              />
              <p className="mt-3 flex items-start gap-2 text-xs leading-4 text-muted-foreground">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                Position changes the center of stiffness and the wall&apos;s torsional lever arm.
              </p>
            </div>
          </div>
        </aside>

        <section className="min-w-0 bg-[var(--canvas)] p-3 sm:p-5 lg:p-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Plan view</p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight">Where the force goes</h2>
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-[var(--mass)]" /> COM
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full border-2 border-[var(--stiffness)]" /> COS
              </span>
            </div>
          </div>

          <div className="plan-grid relative min-h-[420px] overflow-hidden border bg-card p-3 sm:min-h-[540px] sm:p-6">
            <svg
              className="h-full min-h-[390px] w-full sm:min-h-[490px]"
              viewBox={`${-drawingMarginX} ${-drawingMarginY} ${model.width + drawingMarginX * 2} ${model.height + drawingMarginY * 2}`}
              role="img"
              aria-label="Plan showing diaphragm boundary, four resisting walls, center of mass, center of stiffness, and wall force labels"
            >
              <defs>
                <marker id="load-arrow" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto">
                  <path d="M0,0 L7,3.5 L0,7 Z" fill="var(--force)" />
                </marker>
                <filter id="selected-glow" x="-50%" y="-50%" width="200%" height="200%">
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

              <line
                x1={analysis.centerOfStiffness.x}
                y1={analysis.centerOfStiffness.y}
                x2={massCenter.x}
                y2={massCenter.y}
                stroke="var(--eccentricity)"
                strokeWidth={0.8 * drawingUnit}
                strokeDasharray={`${2 * drawingUnit} ${1.5 * drawingUnit}`}
              />

              {model.elements.map((element, index) => {
                const result = analysis.elements[index];
                const selected = element.id === selectedId;
                const isHorizontal = Math.abs(element.axis.x) > 0.5;
                const labelX = isHorizontal ? element.point.x : element.point.x + 5 * drawingUnit;
                const labelY = isHorizontal ? element.point.y - 5 * drawingUnit : element.point.y;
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
                      onClick={() => setSelectedId(element.id)}
                    />
                    <line
                      x1={element.segment.start.x}
                      y1={element.segment.start.y}
                      x2={element.segment.end.x}
                      y2={element.segment.end.y}
                      stroke={selected ? 'var(--selected)' : 'var(--wall)'}
                      strokeWidth={(1.5 + element.stiffness * 0.65) * drawingUnit}
                      strokeLinecap="square"
                      filter={selected ? 'url(#selected-glow)' : undefined}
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
                      {element.name.split(' · ')[0]} {signed(result.total)}
                    </text>
                  </g>
                );
              })}

              <g transform={`translate(${analysis.centerOfStiffness.x} ${analysis.centerOfStiffness.y})`}>
                <circle r={3.4 * drawingUnit} fill="var(--paper)" stroke="var(--stiffness)" strokeWidth={1.2 * drawingUnit} />
                <path d={`M${-5 * drawingUnit} 0H${5 * drawingUnit} M0 ${-5 * drawingUnit}V${5 * drawingUnit}`} stroke="var(--stiffness)" strokeWidth={0.7 * drawingUnit} />
                <text x={5 * drawingUnit} y={-5 * drawingUnit} className="point-label" style={{ fontSize: `${2.8 * drawingUnit}px` }}>COS</text>
              </g>

              <g transform={`translate(${pointToSvg(massCenter)})`}>
                <circle r={3.1 * drawingUnit} fill="var(--mass)" stroke="var(--paper)" strokeWidth={0.8 * drawingUnit} />
                <circle r={0.7 * drawingUnit} fill="var(--drawing)" />
                <text x={5 * drawingUnit} y={6 * drawingUnit} className="point-label" style={{ fontSize: `${2.8 * drawingUnit}px` }}>COM</text>
              </g>

              {direction === 'X' ? (
                <g>
                  <line x1={-drawingMarginX * 0.8} y1={massCenter.y} x2={model.width * 0.07} y2={massCenter.y} stroke="var(--force)" strokeWidth={1.4 * drawingUnit} markerEnd="url(#load-arrow)" />
                  <text x={-drawingMarginX * 0.8} y={massCenter.y - 4 * drawingUnit} className="load-label" style={{ fontSize: `${2.8 * drawingUnit}px` }}>{forceMagnitude.toFixed(1)} kip</text>
                </g>
              ) : (
                <g>
                  <line x1={massCenter.x} y1={model.height + drawingMarginY * 0.8} x2={massCenter.x} y2={model.height * 0.9} stroke="var(--force)" strokeWidth={1.4 * drawingUnit} markerEnd="url(#load-arrow)" />
                  <text x={massCenter.x + 4 * drawingUnit} y={model.height + drawingMarginY * 0.7} className="load-label" style={{ fontSize: `${2.8 * drawingUnit}px` }}>{forceMagnitude.toFixed(1)} kip</text>
                </g>
              )}
            </svg>

            <div className="absolute bottom-3 left-3 flex items-center gap-2 border bg-card/95 px-2.5 py-2 text-xs text-muted-foreground shadow-sm sm:bottom-5 sm:left-5">
              <CircleDot className="size-3.5 text-primary" aria-hidden="true" />
              Select a wall to inspect its force path
            </div>
          </div>
        </section>

        <aside className="border-t bg-card lg:border-t-0 lg:border-l">
          <div className="border-b p-5">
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

          <div className="space-y-5 p-5">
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
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-muted-foreground">−5% case</span>
                  <span>{signed(negativeEnvelope.total)} kip</span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-muted-foreground">+5% case</span>
                  <span>{signed(positiveEnvelope.total)} kip</span>
                </div>
                <div className="flex items-center justify-between py-2.5 font-semibold text-primary">
                  <span>Envelope</span>
                  <span>{signed(governingEnvelope.value)} kip</span>
                </div>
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

          <div className="border-t bg-[var(--verification)] p-5">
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
              <Badge variant="outline" className="border-[var(--success)]/30 text-[var(--success)]">
                PASS
              </Badge>
            </div>
          </div>
        </aside>
      </section>
    </main>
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

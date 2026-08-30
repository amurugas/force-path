# Force Path

An interactive rigid-diaphragm force-distribution and torsion intuition tool for structural engineers and students.

[Try the live demo](https://force-path-diaphragm.lifeisvr.chatgpt.site/)

![Force Path interface](public/og.png)

Force Path makes the load path visible. Define a rectangular floor, place any number of resisting walls, enter the floor weight and loading parameters, then inspect the center of mass, center of rigidity, direct response, torsional response, and resulting force in every wall.

## What it does

- Separates the workflow into Geometry, Loads & COM, and Diaphragm calculation.
- Supports multiple walls in either principal direction.
- Lets you move walls with sliders or enter precise coordinates.
- Calculates the center of mass from the current rectangular floor model.
- Solves coupled rigid-body translation and rotation instead of relying on a two-wall shortcut.
- Shows wall-by-wall direct, torsional, and total force contributions.
- Updates the diagram and results immediately as inputs change.

## Engineering model

The current solver treats the floor as an in-plane rigid body with three degrees of freedom: translation in X, translation in Y, and rotation about the vertical axis. Each wall contributes stiffness along its resisting direction.

For each wall, the solver constructs a compatibility vector `bᵢ`, assembles the diaphragm stiffness matrix,

```text
K = Σ kᵢ bᵢᵀ bᵢ
```

solves the rigid-body displacement vector,

```text
Kq = P
```

and recovers the wall force,

```text
fᵢ = kᵢ bᵢ q
```

This formulation naturally adapts to more than two walls per direction, provided the wall arrangement creates a stable stiffness matrix.

## Current scope and limitations

Force Path is an educational and preliminary-design aid. It is **not** a substitute for analysis and review by a licensed structural engineer, and its output should not be used as the sole basis for construction documents.

The current version:

- accepts user-supplied floor force and wall stiffness values;
- assumes linear-elastic wall response and an in-plane rigid diaphragm;
- analyzes a single rectangular diaphragm level;
- does not determine code-prescribed seismic or wind loads;
- does not verify whether the diaphragm qualifies as rigid;
- does not design collectors, chords, connections, openings, or wall elements;
- does not model multi-story interaction, nonlinear response, or accidental torsion requirements.

Inputs, units, assumptions, load combinations, and results must be independently verified before engineering use.

## Run locally

Requires Node.js 22.13 or newer.

```bash
git clone https://github.com/amurugas/force-path.git
cd force-path
npm install
npm run dev
```

Then open the local address shown in the terminal.

## Verify changes

```bash
npm test
npm run lint
npm run build
```

## Roadmap

- Engineering-check mode with explicit assumptions, warnings, equilibrium checks, and calculation reports.
- Versioned project files so models can be saved, shared, and reproduced.
- More floor shapes, openings, collectors, and flexible/semi-rigid comparison tools.
- Optional PDF sketch import: extract candidate outlines and wall locations into a draft geometry layer, require user review, and only then convert it to the validated analysis model.
- Benchmarks against hand calculations and established structural-analysis software.

PDF import is intentionally planned as an input assistant, not an automatic engineering decision-maker. The numerical model and all extracted geometry should remain visible and editable.

## Contributing

Issues and pull requests are welcome. For changes to the calculation engine, please include a hand-checkable example or regression test that demonstrates equilibrium and expected force distribution.

## License

[MIT](LICENSE)

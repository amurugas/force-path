# Force Path

A transparent calculation aid for distributing user-supplied inertial forces through a user-confirmed rigid diaphragm.

[Try the current prototype](https://force-path-diaphragm.lifeisvr.chatgpt.site/) · [View the project manifest](PROJECT_MANIFEST.md)

![Force Path social preview](public/og.png)

Force Path is being built for structural engineers who have already established that the rigid-diaphragm assumption is appropriate. The tool focuses on one task: distributing a supplied diaphragm force to vertical resisting elements using their locations and relative stiffnesses.

## Intended calculation scope

The engineer supplies:

- a diaphragm already determined to behave rigidly;
- the applied inertial force and loading direction;
- the center of mass;
- wall locations, resisting directions, and relative stiffnesses; and
- any user-selected accidental eccentricity.

Force Path calculates:

- the center of rigidity;
- inherent and user-specified accidental eccentricity;
- direct and torsional force components for every wall;
- the total and accidental-eccentricity envelope force for every wall; and
- force and moment equilibrium checks.

The intended scope is a single-level, linear, rigid diaphragm carrying inertial load without transfer forces.

## Outside the scope

Force Path does not:

- determine seismic or wind demand;
- verify that the diaphragm qualifies as rigid;
- calculate transfer forces from discontinuous vertical elements;
- design diaphragms, collectors, chords, connections, or wall elements;
- model flexible or semi-rigid diaphragms;
- model nonlinear response or multi-story interaction; or
- select code requirements or load combinations for the engineer.

The engineer remains responsible for applicable loads, rigidity classification, stiffness assumptions, sign conventions, load combinations, and design of the complete load path.

## Release status

Force Path 1.0 provides a three-step Geometry, Loads & COM, and Diaphragm calculation workflow. It includes an interactive rectangular plan; an editable collection of X- and Y-resisting walls; direct force and COM inputs; user-controlled accidental eccentricity by distance or percentage; a complete two-case force envelope; and component-by-component force and moment equilibrium checks.

Complete models can be saved to and validated from versioned JSON files. The results schedule exports to CSV, the calculation summary is print-ready, and symmetric, eccentric, and six-wall benchmark models are available from the Examples menu. Invalid stiffness inputs, out-of-bounds walls, malformed files, and singular layouts are called out before results are shown.

See [PROJECT_MANIFEST.md](PROJECT_MANIFEST.md) for the prioritized implementation checklist and hackathon release boundary.

## Engineering model

The solver treats the diaphragm as an in-plane rigid body with translation in X, translation in Y, and rotation about the vertical axis. Each resisting element contributes stiffness along its axis.

For each element, the solver constructs a compatibility vector `bᵢ`, assembles the stiffness matrix,

```text
K = Σ kᵢ bᵢᵀ bᵢ
```

solves the rigid-body response,

```text
Kq = P
```

and recovers element force,

```text
fᵢ = kᵢ bᵢ q
```

This formulation adapts to more than two walls per direction when the resisting-element arrangement produces a stable system. Because the product is concerned with force distribution, relative stiffness values are sufficient; physical displacement and rotation are not reported unless absolute stiffness units are introduced in a future scope.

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

Changes to the calculation engine should include a hand-checkable example or regression test demonstrating the expected distribution and equilibrium.

## Contributing

Issues and pull requests are welcome. Start with the unchecked items in [PROJECT_MANIFEST.md](PROJECT_MANIFEST.md), and keep additions inside the stated rigid-diaphragm scope.

## License

[MIT](LICENSE)

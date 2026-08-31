# Force Path project manifest

Last updated: August 30, 2026

## Product contract

Force Path is a rigid-diaphragm force-distribution calculator. It begins after the engineer has selected the applied inertial force and confirmed that the rigid-diaphragm assumption is appropriate. It does not determine design force levels, check diaphragm rigidity, or calculate transfer forces.

### Required inputs

- Diaphragm plan dimensions
- Applied inertial force and direction
- Center of mass coordinates
- Resisting-element direction, location, and relative stiffness
- User-selected accidental eccentricity, when applicable

### Required outputs

- Center of rigidity
- Inherent eccentricity
- Direct, inherent-torsion, accidental-torsion, and total force by element
- Positive and negative accidental-eccentricity envelopes
- Applied-versus-recovered force and moment equilibrium checks

## Current implementation

- [x] Three-step Geometry → Loads & COM → Diaphragm calculation workflow
- [x] Editable rectangular diaphragm dimensions
- [x] Four example orthogonal resisting walls with position sliders
- [x] Editable relative wall stiffnesses
- [x] Direct COM coordinate entry
- [x] X- and Y-direction analysis
- [x] Direct, inherent-torsion, and accidental-torsion decomposition
- [x] Positive and negative 5% demonstration cases
- [x] Coupled three-degree-of-freedom stiffness solver
- [x] Calculation engine accepts any number of resisting elements
- [x] Force and moment recovery with numerical residual
- [x] Automated tests for equilibrium, centered loading, center of rigidity, and instability
- [x] Responsive hosted prototype
- [x] Public MIT-licensed GitHub repository

## Priority 0 — correct the engineering boundary

- [x] Replace floor seismic weight and the hard-coded `0.20W` coefficient with a direct applied-force input
- [x] Keep COM independent from applied force; do not infer force from a scalar floor mass
- [x] Rename interface references from “center of stiffness”/“COS” to “center of rigidity”/“CR”
- [x] Label wall stiffness as unitless relative stiffness
- [x] Remove rigid-body displacement and rotation from the interface while stiffness remains relative
- [x] Add a persistent analysis-basis summary: user-confirmed rigid, user-supplied demand, inertial load only, no transfer forces
- [x] Update in-app descriptions and limitations to match the product contract

## Priority 0 — editable wall model

- [x] Replace the fixed four-wall state with an editable wall collection
- [x] Add a wall with a stable unique ID and sensible defaults
- [x] Duplicate a selected wall
- [x] Delete a wall with confirmation when its removal makes the model unstable
- [x] Edit wall name and X/Y resisting direction
- [x] Enter the perpendicular wall coordinate numerically as well as with a slider
- [x] Enter relative stiffness numerically as well as with a slider
- [x] Keep the wall schedule and plan selection synchronized
- [x] Warn when a wall lies outside the diaphragm
- [x] Warn on zero, negative, missing, or non-finite stiffness
- [x] Show a clear unstable-system state instead of calculation results

## Priority 0 — explicit load cases

- [x] Enter applied force directly in kip
- [x] Enter COM X and Y directly in plan units
- [x] Allow accidental eccentricity as none, entered distance, or percentage of the perpendicular plan dimension
- [x] Make the accidental-eccentricity magnitude user-controlled rather than a hidden code assumption
- [x] Analyze the positive case, negative case, or both-case envelope
- [x] Document the coordinate and force sign conventions beside the inputs

## Priority 0 — engineering-readable results

- [x] Show a complete results table for every wall, not only the selected wall
- [x] Include wall direction, relative stiffness, direct force, inherent torsion, accidental torsion, and total force
- [x] Include positive and negative accidental-eccentricity results and the absolute governing envelope
- [x] Show applied and recovered `Fx`, `Fy`, and `Mz`
- [x] Define a numerical equilibrium tolerance and show PASS/FAIL for every component
- [x] Keep the selected-wall visual explanation as a secondary inspection tool
- [x] Add clear force and moment sign-convention help

## Priority 0 — validation

- [x] Symmetric layout with zero inherent torsion
- [x] Hand-checkable two-wall direct distribution
- [x] Unequal wall-stiffness distribution
- [x] Three or more walls in each direction
- [x] Eccentric COM with hand-checkable torsion
- [x] X- and Y-direction cases
- [x] Positive and negative accidental-eccentricity cases
- [x] Uniform stiffness scaling leaves force distribution unchanged
- [x] Applied force and moment equal recovered force and moment
- [x] Reject missing, invalid, and singular resisting-element arrangements
- [x] Document sign conventions and expected numeric tolerances in the tests

## Priority 1 — hackathon release

- [x] Save the complete model to a versioned JSON file
- [x] Load and validate a saved JSON model
- [x] Export the wall-force schedule to CSV
- [x] Add symmetric, eccentric, and multi-wall example models
- [x] Add a compact printable calculation summary
- [x] Finish keyboard, touch, narrow-screen, empty-state, and error-state behavior
- [x] Update the social preview and screenshots after the engineering workflow is stable
- [x] Deploy the validated release and tag it on GitHub

## Priority 2 — future extensions

- [ ] Calculate COM from multiple user-defined mass regions
- [ ] Import PDF sketches into a reviewable draft-geometry layer
- [ ] Require explicit user validation before imported geometry reaches the solver
- [ ] Support additional plan shapes without expanding into flexible-diaphragm analysis
- [ ] Generate a calculation-report PDF with inputs, assumptions, sign conventions, results, and checks

## Explicitly deferred

- Determination of seismic or wind force levels
- Rigid-versus-flexible diaphragm classification
- Transfer-force, collector, chord, connection, or wall design
- Flexible or semi-rigid diaphragm analysis
- Nonlinear or multi-story structural response
- Automatic engineering decisions from PDF sketches

## Hackathon definition of done

The hackathon release is complete when every Priority 0 item is checked, the JSON and CSV features work, at least three benchmark examples are included, all tests and the production build pass, and the hosted app matches this manifest’s product contract.

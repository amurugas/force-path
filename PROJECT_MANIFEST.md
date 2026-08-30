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

- [ ] Replace floor seismic weight and the hard-coded `0.20W` coefficient with a direct applied-force input
- [ ] Keep COM independent from applied force; do not infer force from a scalar floor mass
- [ ] Rename interface references from “center of stiffness”/“COS” to “center of rigidity”/“CR”
- [ ] Label wall stiffness as unitless relative stiffness
- [ ] Remove rigid-body displacement and rotation from the interface while stiffness remains relative
- [ ] Add a persistent analysis-basis summary: user-confirmed rigid, user-supplied demand, inertial load only, no transfer forces
- [ ] Update in-app descriptions and limitations to match the product contract

## Priority 0 — editable wall model

- [ ] Replace the fixed four-wall state with an editable wall collection
- [ ] Add a wall with a stable unique ID and sensible defaults
- [ ] Duplicate a selected wall
- [ ] Delete a wall with confirmation when its removal makes the model unstable
- [ ] Edit wall name and X/Y resisting direction
- [ ] Enter the perpendicular wall coordinate numerically as well as with a slider
- [ ] Enter relative stiffness numerically as well as with a slider
- [ ] Keep the wall schedule and plan selection synchronized
- [ ] Warn when a wall lies outside the diaphragm
- [ ] Warn on zero, negative, missing, or non-finite stiffness
- [ ] Show a clear unstable-system state instead of calculation results

## Priority 0 — explicit load cases

- [ ] Enter applied force directly in kip
- [ ] Enter COM X and Y directly in plan units
- [ ] Allow accidental eccentricity as none, entered distance, or percentage of the perpendicular plan dimension
- [ ] Make the accidental-eccentricity magnitude user-controlled rather than a hidden code assumption
- [ ] Analyze the positive case, negative case, or both-case envelope
- [ ] Document the coordinate and force sign conventions beside the inputs

## Priority 0 — engineering-readable results

- [ ] Show a complete results table for every wall, not only the selected wall
- [ ] Include wall direction, relative stiffness, direct force, inherent torsion, accidental torsion, and total force
- [ ] Include positive and negative accidental-eccentricity results and the absolute governing envelope
- [ ] Show applied and recovered `Fx`, `Fy`, and `Mz`
- [ ] Define a numerical equilibrium tolerance and show PASS/FAIL for every component
- [ ] Keep the selected-wall visual explanation as a secondary inspection tool
- [ ] Add clear force and moment sign-convention help

## Priority 0 — validation

- [ ] Symmetric layout with zero inherent torsion
- [ ] Hand-checkable two-wall direct distribution
- [ ] Unequal wall-stiffness distribution
- [ ] Three or more walls in each direction
- [ ] Eccentric COM with hand-checkable torsion
- [ ] X- and Y-direction cases
- [ ] Positive and negative accidental-eccentricity cases
- [ ] Uniform stiffness scaling leaves force distribution unchanged
- [ ] Applied force and moment equal recovered force and moment
- [ ] Reject missing, invalid, and singular resisting-element arrangements
- [ ] Document sign conventions and expected numeric tolerances in the tests

## Priority 1 — hackathon release

- [ ] Save the complete model to a versioned JSON file
- [ ] Load and validate a saved JSON model
- [ ] Export the wall-force schedule to CSV
- [ ] Add symmetric, eccentric, and multi-wall example models
- [ ] Add a compact printable calculation summary
- [ ] Finish keyboard, touch, narrow-screen, empty-state, and error-state behavior
- [ ] Update the social preview and screenshots after the engineering workflow is stable
- [ ] Deploy the validated release and tag it on GitHub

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

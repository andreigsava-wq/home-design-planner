# Building Planner

[![Tests](https://github.com/andreigsava-wq/home-design-planner/actions/workflows/test.yml/badge.svg)](https://github.com/andreigsava-wq/home-design-planner/actions/workflows/test.yml)

**Live demo:** https://andreigsava-wq.github.io/home-design-planner/

One building type: footprint, floors, and floor area. City Planner places it on a site. Infrastructure Estimator prices the streets that serve it.

![See-through architectural cutaway showing framing, drywall and building systems](assets/xray-architecture-hero.jpg)

![The planner: a footprint on a grid, with floor area, wall length, and an example cost.](screenshot.png)

## What it does

- Draw the footprint on a snap grid, as rectangles or polylines.
- Floor area (overlaps counted once) and wall length, exterior and interior.
- Floors, dwelling units, and ceiling height. Gross floor area is footprint times floors.
- An example cost from an editable $/SF. Not a bid.
- **Export for City Planner** writes the building type (`urban-dev/building-type`).
- **Export for Drywall Estimator** writes the floor plan (`urban-dev/floor-plan`): outlines, openings, and ceiling height. **Export JSON** is the same plan without the schema tag, which the Drywall Estimator also imports.

## How the files move

Nothing is uploaded. You download a JSON file and open it in the next app. [SCHEMA.md](SCHEMA.md) names each file. A reader refuses a different `schema`, and a `version` newer than the one it knows.

```
this repo ──floor-plan.json──▶ Drywall Estimator
this repo ──building-type.json──▶ City Planner ──site-summary.json──▶ Infrastructure Estimator
```

| App | What moves |
| --- | --- |
| [Drywall Estimator](https://andreigsava-wq.github.io/drywall-estimator/) ([repo](https://github.com/andreigsava-wq/drywall-estimator)) | Import floor plan. Exterior walls are one side of board, interior walls two. Openings come off the face they sit on. |
| This repo | Building type: footprint, floors, units, example cost. Floor plan: outlines and ceiling height. |
| [City Planner](https://andreigsava-wq.github.io/city-planner/) ([repo](https://github.com/andreigsava-wq/city-planner)) | Reads the building type. Writes a site summary, and can compare two saved plans. |
| [Infrastructure Estimator](https://andreigsava-wq.github.io/infrastructure-estimator/) ([repo](https://github.com/andreigsava-wq/infrastructure-estimator)) | Reads the site summary. Street length becomes road, water, sewer, and storm length. |

Header links are relative (`../city-planner/` and so on). They work on GitHub Pages.

## How it's built

HTML, CSS, and JavaScript modules. No build step and no packages to install before the page runs. Fonts are in `fonts/`. Saves stay in `localStorage`.

| File | Role |
| --- | --- |
| `plan.js` | Floor area, wall length, example cost, `buildingType()`, `floorPlanFile()`. No DOM. |
| `app.js` | Canvas and the form. |
| `test-plan.mjs` | `node:assert` checks, including both exports. |
| `SCHEMA.md` | Shared JSON. City Planner's copy adds the site summary. Drywall Estimator's copy adds the floor plan and the takeoff file. |

## Tests

```bash
node test-plan.mjs
```

`npm test` runs the same file. [GitHub Actions](https://github.com/andreigsava-wq/home-design-planner/actions/workflows/test.yml) runs it on Node LTS for every pull request and every push to `main`. The job does not install packages.

Locally: `python3 -m http.server`, then http://localhost:8000.

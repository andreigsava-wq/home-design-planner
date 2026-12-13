# Home Design Planner

[![Tests](https://github.com/andreigsava-wq/home-design-planner/actions/workflows/ci.yml/badge.svg)](https://github.com/andreigsava-wq/home-design-planner/actions/workflows/ci.yml)

Sketch one building on a grid: rooms, doors and windows, with live floor area, wall length and a rough build cost. Set the floors and dwelling units, then export it as a **building type** the City Planner can place, or as a **wall schedule** the Drywall Estimator can price.

I'm a drywall estimator, so I think in square feet and linear feet. This is the building-scale piece of a small toolkit for thinking about a building and the site around it.

**Try it live:** https://andreigsava-wq.github.io/home-design-planner/

![The planner in a browser: a six-room sample plan on a grid, with live totals including drywall face, building fields and a cost estimate on the right.](screenshot.png)

<img src="screenshot-phone.png" alt="The same planner on a phone." width="280">

## Part of a four-app toolkit

Four zero-dependency browser tools. Three of them pass JSON along an urban pipeline. The fourth prices drywall for the building you just drew. Each app works on its own. Nothing is uploaded.

| | App | Live | Hands on |
| --- | --- | --- | --- |
| | [Drywall Estimator](https://github.com/andreigsava-wq/drywall-estimator) | [pages](https://andreigsava-wq.github.io/drywall-estimator/) | reads `rooms` from `wall-schedule.json` |
| 1 | [Home Design Planner](https://github.com/andreigsava-wq/home-design-planner) | [pages](https://andreigsava-wq.github.io/home-design-planner/) | writes `building-type.json` and `wall-schedule.json` |
| 2 | [City Planner](https://github.com/andreigsava-wq/city-planner) | [pages](https://andreigsava-wq.github.io/city-planner/) | reads the building type, writes `site-summary.json` |
| 3 | [Infrastructure Estimator](https://github.com/andreigsava-wq/infrastructure-estimator) | [pages](https://andreigsava-wq.github.io/infrastructure-estimator/) | reads the site summary, cost per dwelling unit and per acre |

```
Drywall Estimator ◀── wall-schedule.json ── Home Design Planner ── building-type.json ──▶ City Planner ── site-summary.json ──▶ Infrastructure Estimator
```

The header of each urban app links to the other two. Those links are relative (`../city-planner/` and so on), so they resolve on GitHub Pages and locally when you serve the folder that holds the repos. The files are plain JSON with a `schema` name and a `version` number, checked on import. The formats are in [SCHEMA.md](SCHEMA.md).

## Features

- Grid canvas with snap (6 in, 1 ft or 2 ft). Pan, zoom with the wheel, pinch, or the + / − buttons.
- Rooms as **rectangles** or **polylines** (L-shapes and odd rooms). Self-crossing shapes are refused.
- Move, reshape, rename, duplicate (placed beside the original) and delete rooms. Undo and redo (Ctrl+Z, Ctrl+Shift+Z), up to 100 steps, stored as plan JSON.
- **Doors and windows** snap onto walls. Text **labels**.
- Live **floor area** (overlapping rooms counted once, with the overlap shown), **wall length** split into exterior and interior, and doors / windows.
- **Drywall face**: exterior length × wall height, plus interior length × wall height × 2, minus openings. Wall height is editable (6 to 30 ft, default 8). Door openings are 7 ft high and windows 5 ft, the same sizes the Drywall Estimator uses. Widths are the ones you drew.
- **Building** fields: name, floors (the same plan repeated) and dwelling units. Gross floor area = footprint × floors.
- A **rough build cost** on the gross floor area from an editable $/SF, finish level and contingency %, with cost per unit.
- **Export for City Planner**: downloads `<name>.building-type.json`.
- **Export for Drywall Estimator**: downloads `<name>.wall-schedule.json`. `walls` lists each unique wall once, with its openings. `rooms` uses the estimator's own fields (`length`, `width`, `height`, `doors`, `windows`), so `estimate({ rooms })` in that app's `calc.js` can take them. See [SCHEMA.md](SCHEMA.md).
- Saves in your browser (localStorage). Export / import plan JSON, export PNG.

## How to use it

1. Pick **Rectangle** and drag out a room, or load the sample.
2. Add doors and windows. Use **Select** to move or reshape.
3. Name the building, set floors, units, wall height, and your own $/SF.
4. Press **Export for City Planner**, then in the City Planner press **Import from Home Design Planner**. Or press **Export for Drywall Estimator** and use the room lines in the Drywall Estimator.

Keyboard: `V` select, `R` rectangle, `P` polyline, `D` door, `W` window, `T` label, `Enter` finish polyline, `Esc` cancel, `Delete` remove, `Ctrl+Z` undo, `Ctrl+Shift+Z` redo.

## The cost numbers are examples

**Every dollar figure here is an EXAMPLE assumption that you edit. None of it is market data, a quote, or advice.**

- Base rate: $150 per SF to start. Finish multipliers: Basic ×0.85, Standard ×1.0, Upgraded ×1.3, High-end custom ×1.75. Contingency: 10%.
- Cost = gross floor area (footprint × floors) × base $/SF × finish multiplier, plus contingency.

How the plan numbers work:

- Floor area (footprint) is the exact area covered by the rooms, so an overlap is counted once. The sum of room areas and the overlap are shown too.
- A wall segment with a room on both sides is interior and counted once; one with a room on one side only is exterior.
- Drywall hangs on one side of an exterior wall and both sides of an interior wall. A door or window cuts `width × height × sides` out of that face. The Drywall Estimator's quick calculator instead deducts a flat 21 sq ft per door and 15 sq ft per window, and it counts a shared wall in every room. Both numbers are in the wall-schedule file, and they are not the same number on purpose.

## Architecture

No build step and no runtime dependencies. GitHub Pages serves the files as they are (`.nojekyll` is in the repo so Jekyll stays out of the way). Fonts are the SIL Open Font licensed Source Sans 3 and Source Serif 4, self-hosted as woff2 under `fonts/`. There is no analytics and no CDN.

| File | Role |
| --- | --- |
| `plan.js` | Pure functions. No DOM and no storage. Polygon area, union area, wall merge, openings, cost, both exports, and validation of saved JSON. |
| `app.js` | Canvas, pointer and keyboard input, undo as JSON snapshots, localStorage, and the export buttons. |
| `test-plan.mjs` | Node's built-in `assert`, run with `npm test` or `node test-plan.mjs`. No test runner to install. |
| `SCHEMA.md` | The interchange formats. This repo's copy is the one that adds `urban-dev/wall-schedule`. |

A few decisions that the tests lock in:

- **Union area** is a vertical-slab sweep. Between consecutive x coordinates (corners and edge crossings) the covered height changes linearly, so overlaps count once, including a room inside a room and edges that cross away from a corner.
- **Walls** are grouped onto the same infinite line, split at every endpoint, and classed by a point just off each face. A gap between rooms leaves both faces exterior. A closet inside a room is interior.
- **Openings** ride on the wall that holds their centre. The same door drawn on both rooms of a shared wall is kept once, at the wider width.
- **Undo** serialises the whole plan. Restoring goes back through `parsePlan`, so a snapshot can't smuggle a self-crossing room.
- **Imports** drop bad geometry, clamp numbers, and refuse a file that isn't a plan. Unknown JSON fields on the way out are how a newer writer stays readable.

## Run the tests

From this folder, with Node installed. Node's current LTS is what CI uses. Nothing to install.

```
npm test
```

The same command is `node test-plan.mjs`. [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs it on every push and pull request, on a free GitHub-hosted runner.

The tests cover snap, polygon area, the union sweep (including a sampled check against a crossing diamond), shared and nested and gapped walls, opening clamp and geometry, cost arithmetic, hostile JSON, the building-type export, and the wall schedule (shared-wall dedupe, floor multiplier, L-shape box, rotated rectangle, hexagon fallback, sample house).

## Run it locally

```
python3 -m http.server
```

Open http://localhost:8000.

## Limitations

- A sketch for thinking, not construction documents. No code, egress, structure or setback checks.
- Areas are measured to the drawn lines. Wall thickness isn't modelled.
- Floors repeat the same plan. There are no stairs, cores, corridors or different upper floors, so gross floor area is footprint × floors, and the wall schedule's `building` block is one floor times `floors`.
- Opening heights are the estimator's 7 ft and 5 ft, not a head height you measured. A door taller than the wall height is only deducted up to the wall.
- `rooms` in the wall schedule double-counts a shared wall, because that is what the Drywall Estimator's quick calculator does. Use `walls` when you want each wall once.
- Units is a number you type. The app doesn't lay out apartments.
- localStorage is per browser and per device. Export JSON if you want a backup.

Built by Andrei Sava. [thaeta.us](https://thaeta.us)

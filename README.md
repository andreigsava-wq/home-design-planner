# Home Design Planner

Sketch one building on a grid: rooms, doors and windows, with live floor area, wall length and a rough build cost. Set the floors and dwelling units, then export it as a **building type** that the City Planner can place across a site.

I'm a drywall estimator, so I think in square feet and linear feet. This is the building-scale end of a small toolkit for thinking about urban development.

**Try it live:** https://andreigsava-wq.github.io/home-design-planner/

![The planner in a browser: a six-room sample plan on a grid, with live totals, building fields and a cost estimate on the right.](screenshot.png)

<img src="screenshot-phone.png" alt="The same planner on a phone." width="280">

## Part of a three-app urban development toolkit

| Step | App | Hands on |
| --- | --- | --- |
| 1 | [Home Design Planner](https://andreigsava-wq.github.io/home-design-planner/): design one building type | `building-type.json` → City Planner |
| 2 | [City Planner](https://andreigsava-wq.github.io/city-planner/): lay out zones, streets and parks on a site | `site-summary.json` → Infrastructure Estimator |
| 3 | [Infrastructure Estimator](https://andreigsava-wq.github.io/infrastructure-estimator/): price the streets and utilities | cost per dwelling unit and per acre |

Each app links to the other two in its header. The files are plain JSON with a `schema` name and a `version` number, checked on import. The formats are in [SCHEMA.md](SCHEMA.md). Every app also works on its own.

## Features

- Grid canvas with snap (6 in, 1 ft or 2 ft). Pan, zoom with the wheel, pinch, or the + / − buttons.
- Rooms as **rectangles** or **polylines** (L-shapes and odd rooms). Self-crossing shapes are refused.
- Move, reshape, rename, duplicate (placed beside the original) and delete rooms. Undo and redo.
- **Doors and windows** snap onto walls. Text **labels**.
- Live **floor area** (overlapping rooms counted once, with the overlap shown), **wall length** split into exterior and interior, and doors / windows.
- **Building** fields: name, floors (the same plan repeated) and dwelling units. Gross floor area = footprint × floors.
- A **rough build cost** on the gross floor area from an editable $/SF, finish level and contingency %, with cost per unit.
- **Export for City Planner**: downloads `<name>.building-type.json` (see [SCHEMA.md](SCHEMA.md)).
- Saves in your browser (localStorage). Export / import plan JSON, export PNG.

## How to use it

1. Pick **Rectangle** and drag out a room, or load the sample.
2. Add doors and windows. Use **Select** to move or reshape.
3. Name the building, set floors and units, and set your own $/SF.
4. Press **Export for City Planner**, then in the City Planner press **Import from Home Design Planner**.

Keyboard: `V` select, `R` rectangle, `P` polyline, `D` door, `W` window, `T` label, `Enter` finish polyline, `Esc` cancel, `Delete` remove, `Ctrl+Z` undo.

## The cost numbers are examples

**Every dollar figure here is an EXAMPLE assumption that you edit. None of it is market data, a quote, or advice.**

- Base rate: $150 per SF to start. Finish multipliers: Basic ×0.85, Standard ×1.0, Upgraded ×1.3, High-end custom ×1.75. Contingency: 10%.
- Cost = gross floor area (footprint × floors) × base $/SF × finish multiplier, plus contingency.

How the plan numbers work:

- Floor area (footprint) is the exact area covered by the rooms, so an overlap is counted once. The sum of room areas and the overlap are shown too.
- A wall segment with a room on both sides is interior and counted once; one with a room on one side only is exterior.

## Limitations

- A sketch for thinking, not construction documents. No code, egress, structure or setback checks.
- Areas are measured to the drawn lines. Wall thickness isn't modelled.
- Floors repeat the same plan. There are no stairs, cores, corridors or different upper floors, so gross floor area is footprint × floors.
- Units is a number you type. The app doesn't lay out apartments.
- localStorage is per browser and per device. Export JSON if you want a backup.

## Run it locally

No build step and no dependencies. From this folder:

```
python3 -m http.server
```

Open http://localhost:8000. Run the logic tests with `npm test` (or `node test-plan.mjs`). The header links to the other two apps are relative (`../city-planner/` and so on). They work on GitHub Pages, or locally if you serve the folder that holds all three repos.

## Files

- `plan.js`: the pure math (polygon union area, walls, openings, cost, building-type export, save/load validation).
- `app.js`: the canvas, input and UI.
- `test-plan.mjs`: tests for `plan.js`, including the building-type export.
- `SCHEMA.md`: the shared file formats.

Fonts (Source Sans 3 and Source Serif 4) are self-hosted under the SIL Open Font License, in `fonts/`.

Built by Andrei Sava. [thaeta.us](https://thaeta.us)

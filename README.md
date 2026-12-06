# Home Design Planner

A floor-plan sketcher that runs in the browser. Draw rooms on a snap grid, drop in doors and windows, and watch the square footage, wall length and a rough build cost update as you go.

I'm a drywall estimator, so I think in square feet and linear feet. I wanted something quicker than a CAD program for the "what if the kitchen was two feet wider" conversation.

**Try it live:** https://andreigsava-wq.github.io/home-design-planner/

![The planner in a browser: a six-room sample house on a grid, with live totals and a cost estimate on the right.](screenshot.png)

<img src="screenshot-phone.png" alt="The same planner on a phone." width="280">

## Features

- Grid canvas with snap (6 in, 1 ft or 2 ft). Pan by dragging empty space. Zoom with the wheel, pinch, or the + / − buttons.
- Draw rooms as **rectangles** (drag) or **polylines** (tap corners, tap the first one to close) for L-shapes and odd rooms.
- Move rooms, drag corner dots to reshape, rename, duplicate, delete. Undo and redo.
- **Doors and windows** snap onto walls. Drag them along the wall, change their width.
- Text **labels**.
- Live **room area**, **total SF**, and **wall LF**. A wall shared by two rooms is counted once, and the totals split exterior from interior wall length.
- A **rough build-cost** estimate from an editable $/SF, a finish level and a contingency %.
- Saves automatically in your browser (localStorage). **Export / import JSON**, and **export PNG** with the totals on it.
- Works on a phone. Tools are big, the canvas takes touch drawing and pinch zoom.

## How to use it

1. Pick **Rectangle** and drag out a room. Or load the sample house to see how it works.
2. Pick **Door** or **Window** and tap a wall.
3. Use **Select** to move or reshape things. Tap something to edit it in the Selection panel.
4. Set your own $/SF and finish level on the right.
5. **Export PNG** to share a picture, or **Export JSON** to keep the plan and import it later.

Keyboard: `V` select, `R` rectangle, `P` polyline, `D` door, `W` window, `T` label, `Enter` finish polyline, `Esc` cancel, `Delete` remove, `Ctrl+Z` undo.

## The cost numbers are examples

**Every dollar figure here is an EXAMPLE assumption that you edit. None of it is market data, a quote, or advice.**

- Base rate: $150 per SF to start. Replace it with a number from your area.
- Finish multipliers: Basic ×0.85, Standard ×1.0, Upgraded ×1.3, High-end custom ×1.75. Made-up steps to show how a finish level scales the rate.
- Contingency: 10% to start.
- Estimate = total SF × base $/SF × finish multiplier, plus contingency.

## Limitations

- It's a sketch for thinking. It isn't a set of construction documents, and it doesn't check code, egress, structure or setbacks.
- Room area comes from the shape you draw (measured to the drawn line, not the wall's inside face). Wall thickness isn't modelled.
- Wall sharing is detected when two rooms' edges sit exactly on top of each other. Rooms that sit close but not on the same line are counted separately.
- Total SF is the sum of the rooms. If two rooms overlap, the overlap is counted twice.
- One floor only. Doors and windows are placed on the room you tapped.
- localStorage is per browser and per device. Export JSON if you want a backup.

## Run it locally

No build step and no dependencies. From this folder:

```
python3 -m http.server
```

Open http://localhost:8000. Run the logic tests with `node test-plan.mjs` (or `npm test`).

## Files

- `plan.js`: the pure math (area, shared walls, openings, cost, save/load validation).
- `app.js`: the canvas drawing, touch and mouse input, and the UI.
- `test-plan.mjs`: tests for `plan.js`.

Fonts (Source Sans 3 and Source Serif 4) are self-hosted under the SIL Open Font License, in `fonts/`.

Built by Andrei Sava. [thaeta.us](https://thaeta.us)

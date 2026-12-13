# Urban development toolkit: shared file formats

These browser apps hand data to each other as small JSON files that you download and then load. Nothing is uploaded and nothing goes over the network.

```
Home Design Planner ──building-type.json──▶ City Planner ──site-summary.json──▶ Infrastructure Estimator
   one building type                          zones, streets, units, jobs         streets and utilities, cost per DU and per acre
        │
        └──wall-schedule.json──▶ Drywall Estimator
             unique walls,            quick calculator rooms:
             openings, height         length, width, height, doors, windows
```

| App | Writes | Reads |
| --- | --- | --- |
| [Home Design Planner](https://andreigsava-wq.github.io/home-design-planner/) | `urban-dev/building-type` ("Export for City Planner"), `urban-dev/wall-schedule` ("Export for Drywall Estimator") | — |
| [City Planner](https://andreigsava-wq.github.io/city-planner/) | `urban-dev/site-summary` ("Export for Infrastructure Estimator") | `urban-dev/building-type` ("Import from Home Design Planner") |
| [Infrastructure Estimator](https://andreigsava-wq.github.io/infrastructure-estimator/) | — | `urban-dev/site-summary` ("Import from City Planner") |
| [Drywall Estimator](https://andreigsava-wq.github.io/drywall-estimator/) | — | `rooms` from `urban-dev/wall-schedule`, via `estimate()` in `calc.js` |

Every number in these files comes from **EXAMPLE assumptions** you can edit in the app that wrote it. None of it is real data, a forecast or a quote.

## Rules that apply to every format

- `schema` (string, required) names the format. A file with another `schema` is refused with a message.
- `version` (integer, required) is the format version. Today every format is version **1**. A reader accepts every version from 1 up to the newest one it knows. A newer file is refused with "update the app" instead of being half-read. A missing or non-integer version is refused.
- Lengths are in feet, areas in square feet unless the name says acres, and money in US dollars with no currency symbol.
- Readers clean every number: a negative, blank, `null`, `true`/`false` or non-numeric value becomes 0 (or the field's default), and values are clamped to sane limits.
- Unknown extra fields are ignored, so a writer can add fields without breaking older readers. Removing or changing the meaning of a field needs a new version.

## `urban-dev/building-type`, version 1

Written by the Home Design Planner from the current plan. Read by the City Planner, which turns it into the "Building" land use.

| Field | Type | Meaning |
| --- | --- | --- |
| `schema` | string | `"urban-dev/building-type"` |
| `version` | integer | `1` |
| `source` | string | `"home-design-planner"` |
| `name` | string | Building type name, up to 60 characters |
| `footprintSqFt` | number | Ground-floor footprint: the union of all rooms, overlaps counted once. Must be above 0 |
| `floors` | integer | Floors that repeat the same plan, 1 to 200 |
| `grossFloorAreaSqFt` | number | `footprintSqFt × floors` |
| `units` | integer | Dwelling units in one building, 0 to 5,000 |
| `estimatedCost` | number | Rough cost of one building: GFA × base $/SF × finish multiplier, plus contingency |
| `costBasis` | object | The EXAMPLE rate, finish level, multiplier and contingency % used, for reference |

Example:

```json
{
  "schema": "urban-dev/building-type",
  "version": 1,
  "source": "home-design-planner",
  "name": "Townhouse row",
  "footprintSqFt": 780,
  "floors": 3,
  "grossFloorAreaSqFt": 2340,
  "units": 4,
  "estimatedCost": 386100,
  "costBasis": { "note": "EXAMPLE assumptions, not market data", "baseRatePerSqFt": 150, "finish": "standard", "finishMultiplier": 1, "contingencyPercent": 10 }
}
```

How the City Planner uses it: buildings per acre = 43,560 × lot coverage ÷ `footprintSqFt` (lot coverage is set in the City Planner, EXAMPLE 35%). Then units = buildings × `units`, floor area = buildings × `grossFloorAreaSqFt`, cost = buildings × `estimatedCost`. Building counts can be fractional because this is a density estimate, not a lot layout.

## `urban-dev/site-summary`, version 1

Written by the City Planner from the whole map. Read by the Infrastructure Estimator.

| Field | Type | Meaning |
| --- | --- | --- |
| `schema` | string | `"urban-dev/site-summary"` |
| `version` | integer | `1` |
| `source` | string | `"city-planner"` |
| `note` | string | Reminder that the numbers come from EXAMPLE assumptions |
| `grossAcres` | number | All land on the map, streets included |
| `netDevelopedAcres` | number | Land that is not street right-of-way, park or left empty |
| `parkAcres` | number | Park land |
| `streetLengthFt` | number | Approximate centreline length of streets |
| `streetRowWidthFt` | number | Street right-of-way width used |
| `intersections` | integer | Street squares where three or four streets meet |
| `dwellingUnits` | integer | Estimated homes |
| `population` | integer | Estimated residents |
| `jobs` | integer | Estimated jobs |
| `buildingFloorAreaSqFt` | number | Estimated floor area of all buildings |
| `buildingTypes` | array | One entry per building type placed on the map (empty if none), see below |

Each `buildingTypes` entry: `name`, `source`, `count` (buildings, can be fractional), `units` (dwelling units of that type), `footprintSqFt`, `floors`, `unitsPerBuilding`, `estimatedCost` (all buildings of that type).

How the Infrastructure Estimator uses it: street length becomes the street length and the water, sanitary sewer and storm drain lengths; `intersections`, `dwellingUnits` and `grossAcres` fill in their fields; line items are generated from the example unit costs. Cost per dwelling unit = total ÷ `dwellingUnits`, per acre = total ÷ `grossAcres`. Building types are listed with their building cost per DU next to the infrastructure cost per DU (infrastructure per DU ÷ (infrastructure per DU + building cost per DU)).

## `urban-dev/wall-schedule`, version 1

Written by the Home Design Planner from the current plan. The Drywall Estimator's quick calculator consumes each entry in `rooms` (`name`, `length`, `width`, `height`, `doors`, `windows`). `estimate()` in `drywall-estimator/calc.js` ignores every other field. The `walls` array is the deduped schedule for a reader that wants one count of each wall.

The wall list and `oneFloor` describe a single floor. `building` is those quantities times `floors`, because every floor repeats this plan. `rooms` is also one floor: the estimator counts a shared wall inside each room that touches it, which is how that calculator works. `walls` counts a shared wall once.

| Field | Type | Meaning |
| --- | --- | --- |
| `schema` | string | `"urban-dev/wall-schedule"` |
| `version` | integer | `1` |
| `source` | string | `"home-design-planner"` |
| `name` | string | Building name, up to 60 characters |
| `floors` | integer | Floors that repeat this plan, 1 to 200 |
| `wallHeightFt` | number | EXAMPLE ceiling height in feet, 6 to 30. Default 8 |
| `note` | string | How to read `rooms` versus `walls` |
| `openingAssumptions` | object | Door height 7 ft, window height 5 ft, and the estimator's flat 21 / 15 sq ft deductions |
| `oneFloor` | object | Unique lengths, ceiling, and drywall face for one floor. See below |
| `building` | object | The same quantities multiplied by `floors`. Door and window counts are multiplied too |
| `walls` | array | One entry per unique wall piece. See below |
| `rooms` | array | One entry per drawn room, in the estimator's field names. See below |

`oneFloor` and `building`: `exteriorLF`, `interiorLF`, `wallLF` (the two added), `ceilingSqFt` (union of the rooms, overlaps once), `grossFaceSqFt`, `openingFaceSqFt`, `netFaceSqFt`, `doors`, `windows`.

Face area, one floor:

- Exterior: `exteriorLF × wallHeightFt × 1` (drywall on the room side only).
- Interior: `interiorLF × wallHeightFt × 2` (both sides, and a wall two rooms share is interior).
- An opening deducts `width × min(opening height, wall height) × sides`. The opening height is 7 ft for a door and 5 ft for a window. The width is the width drawn on the plan, not the estimator's assumed 3 ft.
- `netFaceSqFt` is the gross face minus those deductions, and never below 0.

Each `walls` entry: `lengthFt`, `heightFt`, `kind` (`"exterior"` or `"interior"`), `sides` (1 or 2), `openings`. Each opening: `type` (`"door"` or `"window"`), `widthFt`, `heightFt`. A door drawn on both faces of a shared wall is kept once, at the wider width.

Each `rooms` entry:

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string | Room name |
| `length`, `width` | number | Feet. For a rectangle, the side lengths (longer side first). For any other shape, the box with the same perimeter and the same area, so `2 × (length + width) × height` equals the room's wall area and `length × width` equals its floor area. A very round outline has no such box: length and width split the perimeter into a square (wall area still matches) and `areaSqFt` keeps the real ceiling |
| `height` | number | `wallHeightFt` |
| `doors`, `windows` | integer | Openings drawn on that room. A shared door drawn twice is in both rooms here, and once in `walls` |
| `shape` | string | `"rectangle"`, `"equivalent"`, or `"perimeter"` |
| `perimeterFt` | number | Drawn perimeter, shared edges included |
| `areaSqFt` | number | Drawn floor area of this room |

The estimator's own deduction is `doors × 21 + windows × 15` square feet, from its fixed 3×7 doors and 3×5 windows. That number will not match `openingFaceSqFt`, which uses the drawn widths and both faces of an interior wall.

Example, one 10 × 10 ft room, 8 ft walls, one 3 ft door and no windows. Face area is `40 × 8 − 3 × 7 = 299`. `note`, `openingAssumptions`, and `building` are left out of the example; they are part of the file.

```json
{
  "schema": "urban-dev/wall-schedule",
  "version": 1,
  "source": "home-design-planner",
  "name": "My building",
  "floors": 1,
  "wallHeightFt": 8,
  "oneFloor": { "exteriorLF": 40, "interiorLF": 0, "wallLF": 40, "ceilingSqFt": 100, "grossFaceSqFt": 320, "openingFaceSqFt": 21, "netFaceSqFt": 299, "doors": 1, "windows": 0 },
  "walls": [
    { "lengthFt": 10, "heightFt": 8, "kind": "exterior", "sides": 1, "openings": [{ "type": "door", "widthFt": 3, "heightFt": 7 }] },
    { "lengthFt": 10, "heightFt": 8, "kind": "exterior", "sides": 1, "openings": [] },
    { "lengthFt": 10, "heightFt": 8, "kind": "exterior", "sides": 1, "openings": [] },
    { "lengthFt": 10, "heightFt": 8, "kind": "exterior", "sides": 1, "openings": [] }
  ],
  "rooms": [{ "name": "Room 1", "length": 10, "width": 10, "height": 8, "doors": 1, "windows": 0, "shape": "rectangle", "perimeterFt": 40, "areaSqFt": 100 }]
}
```

Passing `rooms` to the estimator:

```js
estimate({ rooms: schedule.rooms, sheetSize: "4x8", wastePercent: 10 })
```

## Where the code is

- Writer, building type: `buildingType()` in `home-design-planner/plan.js`
- Reader, building type: `parseBuildingType()` and `applyBuildingType()` in `city-planner/city.js`
- Writer, site summary: `citySummary()` in `city-planner/city.js`
- Reader, site summary: `parseSiteSummary()` and `applySiteSummary()` in `infrastructure-estimator/cost.js`
- Writer, wall schedule: `wallSchedule()` in `home-design-planner/plan.js`. Pieces come from `wallPieces()`, quantities from `drywallQuantities()`.
- Reader, wall schedule rooms: `estimate()` in `drywall-estimator/calc.js` reads `length`, `width`, `height`, `doors`, and `windows`.

Each repository has a copy of this file. Keep them the same.

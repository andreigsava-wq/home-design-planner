import assert from "node:assert/strict";
import {
  snap, polygonArea, polygonPerimeter, rectPoints, cleanPolygon, centroid, pointInPolygon,
  projectToSegment, nearestWall, makeOpening, openingGeometry, inwardNormal, collinearOverlap,
  planTotals, estimateCost, FINISH_LEVELS, emptyPlan, addRoom, removeRoom, translateRoom,
  samplePlan, parsePlan, serializePlan, formatFeet, formatMoney, unionArea, isSimplePolygon, isValidRoomShape,
  wallStats, segmentsIntersect, buildingType, buildingTotals, wallPieces, wallSchedule, drywallQuantities,
  rectangleSides, roomBox, DEFAULT_WALL_HEIGHT, DOOR_OPENING_HEIGHT, WINDOW_OPENING_HEIGHT,
} from "./plan.js";

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

// snap
assert.equal(snap(3.4, 1), 3);
assert.equal(snap(3.6, 1), 4);
assert.equal(snap(3.3, 0.5), 3.5);
assert.equal(Object.is(snap(-0.2, 1), 0), true);

// area / perimeter
const r = rectPoints({ x: 12, y: 10 }, { x: 0, y: 0 });
assert.equal(polygonArea(r), 120);
assert.equal(polygonPerimeter(r), 44);
// L-shape: 10x10 minus 5x5 corner = 75
const L = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 10 }, { x: 0, y: 10 }];
assert.equal(polygonArea(L), 75);
assert.equal(polygonPerimeter(L), 40);
assert.equal(polygonArea([{ x: 0, y: 0 }, { x: 1, y: 1 }]), 0);
assert.ok(pointInPolygon({ x: 2, y: 2 }, L));
assert.ok(!pointInPolygon({ x: 8, y: 8 }, L));
const c = centroid(r);
close(c.x, 6);
close(c.y, 5);

// cleanPolygon
assert.equal(cleanPolygon([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 0 }]).length, 3);

// segments
const hit = projectToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 });
close(hit.t, 0.5);
close(hit.distance, 3);
assert.equal(projectToSegment({ x: -5, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }).t, 0);

// collinear overlap
assert.equal(collinearOverlap({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 4, y: 0 }, { x: 20, y: 0 }), 6);
assert.equal(collinearOverlap({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 4, y: 1 }, { x: 20, y: 1 }), 0);
assert.equal(collinearOverlap({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }), 0);

// two rooms sharing a 10 ft wall
const plan = emptyPlan();
const a = addRoom(plan, "A", rectPoints({ x: 0, y: 0 }, { x: 10, y: 10 }));
const b = addRoom(plan, "B", rectPoints({ x: 10, y: 0 }, { x: 20, y: 10 }));
let t = planTotals(plan);
assert.equal(t.totalSqFt, 200);
assert.equal(t.perimeterSumLF, 80);
assert.equal(t.interiorLF, 10);
assert.equal(t.wallLF, 70);
assert.equal(t.exteriorLF, 60);
assert.equal(addRoom(plan, "bad", [{ x: 0, y: 0 }, { x: 1, y: 1 }]), null);

// openings
const door = makeOpening(a, 0, 5.2, "door", 3);
assert.equal(door.edge, 0);
close(door.t, 0.5); // 5.2 ft snaps to 5.0 ft on a 10 ft wall

// clamping keeps the opening inside the wall
close(makeOpening(a, 0, 0, "door", 3).t, 0.15);
close(makeOpening(a, 0, 99, "door", 3).t, 0.85);
assert.equal(makeOpening(a, 0, 5, "door", 12), null);
const g = openingGeometry(a, door);
close(g.start.x, 3.5);
close(g.end.x, 6.5);
close(g.center.y, 0);
// inward normal points into room A from its top wall
const n = inwardNormal(a, 0);
close(n.x, 0);
close(n.y, 1);
const n2 = inwardNormal(a, 2);
close(n2.y, -1);

// nearest wall
const nw = nearestWall(plan, { x: 3, y: -0.5 }, 1);
assert.equal(nw.roomId, a.id);
assert.equal(nw.edge, 0);
assert.equal(nearestWall(plan, { x: 5, y: 5 }, 1), null);

// remove room drops its openings
plan.openings.push(door);
translateRoom(b, 5, 0);
assert.equal(b.points[0].x, 15);
translateRoom(b, -5, 0);
removeRoom(plan, a.id);
assert.equal(plan.rooms.length, 1);
assert.equal(plan.openings.length, 0);

// cost: EXAMPLE numbers only, checks the arithmetic
let cost = estimateCost({ totalSqFt: 1000, rate: 100, finish: "standard", contingencyPercent: 10 });
assert.equal(cost.base, 100000);
assert.equal(cost.contingency, 10000);
assert.equal(cost.total, 110000);
cost = estimateCost({ totalSqFt: 1000, rate: 100, finish: "upgraded", contingencyPercent: 0 });
close(cost.total, 100000 * FINISH_LEVELS.upgraded.multiplier);
cost = estimateCost({ totalSqFt: 500, rate: NaN, finish: "nope", contingencyPercent: -5 });
assert.equal(cost.total, 0);

// sample plan
const s = samplePlan();
assert.equal(s.rooms.length, 6);
const st = planTotals(s);
assert.equal(st.totalSqFt, 30 * 26);
assert.equal(st.exteriorLF, 2 * (30 + 26));
assert.equal(st.doors, 6);
assert.equal(st.windows, 6);
assert.ok(st.wallLF > st.exteriorLF);

// save / load round trip
const back = parsePlan(serializePlan(s));
assert.equal(back.rooms.length, 6);
assert.equal(back.openings.length, 12);
assert.equal(planTotals(back).totalSqFt, 780);

// hostile / broken input is cleaned or rejected
assert.throws(() => parsePlan("{}"));
assert.throws(() => parsePlan("not json"));
const dirty = parsePlan({
  rooms: [
    { id: "x", name: 5, points: [{ x: 0, y: 0 }, { x: "a", y: 1 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }] },
    { id: "y", points: [{ x: 0, y: 0 }] },
  ],
  openings: [{ roomId: "x", type: "door", edge: 99, t: 0.5, width: 3 }, { roomId: "x", type: "door", edge: 1, t: 7, width: 3 }, { roomId: "zzz", type: "window", edge: 0 }],
  labels: [{ text: "ok", x: 1, y: 2 }, { text: "bad", x: "q", y: 0 }],
  rate: -1, finish: "bogus", snap: 7,
});
assert.equal(dirty.rooms.length, 1);
assert.equal(dirty.rooms[0].name, "5");
assert.equal(dirty.openings.length, 1);
assert.equal(dirty.openings[0].t, 1);
assert.equal(dirty.labels.length, 1);
assert.equal(dirty.rate, 0);
assert.equal(dirty.finish, "standard");
assert.equal(dirty.snap, 1);

// formatting
assert.equal(formatFeet(12.5), "12' 6\"");
assert.equal(formatFeet(10), "10'");
assert.equal(formatMoney(1234.6), "$1,235");

// ---- review fixes ----

// union area: overlaps count once (was: plain sum, so overlaps were double counted)
const sq = (x0, y0, x1, y1) => rectPoints({ x: x0, y: y0 }, { x: x1, y: y1 });
close(unionArea([sq(0, 0, 10, 10)]), 100);
close(unionArea([sq(0, 0, 10, 10), sq(5, 5, 15, 15)]), 175); // 100 + 100 - 25
close(unionArea([sq(0, 0, 10, 10), sq(2, 2, 4, 4)]), 100); // room inside a room
close(unionArea([sq(0, 0, 10, 10), sq(10, 0, 20, 10)]), 200); // touching only
close(unionArea([sq(0, 0, 10, 10), sq(0, 0, 10, 10), sq(0, 0, 10, 10)]), 100);
close(unionArea([L]), 75);
// a diamond over a square: edges cross at non-corner points
const diamond = [{ x: 5, y: -3 }, { x: 13, y: 5 }, { x: 5, y: 13 }, { x: -3, y: 5 }];
const dArea = polygonArea(diamond); // 128
close(dArea, 128);
// brute-force check by sampling a fine grid
function sampled(polys, x0, y0, x1, y1, step) {
  let n = 0;
  for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) if (polys.some((p) => pointInPolygon({ x, y }, p))) n += 1;
  return n * step * step;
}
const exact = unionArea([sq(0, 0, 10, 10), diamond]);
assert.ok(Math.abs(exact - sampled([sq(0, 0, 10, 10), diamond], -4, -4, 14, 14, 0.05)) < 0.5, `union ${exact}`);
assert.equal(unionArea([]), 0);

const ov = emptyPlan();
addRoom(ov, "A", sq(0, 0, 10, 10));
addRoom(ov, "B", sq(5, 0, 15, 10));
const ot = planTotals(ov);
close(ot.roomSqFt, 200);
close(ot.totalSqFt, 150);
close(ot.overlapSqFt, 50);
// walls of the overlapping pair: outline 15x10 = 50 LF exterior; the two walls inside (x=5 and x=10) are interior
close(ot.exteriorLF, 50);
close(ot.interiorLF, 20);
close(ot.wallLF, 70);
// cost uses floor area, not the double-counted sum
close(estimateCost({ totalSqFt: ot.totalSqFt, rate: 100, finish: "standard", contingencyPercent: 0 }).total, 15000);

// a room inside another: its walls are interior
const nest = emptyPlan();
addRoom(nest, "Big", sq(0, 0, 20, 20));
addRoom(nest, "Closet", sq(2, 2, 6, 6));
const nt = planTotals(nest);
close(nt.exteriorLF, 80);
close(nt.interiorLF, 16);
close(nt.totalSqFt, 400);

// three rooms along one long wall: 20 ft wall split by two rooms below counts once
const three = emptyPlan();
addRoom(three, "Top", sq(0, 0, 20, 10));
addRoom(three, "Left", sq(0, 10, 10, 20));
addRoom(three, "Right", sq(10, 10, 20, 20));
const tt = wallStats(three);
close(tt.interiorLF, 20 + 10); // y=10 line (20 ft) + x=10 partition (10 ft)
close(tt.exteriorLF, 80);
close(tt.uniqueLF, 110);
// a gap between rooms: both facing walls are exterior
const gapPlan = emptyPlan();
addRoom(gapPlan, "A", sq(0, 0, 10, 10));
addRoom(gapPlan, "B", sq(12, 0, 22, 10));
close(planTotals(gapPlan).exteriorLF, 80);
close(planTotals(gapPlan).interiorLF, 0);

// self-crossing outlines are rejected (shoelace area of a figure-8 is meaningless)
const bowtie = [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }];
assert.equal(isSimplePolygon(bowtie), false);
assert.equal(isValidRoomShape(bowtie), false);
assert.equal(isSimplePolygon(L), true);
assert.equal(isSimplePolygon(r), true);
assert.equal(isSimplePolygon([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }]), false); // folds back on itself
assert.equal(addRoom(emptyPlan(), "x", bowtie), null);
assert.equal(parsePlan({ rooms: [{ points: bowtie }] }).rooms.length, 0);
assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 2, y: -1 }, { x: 2, y: 1 }), true);
assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 5, y: -1 }, { x: 5, y: 1 }), false);

// negative coordinates keep their sign (was: -0.5 ft showed as 0' 6")
assert.equal(formatFeet(-0.5), "-0' 6\"");
assert.equal(formatFeet(-12.25), "-12' 3\"");
assert.equal(formatFeet(0), "0'");
assert.equal(formatFeet(11.999), "12'");

// ---- building-type export for the City Planner ----
const bp = samplePlan();
bp.buildingName = "Sample duplex";
bp.floors = 2;
bp.units = 2;
bp.rate = 100;
bp.finish = "standard";
bp.contingency = 10;
const bt = buildingType(bp);
assert.equal(bt.schema, "urban-dev/building-type");
assert.equal(bt.version, 1);
assert.equal(bt.name, "Sample duplex");
assert.equal(bt.footprintSqFt, 780);
assert.equal(bt.floors, 2);
assert.equal(bt.grossFloorAreaSqFt, 1560);
assert.equal(bt.units, 2);
assert.equal(bt.estimatedCost, 1560 * 100 * 1.1); // GFA x rate x finish 1.0 + 10%
assert.ok(bt.costBasis.note.includes("EXAMPLE"));
// floors / units / name survive save and load; junk falls back
const bpBack = parsePlan(serializePlan(bp));
assert.equal(bpBack.floors, 2);
assert.equal(bpBack.units, 2);
assert.equal(bpBack.buildingName, "Sample duplex");
const bpJunk = parsePlan({ rooms: [], floors: 0, units: -4, buildingName: "   " });
assert.equal(bpJunk.floors, 1);
assert.equal(bpJunk.units, 0);
assert.equal(bpJunk.buildingName, "My building");
assert.equal(parsePlan({ rooms: [], floors: null }).floors, 1);
// overlap still counted once in the exported footprint
assert.equal(buildingTotals(ov).footprintSqFt, 150);

// ---- wall schedule for the Drywall Estimator ----
// lengths still match the classifier after pieces carry openings
const pieceSum = (p) => wallPieces(p).reduce((s, w) => s + w.lengthFt, 0);
close(pieceSum(three), wallStats(three).uniqueLF);
close(pieceSum(ov), wallStats(ov).uniqueLF);
close(pieceSum(gapPlan), wallStats(gapPlan).uniqueLF);

// two rooms, one shared wall. The door is drawn on both faces and must count once.
// The window is only on the exterior.
const share = emptyPlan();
const left = addRoom(share, "Left", sq(0, 0, 10, 10));
const right = addRoom(share, "Right", sq(10, 0, 20, 10));
const doorA = makeOpening(left, 1, 5, "door", 3);
const doorB = makeOpening(right, 3, 5, "door", 6); // same place, wider copy
const winA = makeOpening(left, 0, 5, "window", 4);
share.openings.push(doorA, doorB, winA);
const sched = wallSchedule(share);
assert.equal(sched.schema, "urban-dev/wall-schedule");
assert.equal(sched.version, 1);
assert.equal(sched.source, "home-design-planner");
assert.equal(sched.wallHeightFt, DEFAULT_WALL_HEIGHT);
assert.equal(sched.floors, 1);
const sharedWall = sched.walls.filter((w) => w.kind === "interior");
const outsideWalls = sched.walls.filter((w) => w.kind === "exterior");
assert.equal(sharedWall.length, 1);
assert.equal(sharedWall[0].lengthFt, 10);
assert.equal(sharedWall[0].heightFt, 8);
assert.equal(sharedWall[0].sides, 2);
assert.equal(sharedWall[0].openings.length, 1);
assert.equal(sharedWall[0].openings[0].type, "door");
assert.equal(sharedWall[0].openings[0].widthFt, 6); // wider of the two copies
assert.equal(sharedWall[0].openings[0].heightFt, DOOR_OPENING_HEIGHT);
assert.equal(outsideWalls.reduce((s, w) => s + w.lengthFt, 0), 60);
assert.equal(outsideWalls.every((w) => w.sides === 1), true);
const extWindow = outsideWalls.flatMap((w) => w.openings).find((o) => o.type === "window");
assert.equal(extWindow.widthFt, 4);
assert.equal(extWindow.heightFt, WINDOW_OPENING_HEIGHT);
// face SF: exterior 60×8×1 + interior 10×8×2, minus the door on both sides and the window on one
assert.equal(sched.oneFloor.exteriorLF, 60);
assert.equal(sched.oneFloor.interiorLF, 10);
assert.equal(sched.oneFloor.wallLF, 70);
assert.equal(sched.oneFloor.grossFaceSqFt, 60 * 8 + 10 * 8 * 2);
assert.equal(sched.oneFloor.openingFaceSqFt, 6 * 7 * 2 + 4 * 5 * 1);
assert.equal(sched.oneFloor.netFaceSqFt, sched.oneFloor.grossFaceSqFt - sched.oneFloor.openingFaceSqFt);
assert.equal(sched.oneFloor.doors, 1);
assert.equal(sched.oneFloor.windows, 1);
assert.equal(sched.oneFloor.ceilingSqFt, 200);
// rooms[] is the estimator's shape. Shared wall is in BOTH rooms; the door is only on Left.
assert.equal(sched.rooms.length, 2);
for (const room of sched.rooms) {
  assert.equal(room.shape, "rectangle");
  assert.equal(room.height, 8);
  assert.equal(room.length, 10);
  assert.equal(room.width, 10);
  assert.equal(typeof room.doors, "number");
  assert.equal(typeof room.windows, "number");
}
const leftRoom = sched.rooms.find((r) => r.name === "Left");
const rightRoom = sched.rooms.find((r) => r.name === "Right");
assert.equal(leftRoom.doors, 1);
assert.equal(leftRoom.windows, 1);
assert.equal(rightRoom.doors, 1); // the duplicate drawing still belongs to Right
assert.equal(rightRoom.windows, 0);
// Drywall Estimator roomTakeoff: wallSqFt = 2 * (length + width) * height, ceiling = length * width.
// Shared walls are inside that perimeter on purpose; walls[] is the deduped schedule.
assert.equal(2 * (leftRoom.length + leftRoom.width) * leftRoom.height, 320);
assert.equal(leftRoom.length * leftRoom.width, 100);

// a second door far enough along the wall is a different opening
const pair = emptyPlan();
const long = addRoom(pair, "Hall", sq(0, 0, 20, 10));
pair.openings.push(makeOpening(long, 0, 4, "door", 3), makeOpening(long, 0, 16, "door", 3));
const pairSched = wallSchedule(pair);
const bottom = pairSched.walls.find((w) => w.openings.length === 2);
assert.ok(bottom);
assert.equal(bottom.kind, "exterior");
assert.equal(bottom.openings.filter((o) => o.type === "door").length, 2);
// a window on top of a door is not the same opening
pair.openings.push(makeOpening(long, 0, 4, "window", 3));
const mixed = wallSchedule(pair);
const mixedBottom = mixed.walls.find((w) => w.lengthFt === 20);
assert.equal(mixedBottom.openings.filter((o) => o.type === "door" && o.widthFt === 3).length, 2);
assert.equal(mixedBottom.openings.filter((o) => o.type === "window").length, 1);

// floors repeat the plan; the wall list stays one floor and building totals scale
share.floors = 3;
share.wallHeight = 9;
const stacked = wallSchedule(share);
assert.equal(stacked.floors, 3);
assert.equal(stacked.wallHeightFt, 9);
assert.equal(stacked.walls.length, sched.walls.length);
assert.equal(stacked.oneFloor.exteriorLF, 60);
assert.equal(stacked.oneFloor.grossFaceSqFt, 60 * 9 + 10 * 9 * 2);
assert.equal(stacked.building.exteriorLF, 180);
assert.equal(stacked.building.interiorLF, 30);
assert.equal(stacked.building.doors, 3);
assert.equal(stacked.building.windows, 3);
assert.equal(stacked.building.netFaceSqFt, stacked.oneFloor.netFaceSqFt * 3);
assert.equal(stacked.rooms[0].height, 9);

// a short wall clips the deduction to the wall height, and the file still reports the 7 ft assumption
const short = emptyPlan();
short.wallHeight = 6;
const box = addRoom(short, "Box", sq(0, 0, 12, 10));
short.openings.push(makeOpening(box, 0, 6, "door", 3));
const shortSched = wallSchedule(short);
assert.equal(shortSched.wallHeightFt, 6);
assert.equal(shortSched.walls.find((w) => w.openings.length).openings[0].heightFt, 7);
assert.equal(shortSched.oneFloor.openingFaceSqFt, 3 * 6 * 1); // deducted only up to the wall
assert.equal(drywallQuantities({ rooms: short.rooms, openings: short.openings, wallHeight: 100 }).heightFt, 30);
assert.equal(drywallQuantities({ rooms: [], openings: [] }).heightFt, 8);

// L-shape becomes the box with the same perimeter and the same area (15 × 5)
const lPlan = emptyPlan();
addRoom(lPlan, "Elbow", L);
const lRoom = wallSchedule(lPlan).rooms[0];
assert.equal(lRoom.shape, "equivalent");
assert.equal(lRoom.length, 15);
assert.equal(lRoom.width, 5);
assert.equal(lRoom.areaSqFt, 75);
assert.equal(lRoom.perimeterFt, 40);
assert.equal(2 * (lRoom.length + lRoom.width) * lRoom.height, 40 * 8);
assert.equal(lRoom.length * lRoom.width, 75);

// a rotated square is still a rectangle
const diamondRoom = [{ x: 5, y: 0 }, { x: 10, y: 5 }, { x: 5, y: 10 }, { x: 0, y: 5 }];
const diamondSides = rectangleSides(diamondRoom);
close(diamondSides.length, 5 * Math.SQRT2);
close(diamondSides.width, 5 * Math.SQRT2);
assert.equal(roomBox(diamondRoom).shape, "rectangle");

// a regular hexagon has no equal-perimeter equal-area rectangle, so the perimeter is split
// and the real ceiling stays on areaSqFt
const hex = [];
for (let i = 0; i < 6; i += 1) {
  const a = (i * Math.PI) / 3;
  hex.push({ x: 10 * Math.cos(a), y: 10 * Math.sin(a) });
}
const hexBox = roomBox(hex);
assert.equal(hexBox.shape, "perimeter");
close(2 * (hexBox.length + hexBox.width), hexBox.perimeterFt);
assert.ok(Math.abs(hexBox.length * hexBox.width - hexBox.areaSqFt) > 1);

// sample house: schedule totals match the plan, every opening is kept, rooms are rectangles
const sampleSched = wallSchedule(s);
assert.equal(sampleSched.name, s.buildingName);
assert.equal(sampleSched.oneFloor.exteriorLF, st.exteriorLF);
assert.equal(sampleSched.oneFloor.interiorLF, st.interiorLF);
assert.equal(sampleSched.oneFloor.wallLF, st.wallLF);
assert.equal(sampleSched.oneFloor.ceilingSqFt, 780);
assert.equal(sampleSched.oneFloor.doors, 6);
assert.equal(sampleSched.oneFloor.windows, 6);
const sampleOpenings = sampleSched.walls.flatMap((w) => w.openings);
assert.equal(sampleOpenings.length, 12);
close(sampleOpenings.reduce((sum, o) => sum + o.widthFt, 0), s.openings.reduce((sum, o) => sum + o.width, 0));
assert.equal(sampleSched.rooms.length, 6);
assert.ok(sampleSched.rooms.every((r) => r.shape === "rectangle"));
assert.equal(sampleSched.rooms.reduce((sum, r) => sum + r.areaSqFt, 0), 780);
const wideDoor = sampleSched.walls.find((w) => w.openings.some((o) => o.type === "door" && o.widthFt === 6));
assert.equal(wideDoor.kind, "interior");
assert.equal(wideDoor.sides, 2);
// overlapping rooms: ceiling is the union, room areas still sum
const ovSched = wallSchedule(ov);
assert.equal(ovSched.oneFloor.ceilingSqFt, 150);
assert.equal(ovSched.rooms.reduce((sum, r) => sum + r.areaSqFt, 0), 200);
assert.equal(ovSched.oneFloor.exteriorLF, 50);
assert.equal(ovSched.oneFloor.interiorLF, 20);

// matches the worked example in SCHEMA.md: 10×10 room, one 3 ft door, 8 ft walls
const ex = emptyPlan();
const exRoom = addRoom(ex, "Room 1", sq(0, 0, 10, 10));
ex.openings.push(makeOpening(exRoom, 0, 5, "door", 3));
const exSched = wallSchedule(ex);
assert.equal(exSched.oneFloor.exteriorLF, 40);
assert.equal(exSched.oneFloor.grossFaceSqFt, 320);
assert.equal(exSched.oneFloor.openingFaceSqFt, 21);
assert.equal(exSched.oneFloor.netFaceSqFt, 299);
assert.equal(exSched.walls.length, 4);
assert.equal(exSched.walls.filter((w) => w.openings.length).length, 1);
assert.equal(exSched.rooms[0].doors, 1);
assert.equal(exSched.rooms[0].length * exSched.rooms[0].width, 100);

// empty plan is a valid file with nothing in it
const emptySched = wallSchedule(emptyPlan());
assert.equal(emptySched.schema, "urban-dev/wall-schedule");
assert.equal(emptySched.walls.length, 0);
assert.equal(emptySched.rooms.length, 0);
assert.equal(emptySched.oneFloor.wallLF, 0);
assert.equal(emptySched.oneFloor.netFaceSqFt, 0);
assert.equal(emptySched.building.wallLF, 0);

// wall height survives save/load and hostile values clamp into 6..30
const withHeight = samplePlan();
withHeight.wallHeight = 9.5;
assert.equal(parsePlan(serializePlan(withHeight)).wallHeight, 9.5);
assert.equal(parsePlan({ rooms: [], wallHeight: 40 }).wallHeight, 30);
assert.equal(parsePlan({ rooms: [], wallHeight: 2 }).wallHeight, 6);
assert.equal(parsePlan({ rooms: [], wallHeight: true }).wallHeight, 8);
assert.equal(parsePlan({ rooms: [] }).wallHeight, DEFAULT_WALL_HEIGHT);

console.log("All plan tests passed.");

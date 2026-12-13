import assert from "node:assert/strict";
import {
  snap, polygonArea, polygonPerimeter, rectPoints, cleanPolygon, centroid, pointInPolygon,
  projectToSegment, nearestWall, makeOpening, openingGeometry, inwardNormal, collinearOverlap,
  planTotals, estimateCost, FINISH_LEVELS, emptyPlan, addRoom, removeRoom, translateRoom,
  samplePlan, parsePlan, serializePlan, formatFeet, formatMoney, unionArea, isSimplePolygon, isValidRoomShape,
  wallStats, segmentsIntersect, buildingType, buildingTotals, floorPlanFile,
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

// ---- floor plan for the Drywall Estimator ----
assert.equal(emptyPlan().ceilingHeightFt, 8);
assert.equal(parsePlan({ rooms: [] }).ceilingHeightFt, 8);
assert.equal(parsePlan({ rooms: [], ceilingHeightFt: 9.5 }).ceilingHeightFt, 9.5);
assert.equal(parsePlan({ rooms: [], ceilingHeightFt: 100 }).ceilingHeightFt, 30);
assert.equal(parsePlan({ rooms: [], ceilingHeightFt: 2 }).ceilingHeightFt, 6);
assert.equal(parsePlan({ rooms: [], ceilingHeightFt: "tall" }).ceilingHeightFt, 8);
const savedHeight = parsePlan(serializePlan({ ...samplePlan(), ceilingHeightFt: 9 }));
assert.equal(savedHeight.ceilingHeightFt, 9);
const fpPlan = samplePlan();
fpPlan.buildingName = "Sample house";
fpPlan.ceilingHeightFt = 9;
const fp = floorPlanFile(fpPlan);
assert.equal(fp.schema, "urban-dev/floor-plan");
assert.equal(fp.version, 1);
assert.equal(fp.source, "home-design-planner");
assert.equal(fp.buildingName, "Sample house");
assert.equal(fp.ceilingHeightFt, 9);
assert.equal(fp.rooms.length, fpPlan.rooms.length);
assert.ok(fp.rooms.every((r) => r.points.length >= 3 && r.id && r.name));
assert.equal(fp.openings.length, fpPlan.openings.length);
assert.ok(fp.openings.every((o) => (o.type === "door" || o.type === "window") && o.roomId && Number.isInteger(o.edge)));
// the unlabeled Export JSON carries the same height, which the Drywall Estimator also reads
assert.equal(JSON.parse(serializePlan(fpPlan)).ceilingHeightFt, 9);
assert.equal(floorPlanFile({ ...emptyPlan(), ceilingHeightFt: 3 }).ceilingHeightFt, 6);

console.log("All plan tests passed.");

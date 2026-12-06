import assert from "node:assert/strict";
import {
  snap, polygonArea, polygonPerimeter, rectPoints, cleanPolygon, centroid, pointInPolygon,
  projectToSegment, nearestWall, makeOpening, openingGeometry, inwardNormal, collinearOverlap,
  planTotals, estimateCost, FINISH_LEVELS, emptyPlan, addRoom, removeRoom, translateRoom,
  samplePlan, parsePlan, serializePlan, formatFeet, formatMoney,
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

console.log("All plan tests passed.");

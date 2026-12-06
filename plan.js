/**
 * Floor-plan math for the Home Design Planner.
 * Pure functions only: no DOM, no storage. All lengths are in feet.
 * Cost numbers are EXAMPLE assumptions you edit in the UI, not market data.
 */

export const SNAP_STEPS = [0.5, 1, 2];
export const DEFAULT_SNAP = 1;
export const DEFAULT_DOOR_WIDTH = 3;
export const DEFAULT_WINDOW_WIDTH = 4;
export const EPS = 1e-6;

/** EXAMPLE finish-level multipliers applied to the base $/SF. Editable via the base rate only. */
export const FINISH_LEVELS = {
  basic: { id: "basic", label: "Basic", multiplier: 0.85 },
  standard: { id: "standard", label: "Standard", multiplier: 1 },
  upgraded: { id: "upgraded", label: "Upgraded", multiplier: 1.3 },
  custom: { id: "custom", label: "High-end custom", multiplier: 1.75 },
};
export const DEFAULT_RATE = 150; // EXAMPLE $/SF
export const DEFAULT_CONTINGENCY = 10; // EXAMPLE percent

let idCounter = 0;
export function newId(prefix = "id") {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;
}

export function snap(value, step = DEFAULT_SNAP) {
  if (!(step > 0)) return value;
  return Math.round(value / step) * step + 0; // + 0 turns -0 into 0
}

export function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function polygonArea(points) {
  if (!Array.isArray(points) || points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function polygonPerimeter(points) {
  if (!Array.isArray(points) || points.length < 2) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    sum += dist(points[i], points[(i + 1) % points.length]);
  }
  return sum;
}

export function rectPoints(a, b) {
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const y1 = Math.max(a.y, b.y);
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/** Remove repeated points (including a last point equal to the first). */
export function cleanPolygon(points) {
  const out = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || dist(last, p) > EPS) out.push({ x: p.x, y: p.y });
  }
  while (out.length > 1 && dist(out[0], out[out.length - 1]) <= EPS) out.pop();
  return out;
}

export function isValidRoomShape(points) {
  return Array.isArray(points) && points.length >= 3 && polygonArea(points) > EPS;
}

export function bounds(points) {
  if (!points.length) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1, width: x1 - x0, height: y1 - y0 };
}

export function centroid(points) {
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    const cross = p.x * q.y - q.x * p.y;
    a2 += cross;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  if (Math.abs(a2) < EPS) {
    const b = bounds(points);
    return b ? { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 } : { x: 0, y: 0 };
  }
  return { x: cx / (3 * a2), y: cy / (3 * a2) };
}

export function pointInPolygon(p, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i];
    const b = points[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export function edgeOf(room, edge) {
  const n = room.points.length;
  return { a: room.points[edge % n], b: room.points[(edge + 1) % n] };
}

/** Closest point on segment ab to p, with t in 0..1 and the distance. */
export function projectToSegment(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 < EPS ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  const point = { x: a.x + dx * t, y: a.y + dy * t };
  return { t, point, distance: dist(p, point) };
}

/**
 * Find the nearest wall to p within maxDist. Returns { roomId, edge, t, point, distance } or null.
 */
export function nearestWall(plan, p, maxDist) {
  let best = null;
  for (const room of plan.rooms) {
    for (let e = 0; e < room.points.length; e += 1) {
      const { a, b } = edgeOf(room, e);
      const hit = projectToSegment(p, a, b);
      if (hit.distance <= maxDist && (!best || hit.distance < best.distance)) {
        best = { roomId: room.id, edge: e, t: hit.t, point: hit.point, distance: hit.distance };
      }
    }
  }
  return best;
}

/**
 * Build an opening on a wall. `along` is the clicked point's distance from the edge start in feet;
 * it is snapped to `step` and clamped so the opening fits. Returns null if the wall is too short.
 */
export function makeOpening(room, edge, along, type, width, step = 0.5) {
  const { a, b } = edgeOf(room, edge);
  const len = dist(a, b);
  if (!(width > 0) || len + EPS < width) return null;
  const centerAlong = Math.max(width / 2, Math.min(len - width / 2, snap(along, step)));
  return {
    id: newId(type),
    type,
    roomId: room.id,
    edge,
    t: centerAlong / len,
    width,
  };
}

/** World-space endpoints and center of an opening along its wall. */
export function openingGeometry(room, opening) {
  const { a, b } = edgeOf(room, opening.edge);
  const len = dist(a, b);
  if (len < EPS) return null;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const cx = a.x + (b.x - a.x) * opening.t;
  const cy = a.y + (b.y - a.y) * opening.t;
  const half = Math.min(opening.width, len) / 2;
  return {
    center: { x: cx, y: cy },
    start: { x: cx - ux * half, y: cy - uy * half },
    end: { x: cx + ux * half, y: cy + uy * half },
    dir: { x: ux, y: uy },
    width: half * 2,
  };
}

/** Unit normal of an edge that points into the room. */
export function inwardNormal(room, edge) {
  const { a, b } = edgeOf(room, edge);
  const len = dist(a, b) || 1;
  let nx = -(b.y - a.y) / len;
  let ny = (b.x - a.x) / len;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if (!pointInPolygon({ x: mid.x + nx * 0.05, y: mid.y + ny * 0.05 }, room.points)) {
    nx = -nx;
    ny = -ny;
  }
  return { x: nx, y: ny };
}

export function roomStats(room) {
  return {
    areaSqFt: polygonArea(room.points),
    perimeterLF: polygonPerimeter(room.points),
  };
}

/** Length of overlap between two segments if they are collinear, else 0. */
export function collinearOverlap(a1, b1, a2, b2, tol = 1e-4) {
  const d1x = b1.x - a1.x;
  const d1y = b1.y - a1.y;
  const len1 = Math.hypot(d1x, d1y);
  const len2 = Math.hypot(b2.x - a2.x, b2.y - a2.y);
  if (len1 < EPS || len2 < EPS) return 0;
  const ux = d1x / len1;
  const uy = d1y / len1;
  const off = (p) => Math.abs((p.x - a1.x) * uy - (p.y - a1.y) * ux);
  if (off(a2) > tol || off(b2) > tol) return 0;
  const s = (p) => (p.x - a1.x) * ux + (p.y - a1.y) * uy;
  const lo = Math.max(0, Math.min(s(a2), s(b2)));
  const hi = Math.min(len1, Math.max(s(a2), s(b2)));
  return Math.max(0, hi - lo);
}

/** Total length where walls of different rooms sit on top of each other. */
export function sharedWallLF(plan) {
  let shared = 0;
  const rooms = plan.rooms;
  for (let i = 0; i < rooms.length; i += 1) {
    for (let j = i + 1; j < rooms.length; j += 1) {
      for (let e1 = 0; e1 < rooms[i].points.length; e1 += 1) {
        const s1 = edgeOf(rooms[i], e1);
        for (let e2 = 0; e2 < rooms[j].points.length; e2 += 1) {
          const s2 = edgeOf(rooms[j], e2);
          shared += collinearOverlap(s1.a, s1.b, s2.a, s2.b);
        }
      }
    }
  }
  return shared;
}

export function planTotals(plan) {
  let totalSqFt = 0;
  let perimeterLF = 0;
  for (const room of plan.rooms) {
    const s = roomStats(room);
    totalSqFt += s.areaSqFt;
    perimeterLF += s.perimeterLF;
  }
  const sharedLF = sharedWallLF(plan);
  const doors = plan.openings.filter((o) => o.type === "door").length;
  const windows = plan.openings.filter((o) => o.type === "window").length;
  return {
    rooms: plan.rooms.length,
    totalSqFt,
    // Walls drawn by two rooms count once, so wall LF is unique wall length.
    wallLF: perimeterLF - sharedLF,
    interiorLF: sharedLF,
    exteriorLF: perimeterLF - 2 * sharedLF,
    perimeterSumLF: perimeterLF,
    doors,
    windows,
  };
}

export function estimateCost({ totalSqFt, rate, finish, contingencyPercent }) {
  const level = FINISH_LEVELS[finish] || FINISH_LEVELS.standard;
  const r = Number.isFinite(rate) && rate >= 0 ? rate : 0;
  const c = Number.isFinite(contingencyPercent) && contingencyPercent >= 0 ? contingencyPercent : 0;
  const effectiveRate = r * level.multiplier;
  const base = totalSqFt * effectiveRate;
  const contingency = base * (c / 100);
  return {
    multiplier: level.multiplier,
    effectiveRate,
    base,
    contingency,
    total: base + contingency,
  };
}

export function formatFeet(ft) {
  if (!Number.isFinite(ft)) return "";
  const totalInches = Math.round(ft * 12);
  const feet = Math.trunc(totalInches / 12);
  const inches = Math.abs(totalInches % 12);
  return inches ? `${feet}' ${inches}"` : `${feet}'`;
}

export function formatNumber(n, digits = 0) {
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function formatMoney(n) {
  if (!Number.isFinite(n)) return "$0";
  return "$" + Math.round(n).toLocaleString("en-US");
}

export function emptyPlan() {
  return {
    version: 1,
    snap: DEFAULT_SNAP,
    rate: DEFAULT_RATE,
    finish: "standard",
    contingency: DEFAULT_CONTINGENCY,
    rooms: [],
    openings: [],
    labels: [],
  };
}

export function addRoom(plan, name, points) {
  const clean = cleanPolygon(points);
  if (!isValidRoomShape(clean)) return null;
  const room = { id: newId("room"), name: name || `Room ${plan.rooms.length + 1}`, points: clean };
  plan.rooms.push(room);
  return room;
}

export function removeRoom(plan, roomId) {
  plan.rooms = plan.rooms.filter((r) => r.id !== roomId);
  plan.openings = plan.openings.filter((o) => o.roomId !== roomId);
}

export function translateRoom(room, dx, dy) {
  for (const p of room.points) {
    p.x += dx;
    p.y += dy;
  }
}

/** Small sample: a 30 x 26 ft house made of six rectangles sharing walls. */
export function samplePlan() {
  const plan = emptyPlan();
  const rect = (name, x0, y0, x1, y1) => addRoom(plan, name, rectPoints({ x: x0, y: y0 }, { x: x1, y: y1 }));
  const living = rect("Living", 0, 0, 18, 14);
  const kitchen = rect("Kitchen", 18, 0, 30, 14);
  const bed1 = rect("Bedroom 1", 0, 14, 13, 26);
  const bath = rect("Bath", 13, 14, 21, 22);
  const hall = rect("Hall", 13, 22, 21, 26);
  const bed2 = rect("Bedroom 2", 21, 14, 30, 26);
  const open = (room, edge, point, type, width) => {
    const { a, b } = edgeOf(room, edge);
    const hit = projectToSegment(point, a, b);
    const o = makeOpening(room, edge, hit.t * dist(a, b), type, width);
    if (o) plan.openings.push(o);
  };
  open(living, 0, { x: 9, y: 0 }, "window", 5);
  open(living, 3, { x: 0, y: 7 }, "window", 4);
  open(living, 1, { x: 18, y: 7 }, "door", 6);
  open(living, 2, { x: 15, y: 14 }, "door", 3);
  open(kitchen, 0, { x: 24, y: 0 }, "window", 4);
  open(kitchen, 1, { x: 30, y: 7 }, "door", 3);
  open(bed1, 3, { x: 0, y: 20 }, "window", 4);
  open(bed1, 1, { x: 13, y: 24 }, "door", 3);
  open(bath, 0, { x: 17, y: 14 }, "door", 2.5);
  open(bed2, 1, { x: 30, y: 20 }, "window", 4);
  open(bed2, 3, { x: 21, y: 24 }, "door", 3);
  open(hall, 2, { x: 17, y: 26 }, "window", 3);
  plan.labels.push({ id: newId("label"), text: "Front yard", x: 9, y: -2 });
  return plan;
}

const clampNum = (v, lo, hi, fallback) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
};

/** Validate and normalise untrusted JSON (from import or localStorage). Throws on garbage. */
export function parsePlan(input) {
  const raw = typeof input === "string" ? JSON.parse(input) : input;
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.rooms)) {
    throw new Error("This file is not a Home Design Planner plan.");
  }
  const plan = emptyPlan();
  plan.snap = SNAP_STEPS.includes(raw.snap) ? raw.snap : DEFAULT_SNAP;
  plan.rate = clampNum(raw.rate, 0, 100000, DEFAULT_RATE);
  plan.finish = FINISH_LEVELS[raw.finish] ? raw.finish : "standard";
  plan.contingency = clampNum(raw.contingency, 0, 100, DEFAULT_CONTINGENCY);
  const ids = new Set();
  for (const r of raw.rooms.slice(0, 500)) {
    if (!r || !Array.isArray(r.points)) continue;
    const pts = r.points
      .slice(0, 200)
      .map((p) => ({ x: Number(p && p.x), y: Number(p && p.y) }))
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    const clean = cleanPolygon(pts);
    if (!isValidRoomShape(clean)) continue;
    let id = typeof r.id === "string" && r.id && !ids.has(r.id) ? r.id : newId("room");
    ids.add(id);
    plan.rooms.push({ id, name: String(r.name ?? "Room").slice(0, 60), points: clean });
  }
  const roomById = new Map(plan.rooms.map((r) => [r.id, r]));
  for (const o of Array.isArray(raw.openings) ? raw.openings.slice(0, 2000) : []) {
    const room = o && roomById.get(o.roomId);
    if (!room || (o.type !== "door" && o.type !== "window")) continue;
    const edge = Math.trunc(Number(o.edge));
    if (!(edge >= 0 && edge < room.points.length)) continue;
    plan.openings.push({
      id: typeof o.id === "string" && o.id ? o.id : newId(o.type),
      type: o.type,
      roomId: room.id,
      edge,
      t: clampNum(o.t, 0, 1, 0.5),
      width: clampNum(o.width, 0.5, 30, o.type === "door" ? DEFAULT_DOOR_WIDTH : DEFAULT_WINDOW_WIDTH),
    });
  }
  for (const l of Array.isArray(raw.labels) ? raw.labels.slice(0, 500) : []) {
    if (!l || !Number.isFinite(Number(l.x)) || !Number.isFinite(Number(l.y))) continue;
    plan.labels.push({
      id: typeof l.id === "string" && l.id ? l.id : newId("label"),
      text: String(l.text ?? "").slice(0, 80),
      x: Number(l.x),
      y: Number(l.y),
    });
  }
  return plan;
}

export function serializePlan(plan) {
  return JSON.stringify(plan, null, 2);
}

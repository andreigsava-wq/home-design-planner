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

/** Ceiling height for the wall schedule. Same range the Drywall Estimator accepts. */
export const DEFAULT_WALL_HEIGHT = 8;
export const MIN_WALL_HEIGHT = 6;
export const MAX_WALL_HEIGHT = 30;
/** Opening heights the Drywall Estimator deducts: doors 3×7 ft, windows 3×5 ft. Widths come from the drawing. */
export const DOOR_OPENING_HEIGHT = 7;
export const WINDOW_OPENING_HEIGHT = 5;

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

/** True if segments p1-p2 and p3-p4 touch or cross (collinear overlaps included). */
export function segmentsIntersect(p1, p2, p3, p4, eps = 1e-9) {
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const onSeg = (p, q, r) =>
    Math.min(p.x, r.x) - eps <= q.x && q.x <= Math.max(p.x, r.x) + eps &&
    Math.min(p.y, r.y) - eps <= q.y && q.y <= Math.max(p.y, r.y) + eps;
  const d1 = cross(p3, p4, p1);
  const d2 = cross(p3, p4, p2);
  const d3 = cross(p1, p2, p3);
  const d4 = cross(p1, p2, p4);
  if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))) return true;
  if (Math.abs(d1) <= eps && onSeg(p3, p1, p4)) return true;
  if (Math.abs(d2) <= eps && onSeg(p3, p2, p4)) return true;
  if (Math.abs(d3) <= eps && onSeg(p1, p3, p2)) return true;
  if (Math.abs(d4) <= eps && onSeg(p1, p4, p2)) return true;
  return false;
}

/** A room outline must not cross or touch itself (a figure-8 has a meaningless shoelace area). */
export function isSimplePolygon(points) {
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const a1 = points[i];
    const a2 = points[(i + 1) % n];
    for (let j = i + 1; j < n; j += 1) {
      const b1 = points[j];
      const b2 = points[(j + 1) % n];
      const adjacent = j === i + 1 || (i === 0 && j === n - 1);
      if (adjacent) {
        // neighbours share one corner; they must not fold back over each other
        const shared = j === i + 1 ? a2 : a1;
        const other1 = j === i + 1 ? a1 : a2;
        const other2 = j === i + 1 ? b2 : b1;
        const cr = (other1.x - shared.x) * (other2.y - shared.y) - (other1.y - shared.y) * (other2.x - shared.x);
        const dot = (other1.x - shared.x) * (other2.x - shared.x) + (other1.y - shared.y) * (other2.y - shared.y);
        if (Math.abs(cr) < 1e-9 && dot > 0) return false;
        continue;
      }
      if (segmentsIntersect(a1, a2, b1, b2)) return false;
    }
  }
  return true;
}

export function isValidRoomShape(points) {
  return Array.isArray(points) && points.length >= 3 && polygonArea(points) > EPS && isSimplePolygon(points);
}

/**
 * Exact area of the union of simple polygons (overlaps counted once).
 * Vertical-slab sweep: between consecutive "event" x values (all corners and all edge crossings)
 * the covered height changes linearly, so width x height-at-the-middle is exact for each slab.
 */
export function unionArea(polygons) {
  const polys = polygons.filter((p) => Array.isArray(p) && p.length >= 3);
  if (!polys.length) return 0;
  const edges = [];
  const xs = [];
  for (const p of polys) {
    for (let i = 0; i < p.length; i += 1) {
      edges.push([p[i], p[(i + 1) % p.length]]);
      xs.push(p[i].x);
    }
  }
  for (let i = 0; i < edges.length; i += 1) {
    const [a, b] = edges[i];
    for (let j = i + 1; j < edges.length; j += 1) {
      const [c, d] = edges[j];
      const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
      if (Math.abs(den) < 1e-12) continue;
      const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den;
      const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
      if (t > 0 && t < 1 && u > 0 && u < 1) xs.push(a.x + t * (b.x - a.x));
    }
  }
  xs.sort((m, n) => m - n);
  let area = 0;
  for (let k = 0; k + 1 < xs.length; k += 1) {
    const x0 = xs[k];
    const x1 = xs[k + 1];
    if (x1 - x0 < 1e-12) continue;
    const xm = (x0 + x1) / 2;
    const spans = [];
    for (const p of polys) {
      const ys = [];
      for (let i = 0; i < p.length; i += 1) {
        const a = p[i];
        const b = p[(i + 1) % p.length];
        if ((a.x <= xm && b.x > xm) || (b.x <= xm && a.x > xm)) ys.push(a.y + ((xm - a.x) * (b.y - a.y)) / (b.x - a.x));
      }
      ys.sort((m, n) => m - n);
      for (let i = 0; i + 1 < ys.length; i += 2) spans.push([ys[i], ys[i + 1]]);
    }
    spans.sort((m, n) => m[0] - n[0]);
    let covered = 0;
    let lo = -Infinity;
    let hi = -Infinity;
    for (const [s0, s1] of spans) {
      if (s0 > hi) {
        if (hi > lo) covered += hi - lo;
        lo = s0;
        hi = s1;
      } else if (s1 > hi) hi = s1;
    }
    if (hi > lo) covered += hi - lo;
    area += covered * (x1 - x0);
  }
  return area;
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

function intervalOverlap(a0, a1, b0, b1) {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/** Two records of the same opening (one on each room of a shared wall) collapse to the wider one. */
function dedupeOpenings(list) {
  const sorted = list
    .map((o) => ({ type: o.type, lo: o.lo, hi: o.hi, widthFt: o.hi - o.lo }))
    .sort((a, b) => a.lo - b.lo || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
  const kept = [];
  for (const o of sorted) {
    const prev = kept.find((k) => k.type === o.type && intervalOverlap(k.lo, k.hi, o.lo, o.hi) > 0.5 * Math.min(k.widthFt, o.widthFt) - 1e-9);
    if (!prev) kept.push({ ...o });
    else if (o.widthFt > prev.widthFt) {
      prev.lo = o.lo;
      prev.hi = o.hi;
      prev.widthFt = o.widthFt;
    }
  }
  return kept;
}

/**
 * Unique wall pieces. Collinear edges from any rooms are merged so a wall drawn twice counts once.
 * Each piece is classed by looking just past both faces: room on both sides is interior, otherwise exterior.
 * Openings whose centre lies on the piece are attached, and a door drawn on both faces of a shared wall
 * is kept once. This stays right when rooms share walls, overlap, or leave gaps.
 */
export function wallPieces(plan) {
  const groups = [];
  const openings = Array.isArray(plan.openings) ? plan.openings : [];
  const height = wallHeightOf(plan);
  for (const room of plan.rooms) {
    for (let e = 0; e < room.points.length; e += 1) {
      const { a, b } = edgeOf(room, e);
      const len = dist(a, b);
      if (len < EPS) continue;
      let ux = (b.x - a.x) / len;
      let uy = (b.y - a.y) / len;
      if (ux < -EPS || (Math.abs(ux) <= EPS && uy < 0)) {
        ux = -ux;
        uy = -uy;
      }
      const c = a.x * uy - a.y * ux; // signed distance of the line from the origin
      let g = groups.find((q) => Math.abs(q.ux * uy - q.uy * ux) < 1e-9 && Math.abs(q.c - c) < 1e-4);
      if (!g) {
        g = { ux, uy, c, spans: [], openings: [] };
        groups.push(g);
      }
      const s1 = a.x * g.ux + a.y * g.uy;
      const s2 = b.x * g.ux + b.y * g.uy;
      g.spans.push([Math.min(s1, s2), Math.max(s1, s2)]);
      for (const o of openings) {
        if (!o || o.roomId !== room.id || o.edge !== e) continue;
        if (o.type !== "door" && o.type !== "window") continue;
        if (!(o.width > 0)) continue;
        const t = Math.max(0, Math.min(1, Number(o.t)));
        if (!Number.isFinite(t)) continue;
        const center = s1 + (s2 - s1) * t;
        const half = o.width / 2;
        g.openings.push({ type: o.type, lo: center - half, hi: center + half });
      }
    }
  }
  const inAnyRoom = (p) => plan.rooms.some((r) => pointInPolygon(p, r.points));
  const pieces = [];
  for (const g of groups) {
    const cuts = [...new Set(g.spans.flat())].sort((m, n) => m - n);
    const covered = [];
    for (let k = 0; k + 1 < cuts.length; k += 1) {
      const s0 = cuts[k];
      const s1 = cuts[k + 1];
      if (s1 - s0 < EPS) continue;
      const sm = (s0 + s1) / 2;
      if (!g.spans.some(([lo, hi]) => lo <= sm && sm <= hi)) continue;
      covered.push([s0, s1]);
    }
    covered.forEach(([s0, s1], index) => {
      const len = s1 - s0;
      const sm = (s0 + s1) / 2;
      // point on the wall: origin-projection along the normal plus distance along the line
      const nx = g.uy;
      const ny = -g.ux;
      const px = g.ux * sm + nx * g.c;
      const py = g.uy * sm + ny * g.c;
      const off = 0.01;
      const sideA = inAnyRoom({ x: px + nx * off, y: py + ny * off });
      const sideB = inAnyRoom({ x: px - nx * off, y: py - ny * off });
      const kind = sideA && sideB ? "interior" : "exterior";
      const last = index === covered.length - 1;
      const onPiece = g.openings.filter((o) => {
        const center = (o.lo + o.hi) / 2;
        if (center < s0 - 1e-6) return false;
        return last ? center <= s1 + 1e-6 : center < s1 - 1e-6;
      });
      const pieceOpenings = dedupeOpenings(onPiece).map((o) => ({
        type: o.type,
        widthFt: Math.min(o.widthFt, len),
        heightFt: o.type === "door" ? DOOR_OPENING_HEIGHT : WINDOW_OPENING_HEIGHT,
      }));
      pieces.push({
        lengthFt: len,
        heightFt: height,
        kind,
        sides: kind === "interior" ? 2 : 1,
        openings: pieceOpenings,
      });
    });
  }
  return pieces;
}

/** Unique wall length, split into exterior and interior. Sum of wallPieces. */
export function wallStats(plan) {
  let unique = 0;
  let exterior = 0;
  let interior = 0;
  for (const piece of wallPieces(plan)) {
    unique += piece.lengthFt;
    if (piece.kind === "interior") interior += piece.lengthFt;
    else exterior += piece.lengthFt;
  }
  return { uniqueLF: unique, exteriorLF: exterior, interiorLF: interior };
}

/** Wall height in feet, clamped to the range the Drywall Estimator accepts (6 to 30). */
export function wallHeightOf(plan) {
  const n = Number(plan && plan.wallHeight);
  if (!Number.isFinite(n)) return DEFAULT_WALL_HEIGHT;
  return Math.min(MAX_WALL_HEIGHT, Math.max(MIN_WALL_HEIGHT, n));
}

export function planTotals(plan) {
  let roomSqFt = 0;
  let perimeterLF = 0;
  for (const room of plan.rooms) {
    const s = roomStats(room);
    roomSqFt += s.areaSqFt;
    perimeterLF += s.perimeterLF;
  }
  const grossSqFt = unionArea(plan.rooms.map((r) => r.points));
  const walls = wallStats(plan);
  const doors = plan.openings.filter((o) => o.type === "door").length;
  const windows = plan.openings.filter((o) => o.type === "window").length;
  const overlapSqFt = Math.max(0, roomSqFt - grossSqFt);
  return {
    rooms: plan.rooms.length,
    totalSqFt: grossSqFt, // footprint of all rooms with overlaps counted once
    roomSqFt, // plain sum of room areas (bigger than totalSqFt when rooms overlap)
    overlapSqFt: overlapSqFt < 1e-6 ? 0 : overlapSqFt,
    wallLF: walls.uniqueLF,
    interiorLF: walls.interiorLF,
    exteriorLF: walls.exteriorLF,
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
  const totalInches = Math.round(Math.abs(ft) * 12);
  const sign = ft < 0 && totalInches > 0 ? "-" : "";
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return inches ? `${sign}${feet}' ${inches}"` : `${sign}${feet}'`;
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
    buildingName: "My building",
    floors: 1, // identical floors stacked on this footprint
    units: 1, // dwelling units in the whole building
    wallHeight: DEFAULT_WALL_HEIGHT, // EXAMPLE ceiling height, feet, for the drywall schedule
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
  if (v === null || v === "" || typeof v === "boolean" || !Number.isFinite(n)) return fallback;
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
  plan.buildingName = typeof raw.buildingName === "string" && raw.buildingName.trim() ? raw.buildingName.trim().slice(0, 60) : "My building";
  plan.floors = Math.round(clampNum(raw.floors, 1, 200, 1));
  plan.units = Math.round(clampNum(raw.units, 0, 5000, 1));
  plan.wallHeight = clampNum(raw.wallHeight, MIN_WALL_HEIGHT, MAX_WALL_HEIGHT, DEFAULT_WALL_HEIGHT);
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

export const BUILDING_TYPE_SCHEMA = "urban-dev/building-type";
export const BUILDING_TYPE_VERSION = 1;

/** Gross floor area and EXAMPLE cost of the whole building: footprint x floors. */
export function buildingTotals(plan) {
  const t = planTotals(plan);
  const floors = Math.max(1, Math.round(plan.floors || 1));
  const grossFloorAreaSqFt = t.totalSqFt * floors;
  const cost = estimateCost({ totalSqFt: grossFloorAreaSqFt, rate: plan.rate, finish: plan.finish, contingencyPercent: plan.contingency });
  return { footprintSqFt: t.totalSqFt, floors, grossFloorAreaSqFt, units: plan.units, cost };
}

/** Building-type file for the City Planner (schema "urban-dev/building-type", see SCHEMA.md). */
export function buildingType(plan) {
  const b = buildingTotals(plan);
  const r = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
  return {
    schema: BUILDING_TYPE_SCHEMA,
    version: BUILDING_TYPE_VERSION,
    source: "home-design-planner",
    name: plan.buildingName || "My building",
    footprintSqFt: r(b.footprintSqFt),
    floors: b.floors,
    grossFloorAreaSqFt: r(b.grossFloorAreaSqFt),
    units: b.units,
    estimatedCost: Math.round(b.cost.total),
    costBasis: {
      note: "EXAMPLE assumptions, not market data",
      baseRatePerSqFt: plan.rate,
      finish: plan.finish,
      finishMultiplier: b.cost.multiplier,
      contingencyPercent: plan.contingency,
    },
  };
}

export const WALL_SCHEDULE_SCHEMA = "urban-dev/wall-schedule";
export const WALL_SCHEDULE_VERSION = 1;

/**
 * Side lengths of a rectangle (rotated rectangles included). Null for any other shape.
 * length is the longer side.
 */
export function rectangleSides(points) {
  if (!Array.isArray(points) || points.length !== 4) return null;
  const lens = [];
  for (let i = 0; i < 4; i += 1) lens.push(dist(points[i], points[(i + 1) % 4]));
  if (lens.some((l) => l < EPS)) return null;
  for (let i = 0; i < 4; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % 4];
    const c = points[(i + 2) % 4];
    const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
    if (Math.abs(dot) > 1e-4 * lens[i] * lens[(i + 1) % 4]) return null;
  }
  if (Math.abs(lens[0] - lens[2]) > 1e-3 || Math.abs(lens[1] - lens[3]) > 1e-3) return null;
  const length = Math.max(lens[0], lens[1]);
  const width = Math.min(lens[0], lens[1]);
  if (Math.abs(polygonArea(points) - length * width) > 1e-2) return null;
  return { length, width };
}

/**
 * A length and width the Drywall Estimator can multiply.
 * Rectangles pass through. Other shapes use the box with the same perimeter and the same area
 * when that box exists (2*(L+W) = perimeter and L*W = area). Very round outlines have no such box;
 * those split the perimeter into a square so the wall area still matches, and areaSqFt keeps the real ceiling.
 */
export function roomBox(points) {
  const perimeterFt = polygonPerimeter(points);
  const areaSqFt = polygonArea(points);
  const rect = rectangleSides(points);
  if (rect) return { ...rect, shape: "rectangle", perimeterFt, areaSqFt };
  const half = perimeterFt / 2;
  const disc = half * half - 4 * areaSqFt;
  if (disc >= -1e-6 && areaSqFt > EPS) {
    const d = Math.sqrt(Math.max(0, disc));
    return {
      length: (half + d) / 2,
      width: Math.max(0, (half - d) / 2),
      shape: "equivalent",
      perimeterFt,
      areaSqFt,
    };
  }
  const side = perimeterFt / 4;
  return { length: side, width: side, shape: "perimeter", perimeterFt, areaSqFt };
}

/**
 * Drywall quantities for one floor.
 * Exterior walls are finished on the room side only (1). Interior walls, including a wall two rooms share, are finished both sides (2).
 * An opening deducts drawn width × assumed height (7 ft door, 5 ft window), on each finished side, and never more than the wall height.
 */
export function drywallQuantities(plan) {
  const heightFt = wallHeightOf(plan);
  const pieces = wallPieces(plan);
  let exteriorLF = 0;
  let interiorLF = 0;
  let openingFaceSqFt = 0;
  let doors = 0;
  let windows = 0;
  for (const piece of pieces) {
    if (piece.kind === "interior") interiorLF += piece.lengthFt;
    else exteriorLF += piece.lengthFt;
    for (const opening of piece.openings) {
      const deductH = Math.min(opening.heightFt, heightFt);
      openingFaceSqFt += opening.widthFt * deductH * piece.sides;
      if (opening.type === "door") doors += 1;
      else windows += 1;
    }
  }
  const grossFaceSqFt = exteriorLF * heightFt + interiorLF * heightFt * 2;
  return {
    heightFt,
    exteriorLF,
    interiorLF,
    wallLF: exteriorLF + interiorLF,
    ceilingSqFt: planTotals(plan).totalSqFt,
    grossFaceSqFt,
    openingFaceSqFt,
    netFaceSqFt: Math.max(0, grossFaceSqFt - openingFaceSqFt),
    doors,
    windows,
    pieces,
  };
}

/** Wall schedule for the Drywall Estimator (schema "urban-dev/wall-schedule", see SCHEMA.md). */
export function wallSchedule(plan) {
  const q = drywallQuantities(plan);
  const floors = Math.max(1, Math.round(Number(plan.floors) || 1));
  const r2 = (n) => Math.round(n * 100) / 100;
  const openings = Array.isArray(plan.openings) ? plan.openings : [];
  const oneFloor = {
    exteriorLF: r2(q.exteriorLF),
    interiorLF: r2(q.interiorLF),
    wallLF: r2(q.wallLF),
    ceilingSqFt: r2(q.ceilingSqFt),
    grossFaceSqFt: r2(q.grossFaceSqFt),
    openingFaceSqFt: r2(q.openingFaceSqFt),
    netFaceSqFt: r2(q.netFaceSqFt),
    doors: q.doors,
    windows: q.windows,
  };
  const timesFloors = (n) => r2(n * floors);
  return {
    schema: WALL_SCHEDULE_SCHEMA,
    version: WALL_SCHEDULE_VERSION,
    source: "home-design-planner",
    name: plan.buildingName || "My building",
    floors,
    wallHeightFt: r2(q.heightFt),
    note: "One floor of unique walls. A shared wall is listed once. Interior walls are finished both sides (sides 2); exterior walls on the room side only (sides 1). EXAMPLE wall height. rooms[] uses the Drywall Estimator fields length, width, height, doors, and windows, and counts a shared wall in each room. walls[] does not. Multiply one-floor quantities by floors for the whole building.",
    openingAssumptions: {
      doorHeightFt: DOOR_OPENING_HEIGHT,
      windowHeightFt: WINDOW_OPENING_HEIGHT,
      estimatorDoorSqFt: 21,
      estimatorWindowSqFt: 15,
      note: "The Drywall Estimator quick calculator deducts 21 sq ft per door and 15 sq ft per window and ignores drawn width. openingFaceSqFt uses the drawn width times these heights, once per finished side.",
    },
    oneFloor,
    building: {
      floors,
      exteriorLF: timesFloors(q.exteriorLF),
      interiorLF: timesFloors(q.interiorLF),
      wallLF: timesFloors(q.wallLF),
      ceilingSqFt: timesFloors(q.ceilingSqFt),
      grossFaceSqFt: timesFloors(q.grossFaceSqFt),
      openingFaceSqFt: timesFloors(q.openingFaceSqFt),
      netFaceSqFt: timesFloors(q.netFaceSqFt),
      doors: q.doors * floors,
      windows: q.windows * floors,
    },
    walls: q.pieces.map((piece) => ({
      lengthFt: r2(piece.lengthFt),
      heightFt: r2(piece.heightFt),
      kind: piece.kind,
      sides: piece.sides,
      openings: piece.openings.map((o) => ({
        type: o.type,
        widthFt: r2(o.widthFt),
        heightFt: o.heightFt,
      })),
    })),
    rooms: plan.rooms.map((room) => {
      const box = roomBox(room.points);
      const mine = openings.filter((o) => o.roomId === room.id);
      return {
        name: room.name || "Room",
        length: r2(box.length),
        width: r2(box.width),
        height: r2(q.heightFt),
        doors: mine.filter((o) => o.type === "door").length,
        windows: mine.filter((o) => o.type === "window").length,
        shape: box.shape,
        perimeterFt: r2(box.perimeterFt),
        areaSqFt: r2(box.areaSqFt),
      };
    }),
  };
}

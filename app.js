import {
  DEFAULT_DOOR_WIDTH, DEFAULT_WINDOW_WIDTH, FINISH_LEVELS, SNAP_STEPS,
  addRoom, bounds, centroid, collinearOverlap, cleanPolygon, dist, edgeOf, emptyPlan, estimateCost, formatFeet,
  formatMoney, formatNumber, inwardNormal, makeOpening, newId, nearestWall, openingGeometry,
  parsePlan, planTotals, pointInPolygon, projectToSegment, rectPoints, removeRoom, roomStats,
  samplePlan, serializePlan, snap, translateRoom, isValidRoomShape, buildingTotals, buildingType,
  drywallQuantities, wallSchedule,
} from "./plan.js";

const STORAGE_KEY = "home-design-planner:v1";
const $ = (sel) => document.querySelector(sel);

const canvas = $("#plan");
const ctx = canvas.getContext("2d");
const wrap = $("#canvas-wrap");
const statusEl = $("#status");

let plan = loadSaved() || samplePlan();
let tool = "select";
let selected = null; // { kind: "room"|"opening"|"label", id }
let view = { scale: 18, ox: 40, oy: 40 };
let cssW = 600;
let cssH = 400;
let hover = null; // world point
let draft = null; // in-progress shape
let gesture = null; // active pointer gesture
const pointers = new Map();
let undoStack = [];
let redoStack = [];
let saveTimer = 0;
let autoFit = true; // refit on resize until the user pans or zooms

// ---------- storage ----------
function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? parsePlan(raw) : null;
  } catch {
    return null;
  }
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, serializePlan(plan));
    } catch {
      setStatus("Could not save in this browser. Use Export JSON to keep your plan.");
    }
  }, 150);
}

// ---------- history ----------
function snapshot() {
  return serializePlan(plan);
}
function pushUndo() {
  undoStack.push(snapshot());
  if (undoStack.length > 100) undoStack.shift();
  redoStack = [];
  updateUndoButtons();
}
function restore(json) {
  plan = parsePlan(json);
  if (selected && !findSelected()) selected = null;
  afterChange();
}
function undo() {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  restore(undoStack.pop());
}
function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  restore(redoStack.pop());
}
function updateUndoButtons() {
  $("#undo").disabled = !undoStack.length;
  $("#redo").disabled = !redoStack.length;
}

// ---------- helpers ----------
function setStatus(msg) {
  statusEl.textContent = msg;
}
const toWorld = (sx, sy) => ({ x: (sx - view.ox) / view.scale, y: (sy - view.oy) / view.scale });
const toScreen = (p) => ({ x: p.x * view.scale + view.ox, y: p.y * view.scale + view.oy });
function eventPoint(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
function snapPt(p) {
  return { x: snap(p.x, plan.snap), y: snap(p.y, plan.snap) };
}
function roomById(id) {
  return plan.rooms.find((r) => r.id === id);
}
function findSelected() {
  if (!selected) return null;
  if (selected.kind === "room") return roomById(selected.id) || null;
  if (selected.kind === "opening") return plan.openings.find((o) => o.id === selected.id) || null;
  return plan.labels.find((l) => l.id === selected.id) || null;
}

function afterChange() {
  save();
  renderSelection();
  renderTotals();
  updateUndoButtons();
  draw();
}

// ---------- view ----------
function resize() {
  const r = wrap.getBoundingClientRect();
  cssW = Math.max(200, Math.round(r.width));
  cssH = Math.max(200, Math.round(r.height));
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  if (autoFit) fitView();
  draw();
}
function allPoints() {
  const pts = [];
  for (const r of plan.rooms) pts.push(...r.points);
  for (const l of plan.labels) pts.push({ x: l.x, y: l.y });
  return pts;
}
function fitView(w = cssW, h = cssH, v = view, pad = 36) {
  const b = bounds(allPoints());
  if (!b) {
    v.scale = 18;
    v.ox = 40;
    v.oy = 40;
    return;
  }
  const bw = Math.max(b.width, 10);
  const bh = Math.max(b.height, 10);
  v.scale = Math.max(4, Math.min(60, Math.min((w - pad * 2) / bw, (h - pad * 2) / bh)));
  v.ox = (w - b.width * v.scale) / 2 - b.x0 * v.scale;
  v.oy = (h - b.height * v.scale) / 2 - b.y0 * v.scale;
}
function zoomAt(sx, sy, factor) {
  autoFit = false;
  const before = toWorld(sx, sy);
  view.scale = Math.max(4, Math.min(120, view.scale * factor));
  view.ox = sx - before.x * view.scale;
  view.oy = sy - before.y * view.scale;
  draw();
}

// ---------- drawing ----------
const COLORS = {
  grid: "#ece6d8",
  gridMajor: "#d9d1bf",
  room: "#f5ebe1",
  wall: "#1a1714",
  accent: "#8a3b1c",
  text: "#1a1714",
  faint: "#8a8378",
};

function draw() {
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  render(ctx, cssW, cssH, view, { interactive: true });
}

function render(c, w, h, v, { interactive }) {
  c.clearRect(0, 0, w, h);
  c.fillStyle = "#fffdf8";
  c.fillRect(0, 0, w, h);
  const sx = (p) => p.x * v.scale + v.ox;
  const sy = (p) => p.y * v.scale + v.oy;
  const showDims = $("#show-dims").checked;
  const wallW = Math.max(2.5, Math.min(9, 0.45 * v.scale));

  drawGrid(c, w, h, v);

  // room fills
  for (const room of plan.rooms) {
    c.beginPath();
    room.points.forEach((p, i) => (i ? c.lineTo(sx(p), sy(p)) : c.moveTo(sx(p), sy(p))));
    c.closePath();
    c.fillStyle = COLORS.room;
    c.fill();
  }
  // walls
  c.lineJoin = "miter";
  c.lineCap = "square";
  for (const room of plan.rooms) {
    c.beginPath();
    room.points.forEach((p, i) => (i ? c.lineTo(sx(p), sy(p)) : c.moveTo(sx(p), sy(p))));
    c.closePath();
    c.strokeStyle = COLORS.wall;
    c.lineWidth = wallW;
    c.stroke();
  }
  // openings
  for (const o of plan.openings) {
    const room = roomById(o.roomId);
    if (room) drawOpening(c, room, o, v, wallW);
  }
  // text
  const labelPx = Math.max(10, Math.min(15, v.scale * 0.8));
  for (const room of plan.rooms) {
    const ctr = centroid(room.points);
    const st = roomStats(room);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = COLORS.text;
    c.font = `600 ${labelPx + 1}px "Source Serif 4", Georgia, serif`;
    c.fillText(room.name, sx(ctr), sy(ctr) - labelPx * 0.55);
    c.fillStyle = COLORS.faint;
    c.font = `500 ${labelPx - 1}px "Source Sans 3", system-ui, sans-serif`;
    c.fillText(`${formatNumber(st.areaSqFt, st.areaSqFt % 1 ? 1 : 0)} SF`, sx(ctr), sy(ctr) + labelPx * 0.7);
  }
  if (showDims) {
    c.font = `500 ${Math.max(9, Math.min(12, v.scale * 0.6))}px "Source Sans 3", system-ui, sans-serif`;
    plan.rooms.forEach((room, ri) => {
      for (let e = 0; e < room.points.length; e += 1) {
        const { a, b } = edgeOf(room, e);
        const len = dist(a, b);
        if (len * v.scale < 46) continue;
        if (sharedWithEarlier(ri, a, b, len)) continue;
        const n = inwardNormal(room, e);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        c.fillStyle = "#6b645a";
        c.textAlign = "center";
        c.textBaseline = "middle";
        const off = (wallW / 2 + 9) / v.scale;
        c.fillText(formatFeet(len), (mx + n.x * off) * v.scale + v.ox, (my + n.y * off) * v.scale + v.oy);
      }
    });
  }
  for (const l of plan.labels) {
    c.fillStyle = COLORS.accent;
    c.font = `600 ${labelPx + 1}px "Source Sans 3", system-ui, sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(l.text || "(empty)", sx(l), sy(l));
  }

  if (interactive) {
    drawSelection(c, v, wallW);
    drawDraft(c, v);
  }
  drawScaleBar(c, w, h, v);
}

// A wall drawn by two rooms only gets one dimension label.
function sharedWithEarlier(roomIndex, a, b, len) {
  for (let i = 0; i < roomIndex; i += 1) {
    const other = plan.rooms[i];
    for (let e = 0; e < other.points.length; e += 1) {
      const s = edgeOf(other, e);
      if (collinearOverlap(a, b, s.a, s.b) >= len * 0.9) return true;
    }
  }
  return false;
}

function drawGrid(c, w, h, v) {
  const step = plan.snap;
  const minor = step * v.scale;
  const x0 = -v.ox / v.scale;
  const y0 = -v.oy / v.scale;
  const x1 = (w - v.ox) / v.scale;
  const y1 = (h - v.oy) / v.scale;
  const major = 5;
  c.lineWidth = 1;
  if (minor >= 7) {
    c.strokeStyle = COLORS.grid;
    c.beginPath();
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
      const px = Math.round(x * v.scale + v.ox) + 0.5;
      c.moveTo(px, 0);
      c.lineTo(px, h);
    }
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) {
      const py = Math.round(y * v.scale + v.oy) + 0.5;
      c.moveTo(0, py);
      c.lineTo(w, py);
    }
    c.stroke();
  }
  const mStep = v.scale * major >= 24 ? major : major * 2;
  c.strokeStyle = COLORS.gridMajor;
  c.beginPath();
  for (let x = Math.floor(x0 / mStep) * mStep; x <= x1; x += mStep) {
    const px = Math.round(x * v.scale + v.ox) + 0.5;
    c.moveTo(px, 0);
    c.lineTo(px, h);
  }
  for (let y = Math.floor(y0 / mStep) * mStep; y <= y1; y += mStep) {
    const py = Math.round(y * v.scale + v.oy) + 0.5;
    c.moveTo(0, py);
    c.lineTo(w, py);
  }
  c.stroke();
}

function drawOpening(c, room, o, v, wallW) {
  const g = openingGeometry(room, o);
  if (!g) return;
  const A = { x: g.start.x * v.scale + v.ox, y: g.start.y * v.scale + v.oy };
  const B = { x: g.end.x * v.scale + v.ox, y: g.end.y * v.scale + v.oy };
  const isSel = selected && selected.kind === "opening" && selected.id === o.id;
  // cut the wall open
  c.lineCap = "butt";
  c.strokeStyle = COLORS.room;
  c.lineWidth = wallW + 3;
  c.beginPath();
  c.moveTo(A.x, A.y);
  c.lineTo(B.x, B.y);
  c.stroke();
  const color = isSel ? COLORS.accent : COLORS.wall;
  c.strokeStyle = color;
  if (o.type === "window") {
    c.lineWidth = 1.5;
    const nx = -g.dir.y;
    const ny = g.dir.x;
    for (const k of [-0.3, 0, 0.3]) {
      const d = k * wallW;
      c.beginPath();
      c.moveTo(A.x + nx * d, A.y + ny * d);
      c.lineTo(B.x + nx * d, B.y + ny * d);
      c.stroke();
    }
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(A.x - nx * wallW * 0.5, A.y - ny * wallW * 0.5);
    c.lineTo(A.x + nx * wallW * 0.5, A.y + ny * wallW * 0.5);
    c.moveTo(B.x - nx * wallW * 0.5, B.y - ny * wallW * 0.5);
    c.lineTo(B.x + nx * wallW * 0.5, B.y + ny * wallW * 0.5);
    c.stroke();
  } else {
    const n = inwardNormal(room, o.edge);
    const r = g.width * v.scale;
    // hinge at A, leaf swings into the room
    const leafEnd = { x: A.x + n.x * r, y: A.y + n.y * r };
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(A.x, A.y);
    c.lineTo(leafEnd.x, leafEnd.y);
    c.stroke();
    const a0 = Math.atan2(leafEnd.y - A.y, leafEnd.x - A.x);
    const a1 = Math.atan2(B.y - A.y, B.x - A.x);
    let diff = a1 - a0;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    c.lineWidth = 1;
    c.setLineDash([3, 3]);
    c.beginPath();
    c.arc(A.x, A.y, r, a0, a0 + diff, diff < 0);
    c.stroke();
    c.setLineDash([]);
  }
}

function drawSelection(c, v, wallW) {
  if (!selected) return;
  const item = findSelected();
  if (!item) return;
  c.lineCap = "butt";
  if (selected.kind === "room") {
    c.beginPath();
    item.points.forEach((p, i) => {
      const x = p.x * v.scale + v.ox;
      const y = p.y * v.scale + v.oy;
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    });
    c.closePath();
    c.strokeStyle = COLORS.accent;
    c.lineWidth = wallW + 3;
    c.globalAlpha = 0.35;
    c.stroke();
    c.globalAlpha = 1;
    for (const p of item.points) {
      const x = p.x * v.scale + v.ox;
      const y = p.y * v.scale + v.oy;
      c.beginPath();
      c.arc(x, y, 6, 0, Math.PI * 2);
      c.fillStyle = "#fff";
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = COLORS.accent;
      c.stroke();
    }
  } else if (selected.kind === "label") {
    const x = item.x * v.scale + v.ox;
    const y = item.y * v.scale + v.oy;
    c.strokeStyle = COLORS.accent;
    c.lineWidth = 1.5;
    c.setLineDash([4, 3]);
    c.strokeRect(x - 40, y - 12, 80, 24);
    c.setLineDash([]);
  }
}

function drawDraft(c, v) {
  if (!draft) return;
  const S = (p) => ({ x: p.x * v.scale + v.ox, y: p.y * v.scale + v.oy });
  c.lineCap = "round";
  c.lineJoin = "round";
  c.strokeStyle = COLORS.accent;
  c.fillStyle = "rgba(138, 59, 28, 0.12)";
  c.lineWidth = 2.5;
  if (draft.kind === "rect") {
    const pts = rectPoints(draft.a, draft.b).map(S);
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    c.closePath();
    c.fill();
    c.stroke();
    const w = Math.abs(draft.b.x - draft.a.x);
    const h = Math.abs(draft.b.y - draft.a.y);
    badge(c, S(draft.b), `${formatFeet(w)} × ${formatFeet(h)} · ${formatNumber(w * h, 0)} SF`);
  } else if (draft.kind === "poly") {
    const pts = draft.points.map(S);
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    if (hover) {
      const h = S(snapPt(hover));
      c.lineTo(h.x, h.y);
    }
    c.stroke();
    pts.forEach((p, i) => {
      c.beginPath();
      c.arc(p.x, p.y, i === 0 ? 7 : 4, 0, Math.PI * 2);
      c.fillStyle = i === 0 ? COLORS.accent : "#fff";
      c.fill();
      c.lineWidth = 2;
      c.stroke();
    });
    if (hover && draft.points.length) {
      const last = draft.points[draft.points.length - 1];
      const h = snapPt(hover);
      badge(c, S(h), formatFeet(dist(last, h)));
    }
  }
}

function badge(c, p, text) {
  c.font = '600 12px "Source Sans 3", system-ui, sans-serif';
  const w = c.measureText(text).width + 14;
  const x = Math.min(Math.max(p.x + 10, 4), cssW - w - 4);
  const y = Math.min(Math.max(p.y - 30, 4), cssH - 26);
  c.fillStyle = "#1a1714";
  c.beginPath();
  c.roundRect(x, y, w, 22, 8);
  c.fill();
  c.fillStyle = "#f6f1e8";
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.fillText(text, x + 7, y + 11);
}

function drawScaleBar(c, w, h, v) {
  const options = [1, 2, 5, 10, 20, 50, 100];
  const ft = options.find((o) => o * v.scale >= 60) || 100;
  const px = ft * v.scale;
  const x = 14;
  const y = h - 16;
  c.strokeStyle = "#5a544b";
  c.lineWidth = 2;
  c.lineCap = "butt";
  c.beginPath();
  c.moveTo(x, y - 5);
  c.lineTo(x, y);
  c.lineTo(x + px, y);
  c.lineTo(x + px, y - 5);
  c.stroke();
  c.fillStyle = "#5a544b";
  c.font = '600 11px "Source Sans 3", system-ui, sans-serif';
  c.textAlign = "left";
  c.textBaseline = "bottom";
  c.fillText(`${ft} ft`, x + 2, y - 5);
}

// ---------- hit testing ----------
function hitTest(sp) {
  const w = toWorld(sp.x, sp.y);
  const tol = 12 / view.scale;
  if (selected && selected.kind === "room") {
    const room = roomById(selected.id);
    if (room) {
      for (let i = 0; i < room.points.length; i += 1) {
        if (dist(room.points[i], w) <= 12 / view.scale) return { kind: "vertex", id: room.id, index: i };
      }
    }
  }
  for (const o of [...plan.openings].reverse()) {
    const room = roomById(o.roomId);
    const g = room && openingGeometry(room, o);
    if (g && projectToSegment(w, g.start, g.end).distance <= tol) return { kind: "opening", id: o.id };
  }
  for (const l of [...plan.labels].reverse()) {
    if (Math.abs(l.x * view.scale + view.ox - sp.x) < 44 && Math.abs(l.y * view.scale + view.oy - sp.y) < 14) {
      return { kind: "label", id: l.id };
    }
  }
  for (const room of [...plan.rooms].reverse()) {
    if (pointInPolygon(w, room.points)) return { kind: "room", id: room.id };
  }
  return null;
}

// ---------- pointer input ----------
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  canvas.focus({ preventScroll: true });
  pointers.set(e.pointerId, eventPoint(e));
  if (pointers.size === 2) {
    gesture = startPinch();
    draft = draft && draft.kind === "poly" ? draft : null;
    draw();
    return;
  }
  if (pointers.size > 2) return;
  const sp = eventPoint(e);
  const world = toWorld(sp.x, sp.y);
  gesture = { type: "tap-candidate", start: sp, moved: false, world };

  if (tool === "select") {
    const hit = hitTest(sp);
    if (hit && hit.kind === "vertex") {
      gesture = { type: "vertex", roomId: hit.id, index: hit.index, start: sp, before: snapshot(), moved: false };
    } else if (hit && hit.kind === "room") {
      selected = { kind: "room", id: hit.id };
      gesture = { type: "move-room", roomId: hit.id, last: snapPt(world), start: sp, before: snapshot(), moved: false };
      renderSelection();
    } else if (hit && hit.kind === "label") {
      selected = { kind: "label", id: hit.id };
      gesture = { type: "move-label", id: hit.id, off: { x: world.x - plan.labels.find((l) => l.id === hit.id).x, y: world.y - plan.labels.find((l) => l.id === hit.id).y }, start: sp, before: snapshot(), moved: false };
      renderSelection();
    } else if (hit && hit.kind === "opening") {
      selected = { kind: "opening", id: hit.id };
      gesture = { type: "move-opening", id: hit.id, start: sp, before: snapshot(), moved: false };
      renderSelection();
    } else {
      selected = null;
      gesture = { type: "pan", start: sp, ox: view.ox, oy: view.oy, moved: false };
      renderSelection();
    }
  } else if (tool === "rect") {
    const a = snapPt(world);
    draft = { kind: "rect", a, b: a };
    gesture = { type: "rect", start: sp, moved: false };
  }
  draw();
});

canvas.addEventListener("pointermove", (e) => {
  const sp = eventPoint(e);
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, sp);
  hover = toWorld(sp.x, sp.y);
  const snapped = snapPt(hover);
  $("#cursor-readout").textContent = `${formatFeet(snapped.x)}, ${formatFeet(snapped.y)}`;
  if (!gesture) {
    if (draft && draft.kind === "poly") draw();
    return;
  }
  if (gesture.type === "pinch") {
    updatePinch();
    return;
  }
  const dx = sp.x - gesture.start.x;
  const dy = sp.y - gesture.start.y;
  if (Math.hypot(dx, dy) > 5) gesture.moved = true;
  const world = toWorld(sp.x, sp.y);
  switch (gesture.type) {
    case "pan":
      autoFit = false;
      view.ox = gesture.ox + dx;
      view.oy = gesture.oy + dy;
      break;
    case "rect":
      draft.b = snapPt(world);
      break;
    case "move-room": {
      if (!gesture.moved) break;
      const room = roomById(gesture.roomId);
      const p = snapPt(world);
      const ddx = p.x - gesture.last.x;
      const ddy = p.y - gesture.last.y;
      if (room && (ddx || ddy)) {
        translateRoom(room, ddx, ddy);
        gesture.last = p;
        gesture.dirty = true;
      }
      break;
    }
    case "vertex": {
      if (!gesture.moved) break;
      const room = roomById(gesture.roomId);
      const p = snapPt(world);
      if (room) {
        const old = room.points[gesture.index];
        if (old.x !== p.x || old.y !== p.y) {
          const trial = room.points.map((q, i) => (i === gesture.index ? p : q));
          if (isValidRoomShape(trial)) {
            room.points[gesture.index] = p;
            gesture.dirty = true;
          }
        }
      }
      break;
    }
    case "move-label": {
      if (!gesture.moved) break;
      const l = plan.labels.find((q) => q.id === gesture.id);
      if (l) {
        const p = snapPt({ x: world.x - gesture.off.x, y: world.y - gesture.off.y });
        l.x = p.x;
        l.y = p.y;
        gesture.dirty = true;
      }
      break;
    }
    case "move-opening": {
      if (!gesture.moved) break;
      const o = plan.openings.find((q) => q.id === gesture.id);
      const room = o && roomById(o.roomId);
      if (room) {
        const { a, b } = edgeOf(room, o.edge);
        const hit = projectToSegment(world, a, b);
        const len = dist(a, b);
        const moved = makeOpening(room, o.edge, hit.t * len, o.type, o.width);
        if (moved) {
          o.t = moved.t;
          gesture.dirty = true;
        }
      }
      break;
    }
    default:
      break;
  }
  draw();
});

function endPointer(e, cancelled) {
  pointers.delete(e.pointerId);
  if (!gesture) return;
  if (gesture.type === "pinch") {
    if (pointers.size < 2) gesture = null;
    return;
  }
  const g = gesture;
  gesture = null;
  const sp = eventPoint(e);
  const world = toWorld(sp.x, sp.y);
  if (cancelled) {
    draft = draft && draft.kind === "poly" ? draft : null;
    draw();
    return;
  }
  const commitIfDirty = () => {
    if (g.dirty) {
      undoStack.push(g.before);
      if (undoStack.length > 100) undoStack.shift();
      redoStack = [];
      afterChange();
    } else {
      draw();
    }
  };
  switch (g.type) {
    case "move-room":
    case "vertex":
    case "move-label":
    case "move-opening":
      commitIfDirty();
      break;
    case "rect": {
      const pts = rectPoints(draft.a, draft.b);
      draft = null;
      if (pts[2].x - pts[0].x >= plan.snap && pts[2].y - pts[0].y >= plan.snap) {
        pushUndo();
        const room = addRoom(plan, `Room ${plan.rooms.length + 1}`, pts);
        selected = { kind: "room", id: room.id };
        setStatus("Room added. Rename it below, or drag it into place.");
        afterChange();
      } else {
        setStatus("Drag to size the room.");
        draw();
      }
      break;
    }
    case "tap-candidate":
      if (!g.moved) handleTap(sp, world);
      else draw();
      break;
    default:
      draw();
  }
}
canvas.addEventListener("pointerup", (e) => endPointer(e, false));
canvas.addEventListener("pointercancel", (e) => endPointer(e, true));
canvas.addEventListener("pointerleave", () => {
  hover = null;
  $("#cursor-readout").textContent = "";
  if (draft && draft.kind === "poly") draw();
});

canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const sp = eventPoint(e);
    zoomAt(sp.x, sp.y, Math.exp(-e.deltaY * 0.0015));
  },
  { passive: false },
);

function startPinch() {
  const [a, b] = [...pointers.values()];
  return {
    type: "pinch",
    d0: Math.hypot(a.x - b.x, a.y - b.y) || 1,
    scale0: view.scale,
    mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    world0: toWorld((a.x + b.x) / 2, (a.y + b.y) / 2),
  };
}
function updatePinch() {
  if (pointers.size < 2) return;
  autoFit = false;
  const [a, b] = [...pointers.values()];
  const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  view.scale = Math.max(4, Math.min(120, gesture.scale0 * (d / gesture.d0)));
  view.ox = mid.x - gesture.world0.x * view.scale;
  view.oy = mid.y - gesture.world0.y * view.scale;
  draw();
}

function handleTap(sp, world) {
  if (tool === "poly") {
    const p = snapPt(world);
    if (!draft || draft.kind !== "poly") draft = { kind: "poly", points: [] };
    const first = draft.points[0];
    if (first && draft.points.length >= 3 && dist(toScreen(first), sp) <= 14) {
      finishPoly();
      return;
    }
    const last = draft.points[draft.points.length - 1];
    if (!last || dist(last, p) > 1e-6) draft.points.push(p);
    updatePolyBar();
    draw();
  } else if (tool === "door" || tool === "window") {
    const hit = nearestWall(plan, world, 16 / view.scale);
    if (!hit) {
      setStatus(`Tap on a wall to add a ${tool}.`);
      return;
    }
    const room = roomById(hit.roomId);
    const { a, b } = edgeOf(room, hit.edge);
    const width = tool === "door" ? DEFAULT_DOOR_WIDTH : DEFAULT_WINDOW_WIDTH;
    const o = makeOpening(room, hit.edge, hit.t * dist(a, b), tool, width, 0.5);
    if (!o) {
      setStatus("That wall is too short for the opening.");
      return;
    }
    pushUndo();
    plan.openings.push(o);
    selected = { kind: "opening", id: o.id };
    setStatus(`${tool === "door" ? "Door" : "Window"} added. Change its width below or drag it along the wall in Select mode.`);
    afterChange();
  } else if (tool === "label") {
    const p = snapPt(world);
    pushUndo();
    const l = { id: newId("label"), text: "Label", x: p.x, y: p.y };
    plan.labels.push(l);
    selected = { kind: "label", id: l.id };
    afterChange();
    const input = $("#sel-text");
    if (input) {
      input.focus();
      input.select();
    }
  } else if (tool === "select") {
    draw();
  }
}

function finishPoly() {
  if (!draft || draft.kind !== "poly") return;
  const pts = cleanPolygon(draft.points);
  if (!isValidRoomShape(pts)) {
    setStatus("Need at least three corners that enclose some area, with no edges crossing.");
    return;
  }
  pushUndo();
  const room = addRoom(plan, `Room ${plan.rooms.length + 1}`, pts);
  draft = null;
  selected = { kind: "room", id: room.id };
  updatePolyBar();
  setStatus("Room added.");
  afterChange();
}
function cancelPoly() {
  draft = null;
  updatePolyBar();
  draw();
}
function updatePolyBar() {
  const bar = $("#poly-bar");
  const on = tool === "poly" && draft && draft.kind === "poly" && draft.points.length > 0;
  bar.hidden = !on;
  if (on) {
    $("#poly-msg").textContent = `${draft.points.length} corner${draft.points.length === 1 ? "" : "s"}. Tap the first corner to close.`;
    $("#poly-finish").disabled = draft.points.length < 3;
  }
}
$("#poly-finish").addEventListener("click", finishPoly);
$("#poly-cancel").addEventListener("click", cancelPoly);

// ---------- tools ----------
function setTool(next) {
  tool = next;
  draft = null;
  for (const b of document.querySelectorAll("#tools .tool")) {
    b.setAttribute("aria-pressed", String(b.dataset.tool === next));
  }
  canvas.className = `tool-${next}`;
  updatePolyBar();
  const hints = {
    select: "Tap a room to select it. Drag to move it. Drag a corner dot to reshape. Drag empty space to pan.",
    rect: "Drag on the grid to draw a rectangular room.",
    poly: "Tap each corner of the room. Tap the first corner (or press Finish room) to close it.",
    door: "Tap a wall to place a door.",
    window: "Tap a wall to place a window.",
    label: "Tap the plan to drop a text label.",
  };
  setStatus(hints[next]);
  draw();
}
$("#tools").addEventListener("click", (e) => {
  const b = e.target.closest(".tool");
  if (b) setTool(b.dataset.tool);
});

window.addEventListener("keydown", (e) => {
  const tag = (e.target.tagName || "").toLowerCase();
  const typing = tag === "input" || tag === "textarea" || tag === "select";
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    if (typing && tag !== "select") return;
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (typing) return;
  if (e.key === "Escape") {
    if (draft) cancelPoly();
    else {
      selected = null;
      renderSelection();
      draw();
    }
  } else if (e.key === "Enter" && draft && draft.kind === "poly") {
    finishPoly();
  } else if ((e.key === "Delete" || e.key === "Backspace") && selected) {
    e.preventDefault();
    deleteSelected();
  } else {
    const map = { v: "select", r: "rect", p: "poly", d: "door", w: "window", t: "label" };
    if (map[e.key.toLowerCase()] && !e.ctrlKey && !e.metaKey && !e.altKey) setTool(map[e.key.toLowerCase()]);
  }
});

// ---------- selection panel ----------
function numberField(id, label, value, suffix, attrs = "") {
  return `<div class="field"><label for="${id}">${label}</label><div class="field-control"><input id="${id}" type="number" inputmode="decimal" step="0.5" min="0.5" value="${value}" ${attrs}><span class="suffix">${suffix}</span></div></div>`;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function renderSelection() {
  const el = $("#selection");
  const item = findSelected();
  if (!item) {
    el.innerHTML = '<p class="hint" style="margin:0">Nothing selected. Tap a room, door, window or label.</p>';
    return;
  }
  const keepFocus = document.activeElement && el.contains(document.activeElement) ? document.activeElement.id : null;
  if (selected.kind === "room") {
    const st = roomStats(item);
    const bb = bounds(item.points);
    el.innerHTML = `
      <div class="sel-grid">
        <div class="field"><label for="sel-name">Room name</label><input id="sel-name" type="text" maxlength="60" value="${esc(item.name)}"></div>
      </div>
      <p class="sel-stats">${formatNumber(st.areaSqFt, 1)} SF · ${formatNumber(st.perimeterLF, 1)} LF perimeter · ${formatFeet(bb.width)} × ${formatFeet(bb.height)} bounding box · ${item.points.length} corners</p>
      <div class="sel-actions">
        <button type="button" class="btn-ghost" id="sel-dup">Duplicate</button>
        <button type="button" class="btn-ghost btn-danger" id="sel-del">Delete room</button>
      </div>`;
    $("#sel-name").addEventListener("change", (e) => {
      pushUndo();
      item.name = e.target.value.trim().slice(0, 60) || "Room";
      afterChange();
    });
    $("#sel-dup").addEventListener("click", () => {
      pushUndo();
      // place the copy right next to the original (sharing a wall) so it does not overlap it
      const bb = bounds(item.points);
      const copy = addRoom(plan, `${item.name} copy`, item.points.map((p) => ({ x: p.x + bb.width, y: p.y })));
      selected = { kind: "room", id: copy.id };
      afterChange();
    });
  } else if (selected.kind === "opening") {
    const room = roomById(item.roomId);
    el.innerHTML = `
      <div class="sel-grid">
        ${numberField("sel-width", `${item.type === "door" ? "Door" : "Window"} width`, item.width, "ft")}
      </div>
      <p class="sel-stats">${item.type === "door" ? "Door" : "Window"} on ${esc(room ? room.name : "a room")}. Drag it along the wall in Select mode.</p>
      <div class="sel-actions"><button type="button" class="btn-ghost btn-danger" id="sel-del">Delete ${item.type}</button></div>`;
    $("#sel-width").addEventListener("change", (e) => {
      const w = Number(e.target.value);
      const r = roomById(item.roomId);
      const { a, b } = edgeOf(r, item.edge);
      const len = dist(a, b);
      if (!(w > 0) || w > len) {
        e.target.classList.add("invalid");
        setStatus(`Width must be between 0.5 and ${formatFeet(len)} for this wall.`);
        return;
      }
      pushUndo();
      item.width = w;
      const fixed = makeOpening(r, item.edge, item.t * len, item.type, w, 0.5);
      if (fixed) item.t = fixed.t;
      afterChange();
    });
  } else {
    el.innerHTML = `
      <div class="sel-grid"><div class="field"><label for="sel-text">Label text</label><input id="sel-text" type="text" maxlength="80" value="${esc(item.text)}"></div></div>
      <div class="sel-actions"><button type="button" class="btn-ghost btn-danger" id="sel-del">Delete label</button></div>`;
    $("#sel-text").addEventListener("change", (e) => {
      pushUndo();
      item.text = e.target.value.slice(0, 80);
      afterChange();
    });
    $("#sel-text").addEventListener("input", (e) => {
      item.text = e.target.value.slice(0, 80);
      draw();
    });
  }
  $("#sel-del").addEventListener("click", deleteSelected);
  if (keepFocus && document.getElementById(keepFocus)) document.getElementById(keepFocus).focus();
}

function deleteSelected() {
  if (!selected) return;
  pushUndo();
  if (selected.kind === "room") removeRoom(plan, selected.id);
  else if (selected.kind === "opening") plan.openings = plan.openings.filter((o) => o.id !== selected.id);
  else plan.labels = plan.labels.filter((l) => l.id !== selected.id);
  selected = null;
  afterChange();
}

// ---------- totals + cost ----------
function renderTotals() {
  const t = planTotals(plan);
  const drywall = drywallQuantities(plan);
  const heightLabel = Number.isInteger(drywall.heightFt)
    ? formatNumber(drywall.heightFt, 0)
    : String(Math.round(drywall.heightFt * 100) / 100);
  $("#hero-sf").textContent = formatNumber(t.totalSqFt, 0);
  $("#hero-rooms").textContent = `${t.rooms} room${t.rooms === 1 ? "" : "s"}`;
  $("#overlap-warn").hidden = !(t.overlapSqFt > 0.05);
  $("#stats").innerHTML = [
    ["Wall length (unique)", `${formatNumber(t.wallLF, 0)} LF`],
    ["Exterior walls", `${formatNumber(t.exteriorLF, 0)} LF`],
    ["Interior walls", `${formatNumber(t.interiorLF, 0)} LF`],
    ["Doors / windows", `${t.doors} / ${t.windows}`],
    ["Drywall face, net", `${formatNumber(drywall.netFaceSqFt, 0)} SF at ${heightLabel} ft`],
    ...(t.overlapSqFt > 0.05 ? [["Overlapping rooms", `${formatNumber(t.overlapSqFt, 1)} SF counted once`]] : []),
  ]
    .map(([k, v]) => `<li><span class="k">${k}</span><span class="v">${v}</span></li>`)
    .join("");
  const b = buildingTotals(plan);
  const cost = b.cost;
  $("#gfa").textContent = `${formatNumber(b.grossFloorAreaSqFt, 0)} SF`;
  $("#eff-rate").textContent = `$${formatNumber(cost.effectiveRate, 2)}/SF`;
  $("#cost-total").textContent = formatMoney(cost.total);
  const perUnit = b.units > 0 ? ` · ${formatMoney(cost.total / b.units)} per unit` : "";
  $("#cost-detail").textContent = `${formatNumber(b.grossFloorAreaSqFt, 0)} SF of floor (${formatNumber(b.footprintSqFt, 0)} SF × ${b.floors} floor${b.floors === 1 ? "" : "s"}). Base ${formatMoney(cost.base)} + contingency ${formatMoney(cost.contingency)}${perUnit}. Example assumptions only, not a bid.`;
}

function bindInputs() {
  const finish = $("#finish");
  finish.innerHTML = Object.values(FINISH_LEVELS)
    .map((l) => `<option value="${l.id}">${l.label} (×${l.multiplier})</option>`)
    .join("");
  const sync = () => {
    $("#rate").value = plan.rate;
    finish.value = plan.finish;
    $("#contingency").value = plan.contingency;
    $("#snap").value = String(plan.snap);
    $("#bname").value = plan.buildingName;
    $("#floors").value = plan.floors;
    $("#units").value = plan.units;
    $("#wall-height").value = plan.wallHeight;
  };
  sync();
  bindInputs.sync = sync;
  // numeric inputs: ignore blank or out-of-range values (Number("") is 0) and flag them
  const bindNum = (sel, lo, hi, apply) =>
    $(sel).addEventListener("input", (e) => {
      const n = Number(e.target.value);
      const ok = e.target.value !== "" && Number.isFinite(n) && n >= lo && n <= hi;
      e.target.classList.toggle("invalid", !ok);
      if (!ok) return;
      apply(n);
      renderTotals();
      save();
    });
  bindNum("#rate", 0, 100000, (n) => (plan.rate = n));
  bindNum("#contingency", 0, 100, (n) => (plan.contingency = n));
  bindNum("#floors", 1, 200, (n) => (plan.floors = Math.round(n)));
  bindNum("#units", 0, 5000, (n) => (plan.units = Math.round(n)));
  bindNum("#wall-height", 6, 30, (n) => (plan.wallHeight = n));
  $("#bname").addEventListener("input", (e) => {
    plan.buildingName = e.target.value.trim().slice(0, 60) || "My building";
    save();
  });
  finish.addEventListener("change", () => {
    plan.finish = finish.value;
    renderTotals();
    save();
  });
  $("#snap").addEventListener("change", (e) => {
    const n = Number(e.target.value);
    plan.snap = SNAP_STEPS.includes(n) ? n : 1;
    save();
    draw();
  });
  $("#show-dims").addEventListener("change", draw);
}

// ---------- buttons ----------
$("#undo").addEventListener("click", undo);
$("#redo").addEventListener("click", redo);
$("#zoom-in").addEventListener("click", () => zoomAt(cssW / 2, cssH / 2, 1.25));
$("#zoom-out").addEventListener("click", () => zoomAt(cssW / 2, cssH / 2, 0.8));
$("#fit").addEventListener("click", () => {
  autoFit = true;
  fitView();
  draw();
});

function loadPlan(next, message) {
  pushUndo();
  plan = next;
  selected = null;
  draft = null;
  bindInputs.sync();
  fitView();
  setStatus(message);
  afterChange();
}
$("#sample").addEventListener("click", () => loadPlan(samplePlan(), "Sample house loaded. Undo brings your last plan back."));
$("#new-plan").addEventListener("click", () => {
  if (plan.rooms.length && !confirm("Start a blank plan? You can Undo this.")) return;
  const fresh = emptyPlan();
  fresh.rate = plan.rate;
  fresh.finish = plan.finish;
  fresh.contingency = plan.contingency;
  fresh.wallHeight = plan.wallHeight;
  loadPlan(fresh, "Blank plan. Pick Rectangle or Polyline to draw the first room.");
});
$("#clear-saved").addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  clearTimeout(saveTimer);
  setStatus("Removed the saved copy from this browser. Your current plan stays on screen until you close the page.");
});

function download(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("#export-json").addEventListener("click", () => {
  download("floor-plan.json", new Blob([serializePlan(plan)], { type: "application/json" }));
  setStatus("Exported floor-plan.json.");
});
$("#import-json").addEventListener("click", () => $("#import-file").click());
$("#import-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    if (file.size > 5_000_000) throw new Error("That file is too large to be a plan.");
    loadPlan(parsePlan(await file.text()), `Imported ${file.name}.`);
  } catch (err) {
    setStatus(`Could not import: ${err.message}`);
  }
});

function exportPng() {
  const b = bounds(allPoints());
  if (!b) {
    setStatus("Draw something first, then export.");
    return;
  }
  const scale = 2;
  const w = 1200;
  const footer = 56;
  const ratio = Math.max(b.height, 1) / Math.max(b.width, 1);
  const h = Math.round(Math.min(1600, Math.max(500, w * ratio + 80))) + footer;
  const off = document.createElement("canvas");
  off.width = w * scale;
  off.height = h * scale;
  const c = off.getContext("2d");
  c.scale(scale, scale);
  const v = { scale: 1, ox: 0, oy: 0 };
  fitView(w, h - footer, v, 60);
  const savedSel = selected;
  selected = null;
  render(c, w, h - footer, v, { interactive: false });
  selected = savedSel;
  const t = planTotals(plan);
  const cost = buildingTotals(plan).cost;
  c.fillStyle = "#1c1916";
  c.fillRect(0, h - footer, w, footer);
  c.fillStyle = "#f6f1e8";
  c.textBaseline = "middle";
  c.textAlign = "left";
  c.font = '600 18px "Source Serif 4", Georgia, serif';
  c.fillText(`${formatNumber(t.totalSqFt)} SF · ${formatNumber(t.wallLF)} LF walls · ${t.doors} doors · ${t.windows} windows`, 20, h - footer / 2 - 8);
  c.fillStyle = "#c2b8a8";
  c.font = '500 13px "Source Sans 3", system-ui, sans-serif';
  c.fillText(`Rough cost ${formatMoney(cost.total)} using EXAMPLE rates ($${formatNumber(plan.rate)}/SF × ${cost.multiplier}). Sketch only, not a bid.`, 20, h - footer / 2 + 14);
  off.toBlob((blob) => {
    if (blob) {
      download("floor-plan.png", blob);
      setStatus("Exported floor-plan.png.");
    }
  }, "image/png");
  draw();
}
$("#export-png").addEventListener("click", exportPng);
const BUILDING_LIBRARY_KEY = "thaeta.urban-dev.building-types";
function sendToCity() {
  if (!plan.rooms.length) {
    setStatus("Draw the building first, then send it to the City Planner.");
    return;
  }
  const bt = buildingType(plan);
  let list = [];
  try {
    list = JSON.parse(localStorage.getItem(BUILDING_LIBRARY_KEY) || "[]");
  } catch {
    list = [];
  }
  if (!Array.isArray(list)) list = [];
  const i = list.findIndex((x) => x && x.name === bt.name);
  if (i >= 0) list[i] = bt;
  else {
    if (list.length >= 20) list.shift();
    list.push(bt);
  }
  try {
    localStorage.setItem(BUILDING_LIBRARY_KEY, JSON.stringify(list));
  } catch {
    setStatus("Could not save this design in the browser. Use Export for City Planner to download a file instead.");
    return;
  }
  setStatus(`Sent “${bt.name}” to the City Planner. Open City Planner — it will be in the Buildings palette.`);
}
$("#send-city").addEventListener("click", sendToCity);
$("#export-building").addEventListener("click", () => {
  if (!plan.rooms.length) {
    setStatus("Draw the building first, then export it for the City Planner.");
    return;
  }
  const bt = buildingType(plan);
  const slug = bt.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "building";
  download(`${slug}.building-type.json`, new Blob([JSON.stringify(bt, null, 2)], { type: "application/json" }));
  setStatus(`Exported ${slug}.building-type.json. In the City Planner, use "Import from Home Design Planner" or Send to City.`);
});
$("#export-walls").addEventListener("click", () => {
  if (!plan.rooms.length) {
    setStatus("Draw the building first, then export the wall schedule.");
    return;
  }
  const schedule = wallSchedule(plan);
  const slug = schedule.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "building";
  download(`${slug}.wall-schedule.json`, new Blob([JSON.stringify(schedule, null, 2)], { type: "application/json" }));
  const one = schedule.oneFloor;
  setStatus(`Exported ${slug}.wall-schedule.json. ${formatNumber(one.wallLF, 0)} LF of wall, ${formatNumber(one.netFaceSqFt, 0)} SF of drywall face on one floor. Room lines match the Drywall Estimator.`);
});

// ---------- start ----------
new ResizeObserver(resize).observe(wrap);
bindInputs();
setTool("select");
resize();
fitView();
draw();
renderSelection();
renderTotals();
updateUndoButtons();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);

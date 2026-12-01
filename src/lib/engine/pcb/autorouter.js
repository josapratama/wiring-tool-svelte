import { DisjointSet, MM_TO_PX, PX_TO_MM, getFootprintForComponent, mm2px, px2mm, snapToPcbGrid } from "./footprints.js";
import { buildPcbNetlist, getCompPadAliases, generateRatsnestLines } from "./netlist.js";

export function autoRoutePcbNets(
  board,
  pcbComponents = [],
  wires = [],
  existingTraces = [],
  existingVias = [],
  options = {}
) {
  const w = board.widthMm || 100;
  const h = board.heightMm || 80;
  const traceWidth = options.traceWidthMm || 0.40;
  const clearance = options.clearanceMm || 0.35;
  const unrouted = generateRatsnestLines(pcbComponents, wires, existingTraces);

  if (unrouted.length === 0) {
    return { newTraces: [], newVias: [], routedCount: 0, totalUnrouted: 0 };
  }

  const generatedTraces = [];
  const generatedVias = [];
  let routedCount = 0;

  // Collect all pads with their positions, nets, and radii for collision avoidance
  const padObstacles = [];
  for (const comp of pcbComponents) {
    const fp = comp.footprint || getFootprintForComponent(comp);
    if (!fp || !fp.pads) continue;
    const rad = ((comp.rotation || 0) * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);

    for (let idx = 0; idx < fp.pads.length; idx++) {
      const p = fp.pads[idx];
      const px = comp.xMm + (p.x * cosR - p.y * sinR);
      const py = comp.yMm + (p.x * sinR + p.y * cosR);
      const radius = (p.sizeMm || 1.6) / 2;
      padObstacles.push({
        x: px,
        y: py,
        r: radius,
        compId: comp.instanceId,
        padNum: p.num
      });
    }
  }

  // Helper: check if a line segment (x1,y1)-(x2,y2) collides with pad obstacles
  function segmentCollidesWithPads(x1, y1, x2, y2, ignorePad1, ignorePad2) {
    for (const ob of padObstacles) {
      if (
        (Math.hypot(ob.x - ignorePad1.x, ob.y - ignorePad1.y) < 0.1) ||
        (Math.hypot(ob.x - ignorePad2.x, ob.y - ignorePad2.y) < 0.1)
      ) {
        continue;
      }
      // Distance from point (ob.x, ob.y) to segment (x1,y1)-(x2,y2)
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      let t = 0;
      if (lenSq > 0.0001) {
        t = Math.max(0, Math.min(1, ((ob.x - x1) * dx + (ob.y - y1) * dy) / lenSq));
      }
      const projX = x1 + t * dx;
      const projY = y1 + t * dy;
      const dist = Math.hypot(ob.x - projX, ob.y - projY);
      if (dist < ob.r + clearance) {
        return true;
      }
    }
    return false;
  }

  // Helper: check if segment collides with existing traces on the same layer
  function segmentCollidesWithTraces(x1, y1, x2, y2, layer) {
    const allTraces = [...existingTraces, ...generatedTraces];
    for (const tr of allTraces) {
      if (tr.layer !== layer) continue;
      // Midpoint & endpoint clearance approximation
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const d1 = Math.hypot(tr.x1 - midX, tr.y1 - midY);
      const d2 = Math.hypot(tr.x2 - midX, tr.y2 - midY);
      if (d1 < clearance || d2 < clearance) return true;
    }
    return false;
  }

  // Route each ratsnest line
  for (const netLine of unrouted) {
    const p1 = { x: netLine.x1, y: netLine.y1 };
    const p2 = { x: netLine.x2, y: netLine.y2 };

    let routed = false;
    const layersToTry = ['top', 'bottom'];

    for (const layer of layersToTry) {
      // 1. Try Direct 45-degree dogleg routing (X first, then 45°, then Y)
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      let waypoints = [];
      if (absDx < 0.2 || absDy < 0.2) {
        // Almost straight line
        waypoints = [p1, p2];
      } else {
        // 45° mitered routing
        const cornerDist = Math.min(absDx, absDy);
        const signX = Math.sign(dx);
        const signY = Math.sign(dy);

        if (absDx >= absDy) {
          const corner1 = { x: p1.x + (absDx - cornerDist) * signX, y: p1.y };
          waypoints = [p1, corner1, p2];
        } else {
          const corner1 = { x: p1.x, y: p1.y + (absDy - cornerDist) * signY };
          waypoints = [p1, corner1, p2];
        }
      }

      // Check collision along all segments of waypoints
      let collision = false;
      for (let s = 0; s < waypoints.length - 1; s++) {
        const segA = waypoints[s];
        const segB = waypoints[s + 1];
        if (
          segmentCollidesWithPads(segA.x, segA.y, segB.x, segB.y, p1, p2) ||
          segmentCollidesWithTraces(segA.x, segA.y, segB.x, segB.y, layer)
        ) {
          collision = true;
          break;
        }
      }

      if (!collision) {
        // Success routing on this layer without vias
        for (let s = 0; s < waypoints.length - 1; s++) {
          generatedTraces.push({
            id: `trace_auto_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            layer,
            x1: Number(waypoints[s].x.toFixed(2)),
            y1: Number(waypoints[s].y.toFixed(2)),
            x2: Number(waypoints[s + 1].x.toFixed(2)),
            y2: Number(waypoints[s + 1].y.toFixed(2)),
            widthMm: traceWidth,
            netId: netLine.netId
          });
        }
        routed = true;
        routedCount++;
        break;
      }
    }

    // 2. If single layer failed, try 2-layer routing with a via in the midpoint
    if (!routed) {
      const midX = snapToPcbGrid((p1.x + p2.x) / 2, 1.27);
      const midY = snapToPcbGrid((p1.y + p2.y) / 2, 1.27);

      if (midX > 5 && midX < w - 5 && midY > 5 && midY < h - 5) {
        // Check if midpoint via is clear of pads
        let viaBlocked = false;
        for (const ob of padObstacles) {
          if (Math.hypot(ob.x - midX, ob.y - midY) < ob.r + 0.8) {
            viaBlocked = true;
            break;
          }
        }

        if (!viaBlocked) {
          const viaId = `via_auto_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
          generatedVias.push({
            id: viaId,
            xMm: Number(midX.toFixed(2)),
            yMm: Number(midY.toFixed(2)),
            outerMm: 0.8,
            drillMm: 0.45
          });

          // Top trace from p1 to via
          generatedTraces.push({
            id: `trace_auto_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            layer: "top",
            x1: Number(p1.x.toFixed(2)),
            y1: Number(p1.y.toFixed(2)),
            x2: Number(midX.toFixed(2)),
            y2: Number(midY.toFixed(2)),
            widthMm: traceWidth,
            netId: netLine.netId
          });

          // Bottom trace from via to p2
          generatedTraces.push({
            id: `trace_auto_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            layer: "bottom",
            x1: Number(midX.toFixed(2)),
            y1: Number(midY.toFixed(2)),
            x2: Number(p2.x.toFixed(2)),
            y2: Number(p2.y.toFixed(2)),
            widthMm: traceWidth,
            netId: netLine.netId
          });

          routed = true;
          routedCount++;
        }
      }
    }
  }

  return {
    newTraces: generatedTraces,
    newVias: generatedVias,
    routedCount,
    totalUnrouted: unrouted.length
  };
}

// ── Ground Plane / Copper Pour (GND Zone Polygon Fill) ────────────────────────
/**
 * Computes SVG clipping and geometry for Ground Plane Copper Pour
 */
export function generateCopperPourSvgPath(board, cornerRadiusMm = 3) {
  const w = board.widthMm || 100;
  const h = board.heightMm || 80;
  const r = Math.max(0, Math.min(cornerRadiusMm, 15));

  // Rounded rectangle path for outer copper zone boundary
  return `M ${r} 0 L ${w - r} 0 A ${r} ${r} 0 0 1 ${w} ${r} L ${w} ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} L ${r} ${h} A ${r} ${r} 0 0 1 0 ${h - r} L 0 ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
}

// ── BOM & PCB Fabrication Cost Estimator ──────────────────────────────────────
/**
 * Computes instant maker PCB prototyping cost estimation
 */
export function estimatePcbBOMCost(board, pcbComponents = []) {
  const w = board.widthMm || 100;
  const h = board.heightMm || 80;
  const areaCm2 = (w * h) / 100;

  // JLCPCB standard pricing tier: $2.00 for up to 100x100mm (5 pcs)
  let pcbFabCost = 2.0;
  if (w > 100 || h > 100) {
    pcbFabCost = Math.max(2.0, 2.0 + (areaCm2 - 100) * 0.04);
  }

  // Estimate components cost
  let componentsCost = 0;
  for (const c of pcbComponents) {
    const id = (c.id || "").toLowerCase();
    if (id.includes("esp32")) componentsCost += 3.8;
    else if (id.includes("arduino-mega")) componentsCost += 6.5;
    else if (id.includes("arduino")) componentsCost += 2.5;
    else if (id.includes("pico")) componentsCost += 4.0;
    else if (id.includes("oled") || id.includes("lcd")) componentsCost += 2.2;
    else if (id.includes("relay") || id.includes("motor")) componentsCost += 0.8;
    else if (id.includes("sensor")) componentsCost += 1.2;
    else componentsCost += 0.05; // passive resistor, cap, led
  }

  return {
    pcbFabCostUsd: Number(pcbFabCost.toFixed(2)),
    componentsCostUsd: Number(componentsCost.toFixed(2)),
    totalCostUsd: Number((pcbFabCost + componentsCost).toFixed(2)),
    areaCm2: Number(areaCm2.toFixed(1)),
    boardWeightGrams: Math.round(areaCm2 * 0.38), // approx 1.6mm FR-4 weight
    leadTimeDays: "2-3 Hari Kerja"
  };
}

/**
 * Generates teardrop fillets for PCB trace-to-pad and trace-to-via junctions.
 * Standard IPC-7351 practice to reinforce copper trace transitions and prevent drill breakout.
 * @param {Array} traces - Array of { x1, y1, x2, y2, widthMm, layer, netId }
 * @param {Array} pcbComponents - Array of placed PCB components with footprint pads
 * @param {Array} vias - Array of placed through-hole vias { xMm, yMm, outerDiaMm }
 * @returns {Array} Array of { id, layer, points, netId }
 */
export function generatePcbTeardrops(traces = [], pcbComponents = [], vias = []) {
  if (!traces || !traces.length) return [];

  const targets = [];

  // 1. Through-hole vias
  for (const v of vias) {
    targets.push({
      x: v.xMm,
      y: v.yMm,
      radius: (v.outerDiaMm || 1.0) / 2,
      layer: 'both',
      netId: v.netId
    });
  }

  // 2. Component footprint pads
  for (const c of pcbComponents) {
    const fp = c.footprint;
    if (!fp || !fp.pads) continue;
    const rad = ((c.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    for (const p of fp.pads) {
      const rx = p.xMm * cos - p.yMm * sin;
      const ry = p.xMm * sin + p.yMm * cos;
      const padRadius = Math.max(p.wMm || 1.6, p.hMm || 1.6) / 2;
      targets.push({
        x: c.xMm + rx,
        y: c.yMm + ry,
        radius: padRadius,
        layer: p.layer || 'both',
        netId: p.netId
      });
    }
  }

  const teardrops = [];
  let dropId = 1;

  for (const t of traces) {
    const p1 = { x: t.x1, y: t.y1 };
    const p2 = { x: t.x2, y: t.y2 };
    const traceW = t.widthMm || 0.4;
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (len < 0.6) continue;

    const checkEndpoint = (origin, other) => {
      for (const tgt of targets) {
        if (tgt.layer !== 'both' && tgt.layer !== t.layer) continue;
        const d = Math.hypot(origin.x - tgt.x, origin.y - tgt.y);
        if (d <= tgt.radius + 0.35) {
          const dx = other.x - origin.x;
          const dy = other.y - origin.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.4) continue;

          const ux = dx / dist;
          const uy = dy / dist;
          const teardropLen = Math.min(dist * 0.45, tgt.radius * 0.9 + traceW * 1.3);

          const apexX = origin.x + ux * teardropLen;
          const apexY = origin.y + uy * teardropLen;

          const angle = Math.atan2(uy, ux);
          const spread = 0.785; // 45 deg
          const ptAx = tgt.x + tgt.radius * Math.cos(angle + spread);
          const ptAy = tgt.y + tgt.radius * Math.sin(angle + spread);
          const ptBx = tgt.x + tgt.radius * Math.cos(angle - spread);
          const ptBy = tgt.y + tgt.radius * Math.sin(angle - spread);

          teardrops.push({
            id: `td-${dropId++}`,
            layer: t.layer,
            netId: t.netId,
            points: `${ptAx.toFixed(2)},${ptAy.toFixed(2)} ${apexX.toFixed(2)},${apexY.toFixed(2)} ${ptBx.toFixed(2)},${ptBy.toFixed(2)} ${origin.x.toFixed(2)},${origin.y.toFixed(2)}`
          });
        }
      }
    };

    checkEndpoint(p1, p2);
    checkEndpoint(p2, p1);
  }

  return teardrops;
}

// ── JLCPCB SMT Pick-and-Place (CPL / Centroid CSV) ────────────────────────────
export function generatePickAndPlaceCplCsv(board, pcbComponents = []) {
  const lines = [
    'Designator,Val,Package,Mid X,Mid Y,Rotation,Layer'
  ];

  const boardHeight = board?.heightMm || 80;

  pcbComponents.forEach((comp, idx) => {
    const des = comp.prefix ? `${comp.prefix}${comp.index || idx + 1}` : (comp.label || `U${idx + 1}`);
    const val = comp.value || comp.label || comp.id || 'N/A';
    const pkg = comp.footprint?.package || comp.footprintId || 'STANDARD-TH';
    
    // JLCPCB standard coordinates: origin at bottom-left corner
    const midX = `${Number(comp.xMm || 0).toFixed(2)}mm`;
    const midY = `${Number(boardHeight - (comp.yMm || 0)).toFixed(2)}mm`;
    const rot = `${comp.rotation || 0}`;
    const layer = comp.layer === 'bottom' ? 'Bottom' : 'Top';

    lines.push(`"${des}","${val}","${pkg}",${midX},${midY},${rot},${layer}`);
  });

  return lines.join('\r\n');
}

// ── Thermal Relief Spokes for Ground Plane Copper Pour ────────────────────────
export function generateThermalReliefs(pcbComponents = [], vias = []) {
  const reliefs = [];
  let reliefId = 1;

  pcbComponents.forEach(comp => {
    const fp = comp.footprint;
    if (!fp || !fp.pads) return;
    const isRotated90 = (comp.rotation || 0) % 180 !== 0;

    fp.pads.forEach(pad => {
      const padNet = (pad.name || '').toUpperCase();
      if (padNet === 'GND' || padNet === 'VSS' || padNet.includes('GND')) {
        const px = comp.xMm + (isRotated90 ? -pad.y : pad.x);
        const py = comp.yMm + (isRotated90 ? pad.x : pad.y);
        const r = (pad.sizeMm || 1.8) / 2;

        reliefs.push({
          id: `tr-${reliefId++}`,
          x: Number(px.toFixed(2)),
          y: Number(py.toFixed(2)),
          radius: Number(r.toFixed(2)),
          spokeW: 0.45,
          gap: 0.35
        });
      }
    });
  });

  return reliefs;
}

// ── 3D Enclosure / Casing STL Generator (Ready for 3D Slicers) ─────────────────

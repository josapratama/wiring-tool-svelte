import { MCU_PINS } from "$lib/data/mcu-pins.js";
import { DisjointSet, getFootprintForComponent, mm2px, px2mm, snapToPcbGrid } from "./footprints.js";

export function normalizeWire(wire) {
  if (!wire) return null;
  const fromComp = wire.from?.compId || wire.from?.comp || wire.fromComp;
  const fromPin = wire.from?.pinId || wire.from?.pin || wire.fromPin;
  const toComp = wire.to?.compId || wire.to?.comp || wire.toComp;
  const toPin = wire.to?.pinId || wire.to?.pin || wire.toPin;

  if (!fromComp || !fromPin || !toComp || !toPin) return null;

  return {
    fromComp: String(fromComp),
    fromPin: String(fromPin),
    toComp: String(toComp),
    toPin: String(toPin),
    netName: wire.label || wire.net || null,
    color: wire.color || "#4f9cf9",
    id: wire.id || null
  };
}

// ── Resolve Pad Aliases for Accurate Cross-Domain Pin Matching ────────────────
export function getCompPadAliases(comp, pad, padIndex) {
  const aliases = new Set();
  if (!pad) return [];

  // Direct pad properties
  if (pad.num !== undefined && pad.num !== null) aliases.add(String(pad.num).trim());
  if (pad.name !== undefined && pad.name !== null) aliases.add(String(pad.name).trim());
  aliases.add(String(padIndex + 1));
  aliases.add(String(padIndex));

  // If comp is an MCU with defined pin table
  const mcuId = (comp.id || "").toLowerCase();
  const mcuData = MCU_PINS[mcuId] || MCU_PINS[comp.id];
  if (mcuData) {
    const leftPins = mcuData.left || [];
    const rightPins = mcuData.right || [];
    let pObj = null;
    if (padIndex < leftPins.length) {
      pObj = leftPins[padIndex];
    } else if (padIndex - leftPins.length < rightPins.length) {
      pObj = rightPins[padIndex - leftPins.length];
    }
    if (pObj) {
      if (pObj.id) aliases.add(String(pObj.id).trim());
      if (pObj.label) aliases.add(String(pObj.label).trim());
      if (pObj.num) aliases.add(String(pObj.num).trim());
    }
  }

  // If comp has a pins array in definition or instance
  if (Array.isArray(comp.pins)) {
    if (comp.pins[padIndex]) {
      const p = comp.pins[padIndex];
      if (p.id) aliases.add(String(p.id).trim());
      if (p.label) aliases.add(String(p.label).trim());
    }
    const padNameLow = (pad.name || "").toLowerCase();
    const padNumLow = (pad.num || "").toLowerCase();
    for (const p of comp.pins) {
      const pIdLow = (p.id || "").toLowerCase();
      const pLblLow = (p.label || "").toLowerCase();
      if (pIdLow === padNameLow || pLblLow === padNameLow || pIdLow === padNumLow || pLblLow === padNumLow) {
        if (p.id) aliases.add(String(p.id).trim());
        if (p.label) aliases.add(String(p.label).trim());
      }
    }
  }

  return Array.from(aliases);
}

// ── Netlist & Ratsnest Resolver ───────────────────────────────────────────────
export function buildPcbNetlist(components = [], wires = []) {
  const dsu = new DisjointSet();
  const validWires = [];

  for (const rawWire of wires) {
    const nw = normalizeWire(rawWire);
    if (!nw) continue;
    validWires.push(nw);

    const k1 = `${nw.fromComp}:${nw.fromPin}`;
    const k2 = `${nw.toComp}:${nw.toPin}`;
    dsu.union(k1, k2);
  }

  // Assign human-readable net labels (e.g. NET_1, NET_GND, NET_VCC, etc.)
  const rootToNetId = new Map();
  let netCounter = 1;

  for (const nw of validWires) {
    const k1 = `${nw.fromComp}:${nw.fromPin}`;
    const root = dsu.find(k1);
    if (!rootToNetId.has(root)) {
      let suggested = nw.netName;
      if (!suggested) {
        const lowerKey = root.toLowerCase();
        if (lowerKey.includes("gnd")) suggested = "GND";
        else if (lowerKey.includes("vcc") || lowerKey.includes("5v") || lowerKey.includes("3v3")) suggested = "VCC";
        else suggested = `NET_${netCounter++}`;
      }
      rootToNetId.set(root, suggested);
    }
  }

  // Build lookup mapping: any "compId:pinKey" -> canonical netId
  const pinToNetMap = new Map();
  for (const nw of validWires) {
    const k1 = `${nw.fromComp}:${nw.fromPin}`;
    const k2 = `${nw.toComp}:${nw.toPin}`;
    const netId = rootToNetId.get(dsu.find(k1));
    pinToNetMap.set(k1, netId);
    pinToNetMap.set(k2, netId);
  }

  return {
    pinToNetMap,
    rootToNetId,
    dsu,
    totalNets: rootToNetId.size
  };
}

/**
 * Generates air-wires (ratsnest dashed lines) between unconnected pads in the same electrical net
 */
export function generateRatsnestLines(pcbComponents = [], wires = [], copperTraces = []) {
  const { pinToNetMap, dsu } = buildPcbNetlist(pcbComponents, wires);
  const netPads = new Map();

  // Find real-world millimeter positions for all pads on PCB board
  for (const comp of pcbComponents) {
    const fp = comp.footprint || getFootprintForComponent(comp);
    if (!fp || !fp.pads) continue;

    const rad = ((comp.rotation || 0) * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);

    for (let idx = 0; idx < fp.pads.length; idx++) {
      const pad = fp.pads[idx];
      const aliases = getCompPadAliases(comp, pad, idx);

      let netId = null;
      let matchedKey = null;

      for (const alias of aliases) {
        const testKey = `${comp.instanceId}:${alias}`;
        if (pinToNetMap.has(testKey)) {
          netId = pinToNetMap.get(testKey);
          matchedKey = testKey;
          break;
        }
        if (dsu.parent.has(testKey)) {
          const root = dsu.find(testKey);
          if (root) {
            netId = pinToNetMap.get(root) || `NET_${root}`;
            matchedKey = testKey;
            break;
          }
        }
      }

      if (netId) {
        const worldX = Number((comp.xMm + (pad.x * cosR - pad.y * sinR)).toFixed(3));
        const worldY = Number((comp.yMm + (pad.x * sinR + pad.y * cosR)).toFixed(3));

        if (!netPads.has(netId)) {
          netPads.set(netId, []);
        }
        netPads.get(netId).push({
          netId,
          pinKey: matchedKey || `${comp.instanceId}:${pad.num || idx}`,
          padNum: pad.num,
          padName: pad.name,
          compInstId: comp.instanceId,
          xMm: worldX,
          yMm: worldY
        });
      }
    }
  }

  // Create air-wire ratsnest lines for each electrical net with >= 2 pads
  const ratsnest = [];
  for (const [netId, pads] of netPads.entries()) {
    if (pads.length < 2) continue;

    // Minimum Spanning Tree (MST) using Prim's algorithm for shortest air-wires
    const inMst = new Set([0]);
    const edges = [];

    while (inMst.size < pads.length) {
      let minDist = Infinity;
      let bestFrom = -1;
      let bestTo = -1;

      for (const u of inMst) {
        const p1 = pads[u];
        for (let v = 0; v < pads.length; v++) {
          if (inMst.has(v)) continue;
          const p2 = pads[v];
          const dist = Math.hypot(p1.xMm - p2.xMm, p1.yMm - p2.yMm);
          if (dist < minDist) {
            minDist = dist;
            bestFrom = u;
            bestTo = v;
          }
        }
      }

      if (bestTo !== -1) {
        inMst.add(bestTo);
        edges.push({ from: pads[bestFrom], to: pads[bestTo] });
      } else {
        break;
      }
    }

    // Build connectivity graph of copper traces for this net
    const netTraces = copperTraces.filter(t => !t.netId || t.netId === netId);
    const traceDsu = new DisjointSet();
    
    // Union overlapping trace endpoints
    for (let i = 0; i < netTraces.length; i++) {
      const t1 = netTraces[i];
      const p1Start = `${t1.x1.toFixed(1)}_${t1.y1.toFixed(1)}`;
      const p1End = `${t1.x2.toFixed(1)}_${t1.y2.toFixed(1)}`;
      traceDsu.union(p1Start, p1End);

      for (let j = i + 1; j < netTraces.length; j++) {
        const t2 = netTraces[j];
        const p2Start = `${t2.x1.toFixed(1)}_${t2.y1.toFixed(1)}`;
        const p2End = `${t2.x2.toFixed(1)}_${t2.y2.toFixed(1)}`;

        if (Math.hypot(t1.x1 - t2.x1, t1.y1 - t2.y1) < 0.8) traceDsu.union(p1Start, p2Start);
        if (Math.hypot(t1.x1 - t2.x2, t1.y1 - t2.y2) < 0.8) traceDsu.union(p1Start, p2End);
        if (Math.hypot(t1.x2 - t2.x1, t1.y2 - t2.y1) < 0.8) traceDsu.union(p1End, p2Start);
        if (Math.hypot(t1.x2 - t2.x2, t1.y2 - t2.y2) < 0.8) traceDsu.union(p1End, p2End);
      }
    }

    // Check each MST edge to see if a copper trace already connects the two pads
    for (const edge of edges) {
      const p1 = edge.from;
      const p2 = edge.to;

      // Direct single segment check
      let isRouted = copperTraces.some(t => {
        const d1 = Math.hypot(t.x1 - p1.xMm, t.y1 - p1.yMm);
        const d2 = Math.hypot(t.x2 - p2.xMm, t.y2 - p2.yMm);
        const d1Rev = Math.hypot(t.x1 - p2.xMm, t.y1 - p2.yMm);
        const d2Rev = Math.hypot(t.x2 - p1.xMm, t.y2 - p1.yMm);
        return (d1 < 1.6 && d2 < 1.6) || (d1Rev < 1.6 && d2Rev < 1.6);
      });

      // Multi-segment trace network check
      if (!isRouted && netTraces.length > 0) {
        let p1Root = null;
        let p2Root = null;

        for (const t of netTraces) {
          const pStart = `${t.x1.toFixed(1)}_${t.y1.toFixed(1)}`;

          if (Math.hypot(t.x1 - p1.xMm, t.y1 - p1.yMm) < 1.8 || Math.hypot(t.x2 - p1.xMm, t.y2 - p1.yMm) < 1.8) {
            p1Root = traceDsu.find(pStart);
          }
          if (Math.hypot(t.x1 - p2.xMm, t.y1 - p2.yMm) < 1.8 || Math.hypot(t.x2 - p2.xMm, t.y2 - p2.yMm) < 1.8) {
            p2Root = traceDsu.find(pStart);
          }
        }

        if (p1Root !== null && p2Root !== null && p1Root === p2Root) {
          isRouted = true;
        }
      }

      if (!isRouted) {
        ratsnest.push({
          netId,
          x1: p1.xMm,
          y1: p1.yMm,
          x2: p2.xMm,
          y2: p2.yMm,
          fromPad: p1,
          toPad: p2
        });
      }
    }
  }

  return ratsnest;
}

// ── PCB Design Rule Checker (DRC Engine) ──────────────────────────────────────
/**
 * Professional PCB Design Rule Checker (DRC)
 * 
 * Audits:
 * 1. Unrouted Netlist (Air-wires / ratsnest remaining)
 * 2. Board Boundary Violations (components, traces, or vias outside Edge.Cuts)
 * 3. Via Annular Ring Minimum Thickness
 * 4. Trace-to-Trace Clearance Violations (< 0.20mm)
 */
export function runPcbDrcCheck(board, pcbComponents = [], copperTraces = [], vias = [], wires = []) {
  const violations = [];
  const warnings = [];
  const w = board.widthMm || 100;
  const h = board.heightMm || 80;
  const MIN_CLEARANCE_MM = 0.20;

  // 1. Air-wire / Unrouted Nets
  const ratsnest = generateRatsnestLines(pcbComponents, wires, copperTraces);
  if (ratsnest.length > 0) {
    warnings.push({
      type: "unrouted_nets",
      code: "DRC_W01",
      message: `${ratsnest.length} segmen koneksi belum terhubung jalur tembaga (ratsnest air-wires).`,
      count: ratsnest.length
    });
  }

  // 2. Board Boundary Verification
  for (const c of pcbComponents) {
    if (c.xMm < 0 || c.xMm > w || c.yMm < 0 || c.yMm > h) {
      violations.push({
        type: "out_of_board",
        code: "DRC_E01",
        message: `Komponen ${c.label || c.name || c.id} berada di luar area fisik papan (${c.xMm.toFixed(1)}mm, ${c.yMm.toFixed(1)}mm).`,
        item: c
      });
    }
  }

  for (const t of copperTraces) {
    if (t.x1 < 0 || t.x1 > w || t.y1 < 0 || t.y1 > h || t.x2 < 0 || t.x2 > w || t.y2 < 0 || t.y2 > h) {
      violations.push({
        type: "trace_out_of_board",
        code: "DRC_E02",
        message: `Jalur tembaga ${t.id} melampaui batas tepi papan PCB (Edge.Cuts).`,
        item: t
      });
    }
  }

  for (const v of vias) {
    if (v.xMm < 0 || v.xMm > w || v.yMm < 0 || v.yMm > h) {
      violations.push({
        type: "via_out_of_board",
        code: "DRC_E03",
        message: `Via ${v.id} berada di luar batas fisik papan PCB.`,
        item: v
      });
    }
    const ringMm = ((v.outerMm || 0.8) - (v.drillMm || 0.45)) / 2;
    if (ringMm < 0.15) {
      warnings.push({
        type: "via_annular_ring",
        code: "DRC_W02",
        message: `Cincin tembaga Via (${ringMm.toFixed(2)}mm) terlalu tipis untuk fabrikasi standar (min 0.15mm).`,
        item: v
      });
    }
  }

  // 3. Track-to-Track Clearance (Same layer, different nets)
  for (let i = 0; i < copperTraces.length; i++) {
    const t1 = copperTraces[i];
    for (let j = i + 1; j < copperTraces.length; j++) {
      const t2 = copperTraces[j];
      if (t1.layer !== t2.layer) continue;
      if (t1.netId && t2.netId && t1.netId !== t2.netId) {
        const d1 = Math.hypot(t1.x1 - t2.x1, t1.y1 - t2.y1);
        const d2 = Math.hypot(t1.x2 - t2.x2, t1.y2 - t2.y2);
        if (d1 < MIN_CLEARANCE_MM || d2 < MIN_CLEARANCE_MM) {
          violations.push({
            type: "clearance_short",
            code: "DRC_E04",
            message: `Jarak isolasi tembaga antara net ${t1.netId} dan ${t2.netId} (${Math.min(d1, d2).toFixed(2)}mm) di bawah batas aman ${MIN_CLEARANCE_MM}mm.`,
            t1, t2
          });
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    clean: violations.length === 0 && warnings.length === 0,
    errors: violations,
    warnings,
    unroutedCount: ratsnest.length,
    timestamp: new Date().toISOString()
  };
}

// ── Gerber RS-274X Standard Output Generator ──────────────────────────────────

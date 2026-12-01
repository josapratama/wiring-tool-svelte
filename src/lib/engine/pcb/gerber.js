import { MM_TO_PX, PX_TO_MM, getFootprintForComponent, mm2px, px2mm } from "./footprints.js";
import { getCompPadAliases } from "./netlist.js";

export function generateGerberRS274X(board, pcbComponents, copperTraces, vias = []) {
  const timestamp = new Date().toISOString();
  const w = board.widthMm || 100;
  const h = board.heightMm || 80;

  // Header format for millimeter 4.4 coordinate resolution
  const gerberHeader = (title) => `G04 ${title}*
G04 Created by Wiring-Tool Svelte PCB Designer*
G04 Date: ${timestamp}*
%MOMM*%
%FSLAX44Y44*%
%TF.GenerationSoftware,WiringToolSvelte,1.0*%
G01*
G75*
`;

  // 1. Board Outline (Edge.Cuts)
  let gko = gerberHeader("Board Outline (Edge.Cuts)");
  gko += `%ADD10C,0.1500*%
D10*
G00X0Y0D02*
G01X${formatGerberCoord(w)}Y0D01*
G01X${formatGerberCoord(w)}Y${formatGerberCoord(h)}D01*
G01X0Y${formatGerberCoord(h)}D01*
G01X0Y0D01*
M02*
`;

  // 2. Top Copper (F.Cu)
  let gtl = gerberHeader("Top Copper Layer");
  gtl += `%ADD10C,0.2500*%
%ADD11C,0.4000*%
%ADD12C,0.8000*%
%ADD20R,1.6000X1.6000*%
%ADD21C,1.6000*%
%ADD22C,0.8000*%
`;

  for (const t of copperTraces.filter(tr => tr.layer === "top")) {
    const apt = t.widthMm >= 0.8 ? "D12" : t.widthMm >= 0.4 ? "D11" : "D10";
    gtl += `${apt}*\n`;
    gtl += `G00X${formatGerberCoord(t.x1)}Y${formatGerberCoord(t.y1)}D02*\n`;
    gtl += `G01X${formatGerberCoord(t.x2)}Y${formatGerberCoord(t.y2)}D01*\n`;
  }

  // Flash pads for Top Copper
  for (const c of pcbComponents) {
    const fp = c.footprint || getFootprintForComponent(c);
    for (const p of fp.pads) {
      if (p.layer === "bottom") continue;
      const px = c.xMm + p.x;
      const py = c.yMm + p.y;
      const apt = p.shape === "rect" ? "D20" : "D21";
      gtl += `${apt}*\n`;
      gtl += `G00X${formatGerberCoord(px)}Y${formatGerberCoord(py)}D03*\n`;
    }
  }

  // Flash vias for Top Copper
  for (const v of vias) {
    gtl += `D22*\n`;
    gtl += `G00X${formatGerberCoord(v.xMm)}Y${formatGerberCoord(v.yMm)}D03*\n`;
  }
  gtl += "M02*\n";

  // 3. Bottom Copper (B.Cu)
  let gbl = gerberHeader("Bottom Copper Layer");
  gbl += `%ADD10C,0.2500*%
%ADD11C,0.4000*%
%ADD12C,0.8000*%
%ADD20R,1.6000X1.6000*%
%ADD21C,1.6000*%
%ADD22C,0.8000*%
`;

  for (const t of copperTraces.filter(tr => tr.layer === "bottom")) {
    const apt = t.widthMm >= 0.8 ? "D12" : t.widthMm >= 0.4 ? "D11" : "D10";
    gbl += `${apt}*\n`;
    gbl += `G00X${formatGerberCoord(t.x1)}Y${formatGerberCoord(t.y1)}D02*\n`;
    gbl += `G01X${formatGerberCoord(t.x2)}Y${formatGerberCoord(t.y2)}D01*\n`;
  }

  // Flash pads for Bottom Copper (Through-hole pads + Bottom SMD pads)
  for (const c of pcbComponents) {
    const fp = c.footprint || getFootprintForComponent(c);
    for (const p of fp.pads) {
      if (p.layer === "top") continue;
      const px = c.xMm + p.x;
      const py = c.yMm + p.y;
      const apt = p.shape === "rect" ? "D20" : "D21";
      gbl += `${apt}*\n`;
      gbl += `G00X${formatGerberCoord(px)}Y${formatGerberCoord(py)}D03*\n`;
    }
  }

  // Flash vias for Bottom Copper
  for (const v of vias) {
    gbl += `D22*\n`;
    gbl += `G00X${formatGerberCoord(v.xMm)}Y${formatGerberCoord(v.yMm)}D03*\n`;
  }
  gbl += "M02*\n";

  // 4. Excellon Drill File (NC Drill)
  let drl = `M48
; DRILL file by Wiring-Tool Svelte
; Metric coordinates
METRIC,TZ
T01C0.850
T02C1.000
T03C0.450
%
G90
`;
  let currentTool = "T01";
  drl += `${currentTool}\n`;
  for (const c of pcbComponents) {
    const fp = c.footprint || getFootprintForComponent(c);
    for (const p of fp.pads) {
      if (p.drillMm) {
        const px = c.xMm + p.x;
        const py = c.yMm + p.y;
        drl += `X${formatDrillCoord(px)}Y${formatDrillCoord(py)}\n`;
      }
    }
  }

  if (vias.length > 0) {
    drl += `T03\n`;
    for (const v of vias) {
      drl += `X${formatDrillCoord(v.xMm)}Y${formatDrillCoord(v.yMm)}\n`;
    }
  }
  drl += "M30\n";

  // 5. Top Silkscreen (F.SilkS / GTO)
  let gto = gerberHeader("Top Silkscreen Layer");
  gto += `%ADD10C,0.1500*%\n%ADD11C,0.6000*%\n`;
  for (const c of pcbComponents) {
    if (c.layer === "bottom") continue;
    const fp = c.footprint || getFootprintForComponent(c);
    const hw = (fp.widthMm || 8) / 2;
    const hh = (fp.heightMm || 6) / 2;
    const x1 = c.xMm - hw;
    const y1 = c.yMm - hh;
    const x2 = c.xMm + hw;
    const y2 = c.yMm + hh;

    // Component courtyard outline
    gto += `D10*\n`;
    gto += `G00X${formatGerberCoord(x1)}Y${formatGerberCoord(y1)}D02*\n`;
    gto += `G01X${formatGerberCoord(x2)}Y${formatGerberCoord(y1)}D01*\n`;
    gto += `G01X${formatGerberCoord(x2)}Y${formatGerberCoord(y2)}D01*\n`;
    gto += `G01X${formatGerberCoord(x1)}Y${formatGerberCoord(y2)}D01*\n`;
    gto += `G01X${formatGerberCoord(x1)}Y${formatGerberCoord(y1)}D01*\n`;

    // Pin 1 indicator dot
    if (fp.pads && fp.pads.length > 0) {
      const p1 = fp.pads[0];
      const p1x = c.xMm + p1.x;
      const p1y = c.yMm + p1.y;
      gto += `D11*\n`;
      gto += `G00X${formatGerberCoord(p1x - 1.2)}Y${formatGerberCoord(p1y)}D03*\n`;
    }

    // Diode / LED Cathode Bar
    const cid = (c.id || "").toLowerCase();
    if (cid.includes("led") || cid.includes("diode")) {
      gto += `D10*\n`;
      gto += `G00X${formatGerberCoord(x2 - 1.0)}Y${formatGerberCoord(y1)}D02*\n`;
      gto += `G01X${formatGerberCoord(x2 - 1.0)}Y${formatGerberCoord(y2)}D01*\n`;
    }
  }
  gto += "M02*\n";

  // 6. Bottom Silkscreen (B.SilkS / GBO)
  let gbo = gerberHeader("Bottom Silkscreen Layer");
  gbo += `%ADD10C,0.1500*%\n`;
  for (const c of pcbComponents) {
    if (c.layer !== "bottom") continue;
    const fp = c.footprint || getFootprintForComponent(c);
    const hw = (fp.widthMm || 8) / 2;
    const hh = (fp.heightMm || 6) / 2;
    gbo += `D10*\n`;
    gbo += `G00X${formatGerberCoord(c.xMm - hw)}Y${formatGerberCoord(c.yMm - hh)}D02*\n`;
    gbo += `G01X${formatGerberCoord(c.xMm + hw)}Y${formatGerberCoord(c.yMm - hh)}D01*\n`;
    gbo += `G01X${formatGerberCoord(c.xMm + hw)}Y${formatGerberCoord(c.yMm + hh)}D01*\n`;
    gbo += `G01X${formatGerberCoord(c.xMm - hw)}Y${formatGerberCoord(c.yMm + hh)}D01*\n`;
    gbo += `G01X${formatGerberCoord(c.xMm - hw)}Y${formatGerberCoord(c.yMm - hh)}D01*\n`;
  }
  gbo += "M02*\n";

  // 7. Top Solder Mask (F.Mask / GTS)
  let gts = gerberHeader("Top Solder Mask Layer");
  gts += `%ADD20R,1.8000X1.8000*%\n%ADD21C,1.8000*%\n`;
  for (const c of pcbComponents) {
    const fp = c.footprint || getFootprintForComponent(c);
    for (const p of fp.pads) {
      if (p.layer === "bottom") continue;
      const apt = p.shape === "rect" ? "D20" : "D21";
      gts += `${apt}*\n`;
      gts += `G00X${formatGerberCoord(c.xMm + p.x)}Y${formatGerberCoord(c.yMm + p.y)}D03*\n`;
    }
  }
  gts += "M02*\n";

  // 8. Bottom Solder Mask (B.Mask / GBS)
  let gbs = gerberHeader("Bottom Solder Mask Layer");
  gbs += `%ADD20R,1.8000X1.8000*%\n%ADD21C,1.8000*%\n`;
  for (const c of pcbComponents) {
    const fp = c.footprint || getFootprintForComponent(c);
    for (const p of fp.pads) {
      if (p.layer === "top") continue;
      const apt = p.shape === "rect" ? "D20" : "D21";
      gbs += `${apt}*\n`;
      gbs += `G00X${formatGerberCoord(c.xMm + p.x)}Y${formatGerberCoord(c.yMm + p.y)}D03*\n`;
    }
  }
  gbs += "M02*\n";

  return {
    "Edge_Cuts.gko": gko,
    "Top_Copper.gtl": gtl,
    "Bottom_Copper.gbl": gbl,
    "Top_Silkscreen.gto": gto,
    "Bottom_Silkscreen.gbo": gbo,
    "Top_Soldermask.gts": gts,
    "Bottom_Soldermask.gbs": gbs,
    "Drill.drl": drl
  };
}

function formatGerberCoord(mm) {
  return Math.round(mm * 10000);
}

function formatDrillCoord(mm) {
  return Number(mm).toFixed(3);
}

// ── EasyEDA Source JSON Serializer ─────────────────────────────────────────────
export function exportToEasyEDAJson(board, pcbComponents, copperTraces, vias = []) {
  const shapes = [];

  const w = board.widthMm || 100;
  const h = board.heightMm || 80;
  shapes.push(`TRACK~0.25~10~none~none~0,0 ${w},0 ${w},${h} 0,${h} 0,0~none`);

  for (const t of copperTraces) {
    const layerId = t.layer === "bottom" ? 2 : 1;
    shapes.push(`TRACK~${t.widthMm}~${layerId}~${t.netId || "none"}~none~${t.x1},${t.y1} ${t.x2},${t.y2}~none`);
  }

  for (const v of vias) {
    shapes.push(`VIA~${v.xMm}~${v.yMm}~${v.outerMm || 0.8}~none~${v.drillMm || 0.45}~none~none`);
  }

  for (const c of pcbComponents) {
    const fp = c.footprint || getFootprintForComponent(c);
    for (const p of fp.pads) {
      const px = c.xMm + p.x;
      const py = c.yMm + p.y;
      const shapeType = p.shape === "rect" ? "RECT" : "ELLIPSE";
      shapes.push(`PAD~${shapeType}~${px}~${py}~${p.sizeMm || 1.6}~${p.sizeMm || 1.6}~11~${p.name || ""}~${p.num || ""}~${p.drillMm || 0.9}~0~none~none`);
    }
  }

  return {
    head: {
      docType: "4",
      editorVersion: "6.5.40",
      c_para: {
        package: "Custom",
        BBox: { x: 0, y: 0, width: w, height: h }
      }
    },
    canvas: `BBox~0 0 ${w} ${h}~origin~0 0~grid~1.27mm`,
    shape: shapes
  };
}

// ── 1:1 Scale DIY Etching SVG Mask ────────────────────────────────────────────
export function generateDiyEtchingSvg(board, pcbComponents, copperTraces, layer = "bottom", inverted = false, vias = []) {
  const w = board.widthMm || 100;
  const h = board.heightMm || 80;

  const bgColor = inverted ? "#ffffff" : "#000000";
  const copperColor = inverted ? "#000000" : "#ffffff";

  let svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${bgColor}" />
  <g id="copper-traces" stroke="${copperColor}" stroke-linecap="round" stroke-linejoin="round">
`;

  // Draw traces
  for (const t of copperTraces.filter(tr => tr.layer === layer || layer === "all")) {
    svg += `    <line x1="${t.x1}" y1="${t.y1}" x2="${t.x2}" y2="${t.y2}" stroke-width="${t.widthMm}" />\n`;
  }

  // Draw pads and vias
  svg += `  </g>\n  <g id="pads" fill="${copperColor}">\n`;
  for (const c of pcbComponents) {
    const fp = c.footprint || getFootprintForComponent(c);
    for (const p of fp.pads) {
      if (layer !== "all" && p.layer && p.layer !== layer && !p.drillMm) continue;
      const px = c.xMm + p.x;
      const py = c.yMm + p.y;
      if (p.shape === "rect") {
        svg += `    <rect x="${px - (p.sizeMm || 1.6) / 2}" y="${py - (p.sizeMm || 1.6) / 2}" width="${p.sizeMm || 1.6}" height="${p.sizeMm || 1.6}" rx="0.1" />\n`;
      } else {
        svg += `    <circle cx="${px}" cy="${py}" r="${(p.sizeMm || 1.6) / 2}" />\n`;
      }
    }
  }

  // Draw via copper rings
  for (const v of vias) {
    svg += `    <circle cx="${v.xMm}" cy="${v.yMm}" r="${(v.outerMm || 0.8) / 2}" />\n`;
  }

  // Draw pad drill hole centers (drilling guide)
  svg += `  </g>\n  <g id="drill-holes" fill="${bgColor}">\n`;
  for (const c of pcbComponents) {
    const fp = c.footprint || getFootprintForComponent(c);
    for (const p of fp.pads) {
      if (p.drillMm) {
        const px = c.xMm + p.x;
        const py = c.yMm + p.y;
        svg += `    <circle cx="${px}" cy="${py}" r="${p.drillMm / 2}" />\n`;
      }
    }
  }

  // Draw via drill holes
  for (const v of vias) {
    svg += `    <circle cx="${v.xMm}" cy="${v.yMm}" r="${(v.drillMm || 0.45) / 2}" />\n`;
  }

  svg += `  </g>\n</svg>`;
  return svg;
}

// ── PCB 2-Layer Auto-Router Engine (A* Maze & 45° Smooth Routing) ─────────────
/**
 * Professional 2-Layer Auto-Router
 * 
 * Automatically resolves remaining unrouted ratsnest connections.
 * Uses 2-layer orthogonal routing with 45° corner smoothing and automatic
 * via insertion when crossing obstacles.
 * 
 * @param {Object} board - { widthMm, heightMm }
 * @param {Array} pcbComponents - Placed footprints
 * @param {Array} wires - Schematic connections
 * @param {Array} existingTraces - Current copper traces
 * @param {Array} existingVias - Current through-hole vias
 * @param {Object} options - { traceWidthMm, gridStepMm, clearanceMm }
 * @returns {Object} - { newTraces, newVias, routedCount, totalUnrouted }
 */

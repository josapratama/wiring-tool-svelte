import { MM_TO_PX, PX_TO_MM, getFootprintForComponent, mm2px, px2mm } from "./footprints.js";
import { buildPcbNetlist, getCompPadAliases } from "./netlist.js";

export function generateEnclosureStl(board, options = {}) {
  const bw = board?.widthMm || 100;
  const bh = board?.heightMm || 80;
  const wall = options.wallThickness || 2.0;
  const floor = options.floorThickness || 2.0;
  const depth = options.depthMm || 22.0;
  const clearance = options.clearance || 0.8;
  const standoffH = options.standoffHeight || 5.0;

  const totalW = bw + (wall + clearance) * 2;
  const totalH = bh + (wall + clearance) * 2;

  const facets = [];

  function addQuad(p1, p2, p3, p4, nx = 0, ny = 0, nz = 0) {
    facets.push({ p1, p2, p3, nx, ny, nz });
    facets.push({ p1: p1, p2: p3, p3: p4, nx, ny, nz });
  }

  function addBox(x, y, z, w, h, d) {
    // Bottom
    addQuad([x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z], 0, 0, -1);
    // Top
    addQuad([x, y, z + d], [x, y + h, z + d], [x + w, y + h, z + d], [x + w, y, z + d], 0, 0, 1);
    // Front
    addQuad([x, y, z], [x, y, z + d], [x + w, y, z + d], [x + w, y, z], 0, -1, 0);
    // Back
    addQuad([x, y + h, z], [x + w, y + h, z], [x + w, y + h, z + d], [x, y + h, z + d], 0, 1, 0);
    // Left
    addQuad([x, y, z], [x, y + h, z], [x, y + h, z + d], [x, y, z + d], -1, 0, 0);
    // Right
    addQuad([x + w, y, z], [x + w, y, z + d], [x + w, y + h, z + d], [x + w, y + h, z], 1, 0, 0);
  }

  // 1. Base Floor
  addBox(0, 0, 0, totalW, totalH, floor);

  // 2. Outer Walls
  // Left wall
  addBox(0, 0, floor, wall, totalH, depth);
  // Right wall
  addBox(totalW - wall, 0, floor, wall, totalH, depth);
  // Front wall (with USB port cutout in center-left)
  const usbW = 14;
  const usbH = 8;
  const usbX = 18;
  addBox(wall, 0, floor, usbX - wall, wall, depth);
  addBox(usbX, 0, floor + usbH, usbW, wall, depth - usbH);
  addBox(usbX + usbW, 0, floor, totalW - wall - (usbX + usbW), wall, depth);
  // Back wall
  addBox(wall, totalH - wall, floor, totalW - wall * 2, wall, depth);

  // 3. Standoff Posts for 4 M3 corner mounting screws
  const postSize = 6.0;
  const postMargin = 4.0;
  const posts = [
    [wall + clearance + postMargin, wall + clearance + postMargin],
    [totalW - wall - clearance - postMargin - postSize, wall + clearance + postMargin],
    [wall + clearance + postMargin, totalH - wall - clearance - postMargin - postSize],
    [totalW - wall - clearance - postMargin - postSize, totalH - wall - clearance - postMargin - postSize]
  ];

  posts.forEach(([px, py]) => {
    addBox(px, py, floor, postSize, postSize, standoffH);
  });

  // Construct ASCII STL output
  let stl = 'solid circuit_craft_enclosure\r\n';
  facets.forEach(f => {
    stl += `  facet normal ${f.nx} ${f.ny} ${f.nz}\r\n`;
    stl += '    outer loop\r\n';
    stl += `      vertex ${f.p1[0].toFixed(3)} ${f.p1[1].toFixed(3)} ${f.p1[2].toFixed(3)}\r\n`;
    stl += `      vertex ${f.p2[0].toFixed(3)} ${f.p2[1].toFixed(3)} ${f.p2[2].toFixed(3)}\r\n`;
    stl += `      vertex ${f.p3[0].toFixed(3)} ${f.p3[1].toFixed(3)} ${f.p3[2].toFixed(3)}\r\n`;
    stl += '    endloop\r\n';
    stl += '  endfacet\r\n';
  });
  stl += 'endsolid circuit_craft_enclosure\r\n';

  return stl;
}

/**
 * Generates an official KiCad v6/v7/v8 S-Expression PCB file (.kicad_pcb).
 * Directly importable into KiCad PCB Editor.
 */
export function exportToKiCadPcb(board, pcbComponents = [], copperTraces = [], vias = [], boardConfig = {}) {
  const widthMm = Number(board?.widthMm || 100);
  const heightMm = Number(board?.heightMm || 80);
  const now = Math.floor(Date.now() / 1000);

  // 1. Build distinct net mapping from wires / traces
  const netMap = new Map();
  netMap.set("", 0);
  let netCounter = 1;

  for (const t of copperTraces) {
    if (t.netId && !netMap.has(t.netId)) {
      netMap.set(t.netId, netCounter++);
    }
  }

  let kicad = `(kicad_pcb (version 20211014) (generator "CircuitCraft EDA")

  (general
    (thickness 1.6)
  )

  (paper "A4")

  (layers
    (0 "F.Cu" signal)
    (31 "B.Cu" signal)
    (34 "B.Paste" user)
    (35 "F.Paste" user)
    (36 "B.SilkS" user "B.Silkscreen")
    (37 "F.SilkS" user "F.Silkscreen")
    (38 "B.Mask" user "B.Soldermask")
    (39 "F.Mask" user "F.Soldermask")
    (44 "Edge.Cuts" user)
    (46 "B.CrtYd" user "B.Courtyard")
    (47 "F.CrtYd" user "F.Courtyard")
  )

  (setup
    (pad_to_mask_clearance 0.1)
    (pcbplotparams
      (layerselection 0x00010fc_ffffffff)
      (plot_on_all_layers_selection 0x0000000_00000000)
      (usegerberextensions true)
      (usegerberattributes true)
    )
  )
`;

  // Netlist definitions
  for (const [netName, netIdx] of netMap.entries()) {
    kicad += `  (net ${netIdx} "${netName}")\n`;
  }
  kicad += '\n';

  // Board outline (Edge.Cuts)
  const r = boardConfig?.cornerRadiusMm || 0;
  if (r > 0) {
    kicad += `  (gr_line (start ${r} 0) (end ${widthMm - r} 0) (layer "Edge.Cuts") (width 0.15))\n`;
    kicad += `  (gr_line (start ${widthMm} ${r}) (end ${widthMm} ${heightMm - r}) (layer "Edge.Cuts") (width 0.15))\n`;
    kicad += `  (gr_line (start ${widthMm - r} ${heightMm}) (end ${r} ${heightMm}) (layer "Edge.Cuts") (width 0.15))\n`;
    kicad += `  (gr_line (start 0 ${heightMm - r}) (end 0 ${r}) (layer "Edge.Cuts") (width 0.15))\n`;
  } else {
    kicad += `  (gr_line (start 0 0) (end ${widthMm} 0) (layer "Edge.Cuts") (width 0.15))\n`;
    kicad += `  (gr_line (start ${widthMm} 0) (end ${widthMm} ${heightMm}) (layer "Edge.Cuts") (width 0.15))\n`;
    kicad += `  (gr_line (start ${widthMm} ${heightMm}) (end 0 ${heightMm}) (layer "Edge.Cuts") (width 0.15))\n`;
    kicad += `  (gr_line (start 0 ${heightMm}) (end 0 0) (layer "Edge.Cuts") (width 0.15))\n`;
  }

  // Footprints placement
  for (const c of pcbComponents) {
    const fp = c.footprint || getFootprintForComponent(c);
    const rot = c.rotation || 0;
    const ref = c.label || c.id || "U";
    const val = c.name || fp.package || "PART";
    const compId = c.instanceId || `comp_${Math.random().toString(36).substr(2, 6)}`;

    kicad += `\n  (footprint "${fp.package || 'Custom_Footprint'}" (layer "F.Cu")\n`;
    kicad += `    (tstamp "${compId}")\n`;
    kicad += `    (at ${c.xMm.toFixed(3)} ${c.yMm.toFixed(3)} ${rot})\n`;
    kicad += `    (property "Reference" "${ref}" (at 0 -${((fp.heightMm || 10) / 2 + 2).toFixed(2)} 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))\n`;
    kicad += `    (property "Value" "${val}" (at 0 ${((fp.heightMm || 10) / 2 + 2).toFixed(2)} 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))\n`;

    const halfW = (fp.widthMm || 10) / 2;
    const halfH = (fp.heightMm || 10) / 2;
    kicad += `    (fp_rect (start -${halfW.toFixed(2)} -${halfH.toFixed(2)}) (end ${halfW.toFixed(2)} ${halfH.toFixed(2)}) (layer "F.SilkS") (width 0.15))\n`;

    if (fp.pads && Array.isArray(fp.pads)) {
      fp.pads.forEach((p, pIdx) => {
        const padNum = p.num || String(pIdx + 1);
        const padShape = p.shape === 'rect' ? 'rect' : 'circle';
        const pSize = p.sizeMm || 1.8;
        const pDrill = p.drillMm || 1.0;
        const pNetName = p.netId || "";
        const pNetIdx = netMap.get(pNetName) || 0;

        kicad += `    (pad "${padNum}" thru_hole ${padShape} (at ${p.x.toFixed(3)} ${p.y.toFixed(3)}) (size ${pSize} ${pSize}) (drill ${pDrill}) (layers *.Cu *.Mask) (net ${pNetIdx} "${pNetName}"))\n`;
      });
    }

    kicad += `  )\n`;
  }

  // Copper Traces (Segments)
  kicad += '\n  ;; Copper Traces\n';
  copperTraces.forEach((t, idx) => {
    const layer = t.layer === 'bottom' ? 'B.Cu' : 'F.Cu';
    const width = t.widthMm || 0.4;
    const netIdx = netMap.get(t.netId || "") || 0;
    kicad += `  (segment (start ${t.x1Mm.toFixed(3)} ${t.y1Mm.toFixed(3)}) (end ${t.x2Mm.toFixed(3)} ${t.y2Mm.toFixed(3)}) (width ${width}) (layer "${layer}") (net ${netIdx}) (tstamp "trace_${idx}_${now}"))\n`;
  });

  // Vias
  kicad += '\n  ;; Through-Hole Vias\n';
  vias.forEach((v, idx) => {
    const size = v.outerMm || 0.8;
    const drill = v.drillMm || 0.45;
    const netIdx = netMap.get(v.netId || "") || 0;
    kicad += `  (via (at ${v.xMm.toFixed(3)} ${v.yMm.toFixed(3)}) (size ${size}) (drill ${drill}) (layers "F.Cu" "B.Cu") (net ${netIdx}) (tstamp "via_${idx}_${now}"))\n`;
  });

  kicad += ')\n';
  return kicad;
}

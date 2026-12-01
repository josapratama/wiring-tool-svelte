import test from "node:test";
import assert from "node:assert/strict";
import {
  mm2px,
  px2mm,
  snapToPcbGrid,
  snapTo45Degrees,
  DisjointSet,
  getFootprintForComponent,
  buildPcbNetlist,
  runPcbDrcCheck,
  generateGerberRS274X,
  exportToKiCadPcb,
} from "../src/lib/engine/pcb-engine.js";
import { generatePinCode } from "../src/lib/engine/codegen.js";
import { runERC, calculatePowerBudget } from "../src/lib/engine/erc.js";
import { routeWire, snap } from "../src/lib/engine/geometry.js";
import { matchComponentSemantic } from "../src/lib/data/search-semantic.js";
import { CATEGORIES } from "../src/lib/data/components-db.js";
import { TEMPLATES } from "../src/lib/store/templates.js";
import { buildFabricationZipBundle } from "../src/lib/services/export-service.js";
import { validateDiagramJson } from "../src/lib/store/diagram.js";

test("pcb-engine unit conversions, grid snapping, and DisjointSet", () => {
  const px = mm2px(10);
  assert.ok(Math.abs(px2mm(px) - 10) < 1e-6);
  assert.equal(snapToPcbGrid(2.6, 1.27), 2.54);

  const snapped = snapTo45Degrees(0, 0, 100, 3);
  assert.equal(snapped.x, 100);
  assert.equal(snapped.y, 0);

  const ds = new DisjointSet();
  ds.union("A", "B");
  ds.union("B", "C");
  assert.equal(ds.find("A"), ds.find("C"));
  assert.notEqual(ds.find("A"), ds.find("D"));
});

test("pcb-engine footprint, netlist, DRC, Gerber, and KiCad export", () => {
  const comps = [
    { id: "c1", type: "resistor", label: "R1", x: 10, y: 10 },
    { id: "c2", type: "led", label: "D1", x: 40, y: 10 },
  ];
  const wires = [
    { id: "w1", from: { compId: "c1", pinId: "2" }, to: { compId: "c2", pinId: "anode" } },
  ];

  const fp1 = getFootprintForComponent(comps[0]);
  assert.ok(fp1.pads.length >= 2);

  const netlist = buildPcbNetlist(comps, wires);
  assert.equal(netlist.totalNets, 1);
  assert.ok(netlist.pinToNetMap instanceof Map);

  const board = { widthMm: 100, heightMm: 80 };
  const pcbComps = comps.map((c, idx) => ({ ...c, xMm: 20 + idx * 25, yMm: 25, rotation: 0 }));
  const drc = runPcbDrcCheck(board, pcbComps, [], [], wires);
  assert.equal(typeof drc, "object");
  assert.ok(drc !== null);

  const gerber = generateGerberRS274X(board, pcbComps, [], []);
  assert.equal(typeof gerber, "object");
  assert.ok(gerber !== null && Object.keys(gerber).length > 0);

  const kicad = exportToKiCadPcb(board, pcbComps, [], [], board);
  assert.match(kicad, /\(kicad_pcb/);
});

test("codegen generates valid Arduino pin definitions", () => {
  const code = generatePinCode([{ id: "u1", type: "esp32", label: "ESP32" }], []);
  assert.equal(typeof code, "object");
  assert.ok(code !== null && Object.keys(code).length > 0);
});

test("erc, geometry, semantic search, components-db, and templates work", () => {
  const erc = runERC([{ id: "u1", type: "esp32", label: "ESP32" }], []);
  assert.equal(typeof erc, "object");
  assert.ok(erc !== null);

  const budget = calculatePowerBudget([{ id: "u1", type: "esp32" }, { id: "d1", type: "led" }]);
  assert.equal(typeof budget, "object");

  assert.equal(snap(23, 20), 20);
  const routed = routeWire({ x: 0, y: 0 }, { x: 100, y: 80 }, 0, "direct");
  assert.ok(Array.isArray(routed.pts) && routed.pts.length >= 2);
  assert.ok(typeof routed.d === "string" && routed.d.startsWith("M "));

  assert.ok(CATEGORIES.length >= 8);
  assert.ok(Object.keys(TEMPLATES).length >= 2);
  assert.ok(matchComponentSemantic({ id: "esp32", name: "ESP32 DevKit", desc: "WiFi MCU" }, "esp32"));
});

test("buildFabricationZipBundle packages Gerber, CPL, and BOM CSV", async () => {
  const zip = await buildFabricationZipBundle({
    projectName: "TestBoard",
    board: { widthMm: 80, heightMm: 60 },
    pcbComponents: [{ id: "c1", type: "resistor", label: "R1", xMm: 20, yMm: 20, rotation: 0 }],
  });
  const files = Object.keys(zip.files);
  assert.ok(files.some((f) => f.startsWith("Gerber/")));
  assert.ok(files.includes("JLCPCB_PickAndPlace_CPL.csv"));
  assert.ok(files.includes("JLCPCB_BOM.csv"));
  assert.ok(files.includes("README.txt"));
});

test("validateDiagramJson accepts valid projects and rejects malformed ones", () => {
  assert.equal(validateDiagramJson({ components: [], wires: [] }).valid, true);
  assert.equal(validateDiagramJson(null).valid, false);
  assert.equal(validateDiagramJson({ components: "bad", wires: [] }).valid, false);
});

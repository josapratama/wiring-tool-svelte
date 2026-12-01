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

import { get } from "svelte/store";
import { findCompDef } from "$lib/data/components-db.js";
import { MCU_PINS } from "$lib/data/mcu-pins.js";
import {
  components, wires, labels, selection, multiSelection,
  copperTraces, pcbVias, pcbBoardConfig, sheetConfig,
  highlightedWireIds, activeHighlightedNet, autoSaveStatus,
  pushHistory, clearHistoryStack, attach, strip, uid, addWire,
} from "./stores.js";
import { sheets, activeSheetId, getAllSheetsSnapshot, getAllSheetsMerged, resetSheets } from "./sheets.js";

export function clearDiagram() {
  pushHistory();
  components.set([]);
  wires.set([]);
  labels.set([]);
  resetSheets();
  selection.set(null);
  multiSelection.set([]);
}

export function validateDiagramJson(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { valid: false, error: "Format file proyek harus berupa objek JSON." };
  }
  if (data.components !== undefined && !Array.isArray(data.components)) {
    return { valid: false, error: "Properti 'components' harus berupa array." };
  }
  if (data.wires !== undefined && !Array.isArray(data.wires)) {
    return { valid: false, error: "Properti 'wires' harus berupa array." };
  }
  return { valid: true };
}

export function loadDiagram(data) {
  const check = validateDiagramJson(data);
  if (!check.valid) {
    throw new Error(check.error);
  }
  // BUG FIX #4: reset history on load, don't push to it
  clearHistoryStack();
  if (Array.isArray(data.sheets) && data.sheets.length > 0) {
    const targetId = data.activeSheetId && data.sheets.some((s) => s.id === data.activeSheetId)
      ? data.activeSheetId
      : data.sheets[0].id;
    sheets.set(data.sheets);
    activeSheetId.set(targetId);
    const active = data.sheets.find((s) => s.id === targetId) || data.sheets[0];
    components.set((active.components ?? []).map(attach));
    wires.set(active.wires ?? []);
    labels.set(active.labels ?? []);
  } else {
    const comps = data.components ?? [];
    const ws = data.wires ?? [];
    const ls = data.labels ?? [];
    resetSheets(comps, ws, ls);
    components.set(comps.map(attach));
    wires.set(ws);
    labels.set(ls);
  }
  if (data.copperTraces) copperTraces.set(data.copperTraces);
  if (data.pcbVias || data.vias) pcbVias.set(data.pcbVias ?? data.vias ?? []);
  if (data.pcbBoardConfig) pcbBoardConfig.set(data.pcbBoardConfig);
  selection.set(null);
  multiSelection.set([]);
}

export function getDiagram() {
  const { sheets: allSheets, activeSheetId: curSheetId } = getAllSheetsSnapshot();
  return {
    version: "2.1",
    components: get(components).map(strip),
    wires: get(wires),
    labels: get(labels),
    sheets: allSheets,
    activeSheetId: curSheetId,
    copperTraces: get(copperTraces),
    pcbVias: get(pcbVias),
    pcbBoardConfig: get(pcbBoardConfig),
  };
}

// ── Feature #9: Auto-save to localStorage ─────────────────
const LS_KEY = "wiretool_autosave";
let _autoSaveTimer = null;
// BUG FIX #B2: prevent auto-save from firing before restore prompt
let _initialized = false;

function scheduleAutoSave() {
  if (!_initialized) return;
  autoSaveStatus.set("saving");
  clearTimeout(_autoSaveTimer);
  _autoSaveTimer = setTimeout(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(getDiagram()));
      autoSaveStatus.set("saved");
    } catch (_) {}
  }, 1500);
}

export function initAutoSave() {
  _initialized = true;
}

/** Subscribe all stores to trigger auto-save on change */
components.subscribe(scheduleAutoSave);
wires.subscribe(scheduleAutoSave);
labels.subscribe(scheduleAutoSave);
copperTraces.subscribe(scheduleAutoSave);
pcbVias.subscribe(scheduleAutoSave);
pcbBoardConfig.subscribe(scheduleAutoSave);

export function getAutoSave() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function clearAutoSave() {
  localStorage.removeItem(LS_KEY);
}

// ── Feature #2: Connected wire IDs for a component ────────
export function getConnectedWireIds(instanceId) {
  return get(wires)
    .filter((w) => w.fromComp === instanceId || w.toComp === instanceId)
    .map((w) => w.id);
}

// ── Feature #5: Used pin IDs for a component ──────────────
export function getUsedPins(instanceId) {
  const result = new Set();
  get(wires).forEach((w) => {
    if (w.fromComp === instanceId) result.add(w.fromPin);
    if (w.toComp === instanceId) result.add(w.toPin);
  });
  return result;
}

// ── Feature #F1: Export Netlist ───────────────────────────
/**
 * Returns an array of net objects describing each wire connection:
 * { netId, label, from: {compLabel, compId, pinId}, to: {compLabel, compId, pinId}, color }
 */
export function getNetlist({ merged = false } = {}) {
  const src = merged ? getAllSheetsMerged() : { components: get(components), wires: get(wires) };
  const cs = src.components;
  const ws = src.wires;
  const compMap = Object.fromEntries(cs.map((c) => [c.instanceId, c]));
  return ws.map((w, i) => {
    const fc = compMap[w.fromComp];
    const tc = compMap[w.toComp];
    return {
      netId: i + 1,
      label: w.label || `Net${i + 1}`,
      color: w.color ?? "#4f9cf9",
      from: {
        compLabel: fc?.label ?? w.fromComp,
        compId: w.fromComp,
        pinId: w.fromPin,
      },
      to: {
        compLabel: tc?.label ?? w.toComp,
        compId: w.toComp,
        pinId: w.toPin,
      },
    };
  });
}

// ── Feature #F2: Export BOM ───────────────────────────────
/**
 * Returns an array of BOM rows: { qty, id, label, theme, notes, props }
 * Identical component IDs are grouped; instances listed separately.
 */
export function getBOM() {
  const cs = get(components);
  const grouped = {};
  cs.forEach((c) => {
    const key = c.id;
    if (!grouped[key]) {
      grouped[key] = { id: c.id, theme: c.theme ?? "passive", instances: [] };
    }
    grouped[key].instances.push({
      label: c.label,
      instanceId: c.instanceId,
      notes: c.notes ?? "",
      props: c.props ?? {},
    });
  });
  return Object.values(grouped).map((g) => ({
    qty: g.instances.length,
    id: g.id,
    theme: g.theme,
    instances: g.instances,
  }));
}

// ── Feature: EasyEDA Net Highlighting & Discovered Nets ─────────
export function setHighlightedNet(netName, wireIds = []) {
  activeHighlightedNet.set(netName);
  highlightedWireIds.set(new Set(wireIds));
}

export function clearHighlightedNet() {
  activeHighlightedNet.set(null);
  highlightedWireIds.set(new Set());
}

export function getDiscoveredNets() {
  const cs = get(components);
  const ws = get(wires);
  const compMap = Object.fromEntries(cs.map((c) => [c.instanceId, c]));

  const netsMap = new Map();

  ws.forEach((w, idx) => {
    const fc = compMap[w.fromComp];
    const tc = compMap[w.toComp];

    // Net Unification: match Net Ports or shared labels
    let netName = w.label?.trim();
    if (!netName) {
      if (fc?.id === "gnd-flag" || tc?.id === "gnd-flag") netName = "GND";
      else if (fc?.id === "vcc-flag" || tc?.id === "vcc-flag") netName = "+5V";
      else if (fc?.id === "v33-flag" || tc?.id === "v33-flag") netName = "+3.3V";
      else if (fc?.id === "v12-flag" || tc?.id === "v12-flag") netName = "+12V";
      else netName = `Net${idx + 1}`;
    }

    const netColor =
      w.color ||
      (netName === "GND"
        ? "#64748b"
        : netName === "+5V"
        ? "#ef4444"
        : netName === "+3.3V"
        ? "#f59e0b"
        : netName === "+12V"
        ? "#dc2626"
        : "#4f9cf9");

    if (!netsMap.has(netName)) {
      netsMap.set(netName, {
        name: netName,
        color: netColor,
        wireIds: [],
        pins: new Set(),
        connections: [],
      });
    }

    const net = netsMap.get(netName);
    net.wireIds.push(w.id);
    if (fc) {
      net.pins.add(`${fc.label || fc.id}:${w.fromPin}`);
    }
    if (tc) {
      net.pins.add(`${tc.label || tc.id}:${w.toPin}`);
    }
    net.connections.push({
      wireId: w.id,
      from: fc?.label ?? w.fromComp,
      fromPin: w.fromPin,
      to: tc?.label ?? w.toComp,
      toPin: w.toPin,
      color: w.color || "#4f9cf9",
    });
  });

  return Array.from(netsMap.values()).map((n) => ({
    ...n,
    pinCount: n.pins.size,
    pinList: Array.from(n.pins),
  }));
}

// ── Smart Bus Auto-Connect (I2C, SPI, UART, Power) ───────────
export function autoConnectBus(targetCompId) {
  const cs = get(components);
  const target = cs.find((c) => c.instanceId === targetCompId);
  if (!target) return { success: false, message: "Komponen tidak ditemukan." };
  if (target.isMCU) return { success: false, message: "Pilih komponen modul atau sensor (bukan mikrokontroler)." };

  // Find primary MCU in diagram
  const mcu = cs.find(
    (c) =>
      c.isMCU ||
      ["esp32-devkit", "esp32s3-devkit", "arduino-uno", "arduino-nano", "arduino-mega", "rpi-pico"].includes(c.id)
  );
  if (!mcu) {
    return {
      success: false,
      message: "Tidak ditemukan mikrokontroler (ESP32, Arduino, Pico) di kanvas. Pasang MCU terlebih dahulu.",
    };
  }

  const existingWires = get(wires);
  const targetPins = target.pins ?? [];
  if (!targetPins.length) {
    return { success: false, message: "Komponen ini tidak memiliki pin yang terdaftar." };
  }

  const mcuPins = mcu.isMCU && MCU_PINS[mcu.id]
    ? [...(MCU_PINS[mcu.id].left ?? []), ...(MCU_PINS[mcu.id].right ?? [])]
    : mcu.pins ?? [];

  const isPinConnected = (pinId) =>
    existingWires.some(
      (w) =>
        (w.fromComp === target.instanceId && w.fromPin === pinId) ||
        (w.toComp === target.instanceId && w.toPin === pinId)
    );

  let connectedCount = 0;
  pushHistory();

  const findMcuPin = (matcher) => mcuPins.find(matcher);

  targetPins.forEach((p) => {
    if (isPinConnected(p.id)) return;
    const pName = (p.label || p.id || "").toLowerCase();

    // 1. Ground Matcher
    if (/gnd|vss|ground|0v|\b-\b/i.test(pName)) {
      const mcuGnd = findMcuPin((mp) => mp.type === "gnd" || /gnd/i.test(mp.label || mp.id));
      if (mcuGnd) {
        addWire({
          fromComp: target.instanceId,
          fromPin: p.id,
          toComp: mcu.instanceId,
          toPin: mcuGnd.id,
          color: "#1f2937",
          routingMode: "orthogonal",
        });
        connectedCount++;
        return;
      }
    }

    // 2. VCC / Power Matcher
    if (/vcc|vdd|3v3|3\.3v|5v|power|\b\+\b/i.test(pName)) {
      let mcuVcc = null;
      if (/3v3|3\.3v/i.test(pName) || /esp32|pico/i.test(mcu.id)) {
        mcuVcc = findMcuPin((mp) => /3v3|3\.3v/i.test(mp.label || mp.id) || (mp.type === "power" && mp.num === "3V3"));
      }
      if (!mcuVcc) {
        mcuVcc = findMcuPin((mp) => mp.type === "power" || /5v|vcc|vin/i.test(mp.label || mp.id));
      }
      if (mcuVcc) {
        addWire({
          fromComp: target.instanceId,
          fromPin: p.id,
          toComp: mcu.instanceId,
          toPin: mcuVcc.id,
          color: "#ef4444",
          routingMode: "orthogonal",
        });
        connectedCount++;
        return;
      }
    }

    // 3. I2C SDA
    if (/sda|sdat|data/i.test(pName)) {
      let mcuSda = findMcuPin(
        (mp) =>
          mp.type === "i2c" &&
          (/sda/i.test(mp.label || mp.id) || /g21|g8|a4/i.test(mp.id))
      );
      if (!mcuSda) {
        mcuSda = findMcuPin((mp) => /sda/i.test(mp.label || mp.id));
      }
      if (mcuSda) {
        addWire({
          fromComp: target.instanceId,
          fromPin: p.id,
          toComp: mcu.instanceId,
          toPin: mcuSda.id,
          color: "#3b82f6",
          routingMode: "orthogonal",
        });
        connectedCount++;
        return;
      }
    }

    // 4. I2C SCL
    if (/scl|sclk|clk|clock/i.test(pName)) {
      let mcuScl = findMcuPin(
        (mp) =>
          mp.type === "i2c" &&
          (/scl/i.test(mp.label || mp.id) || /g22|g9|a5/i.test(mp.id))
      );
      if (!mcuScl) {
        mcuScl = findMcuPin((mp) => /scl/i.test(mp.label || mp.id));
      }
      if (mcuScl) {
        addWire({
          fromComp: target.instanceId,
          fromPin: p.id,
          toComp: mcu.instanceId,
          toPin: mcuScl.id,
          color: "#eab308",
          routingMode: "orthogonal",
        });
        connectedCount++;
        return;
      }
    }

    // 5. UART TX (Module TX -> MCU RX)
    if (/tx|txd/i.test(pName)) {
      const mcuRx = findMcuPin((mp) => mp.type === "uart" && /rx/i.test(mp.label || mp.id));
      if (mcuRx) {
        addWire({
          fromComp: target.instanceId,
          fromPin: p.id,
          toComp: mcu.instanceId,
          toPin: mcuRx.id,
          color: "#10b981",
          routingMode: "orthogonal",
        });
        connectedCount++;
        return;
      }
    }

    // 6. UART RX (Module RX -> MCU TX)
    if (/rx|rxd/i.test(pName)) {
      const mcuTx = findMcuPin((mp) => mp.type === "uart" && /tx/i.test(mp.label || mp.id));
      if (mcuTx) {
        addWire({
          fromComp: target.instanceId,
          fromPin: p.id,
          toComp: mcu.instanceId,
          toPin: mcuTx.id,
          color: "#14b8a6",
          routingMode: "orthogonal",
        });
        connectedCount++;
        return;
      }
    }
  });

  if (connectedCount === 0) {
    return {
      success: false,
      message: "Semua pin sudah terhubung atau tidak ditemukan pin bus yang cocok.",
    };
  }

  return {
    success: true,
    count: connectedCount,
    mcuName: mcu.label || mcu.name || mcu.id,
    targetName: target.label || target.name || target.id,
  };
}

// ── Multi-Voltage Power Rail Color Coder ──────────────────────
export function autoColorPowerRails() {
  pushHistory();
  let updatedCount = 0;

  wires.update((ws) =>
    ws.map((w) => {
      const p1 = (w.fromPin || "").toLowerCase();
      const p2 = (w.toPin || "").toLowerCase();

      let newColor = w.color;
      // 1. High voltage 12V/24V/VIN
      if (/12v|24v|vin/i.test(p1) || /12v|24v|vin/i.test(p2)) {
        newColor = "#8b5cf6"; // Purple
      }
      // 2. 5V / VCC / VBUS
      else if (/5v|vbus|vsys/i.test(p1) || /5v|vbus|vsys/i.test(p2)) {
        newColor = "#ef4444"; // Red
      }
      // 3. 3.3V / 3V3 / VDD
      else if (/3v3|3\.3v/i.test(p1) || /3v3|3\.3v/i.test(p2)) {
        newColor = "#f97316"; // Orange
      }
      // 4. Ground GND
      else if (/gnd|vss|ground|0v/i.test(p1) || /gnd|vss|ground|0v/i.test(p2)) {
        newColor = "#1f2937"; // Dark Charcoal
      }
      // 5. I2C SDA
      else if (/sda/i.test(p1) || /sda/i.test(p2) || p1 === "g21" || p2 === "g21" || p1 === "g8" || p2 === "g8") {
        newColor = "#3b82f6"; // Blue
      }
      // 6. I2C SCL
      else if (/scl/i.test(p1) || /scl/i.test(p2) || p1 === "g22" || p2 === "g22" || p1 === "g9" || p2 === "g9") {
        newColor = "#eab308"; // Yellow
      }

      if (newColor !== w.color) {
        updatedCount++;
        return { ...w, color: newColor };
      }
      return w;
    })
  );

  return updatedCount;
}

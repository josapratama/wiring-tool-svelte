import { writable, get } from "svelte/store";
import {
  components, wires, labels, selection, multiSelection,
  attach, strip, clearHistoryStack
} from "./stores.js";

export const sheets = writable([
  { id: "sheet-1", name: "Sheet 1 (Utama)", components: [], wires: [], labels: [] }
]);
export const activeSheetId = writable("sheet-1");

export function saveCurrentToActiveSheet() {
  const curId = get(activeSheetId);
  const curComps = get(components).map(strip);
  const curWires = get(wires);
  const curLabels = get(labels);
  sheets.update((list) =>
    list.map((s) =>
      s.id === curId
        ? { ...s, components: curComps, wires: curWires, labels: curLabels }
        : s
    )
  );
}

export function getAllSheetsSnapshot() {
  saveCurrentToActiveSheet();
  return {
    sheets: get(sheets),
    activeSheetId: get(activeSheetId)
  };
}

export function getAllSheetsMerged() {
  const { sheets: all } = getAllSheetsSnapshot();
  return {
    components: all.flatMap((s) => s.components ?? []),
    wires: all.flatMap((s) => s.wires ?? []),
    labels: all.flatMap((s) => s.labels ?? [])
  };
}

export function resetSheets(initialComps = [], initialWires = [], initialLabels = []) {
  sheets.set([
    {
      id: "sheet-1",
      name: "Sheet 1 (Utama)",
      components: initialComps.map(strip),
      wires: initialWires,
      labels: initialLabels
    }
  ]);
  activeSheetId.set("sheet-1");
}

export function switchSheet(targetId) {
  const curId = get(activeSheetId);
  if (curId === targetId) return;
  saveCurrentToActiveSheet();
  const target = get(sheets).find((s) => s.id === targetId);
  if (!target) return;
  activeSheetId.set(targetId);
  clearHistoryStack();
  components.set((target.components ?? []).map(attach));
  wires.set(target.wires ?? []);
  labels.set(target.labels ?? []);
  selection.set(null);
  multiSelection.set([]);
}

export function addSheet(name) {
  saveCurrentToActiveSheet();
  const list = get(sheets);
  const newId = `sheet-${Date.now()}`;
  const sheetName = name || `Sheet ${list.length + 1}`;
  sheets.set([...list, { id: newId, name: sheetName, components: [], wires: [], labels: [] }]);
  activeSheetId.set(newId);
  clearHistoryStack();
  components.set([]);
  wires.set([]);
  labels.set([]);
  selection.set(null);
  multiSelection.set([]);
  return newId;
}

export function renameSheet(id, newName) {
  const trimmed = String(newName ?? "").trim();
  if (!trimmed) return;
  sheets.update((list) => list.map((s) => (s.id === id ? { ...s, name: trimmed } : s)));
}

export function deleteSheet(id) {
  const list = get(sheets);
  if (list.length <= 1) return;
  const idx = list.findIndex((s) => s.id === id);
  if (idx === -1) return;
  const remaining = list.filter((s) => s.id !== id);
  if (get(activeSheetId) === id) {
    const next = remaining[Math.max(0, idx - 1)];
    activeSheetId.set(next.id);
    clearHistoryStack();
    components.set((next.components ?? []).map(attach));
    wires.set(next.wires ?? []);
    labels.set(next.labels ?? []);
    selection.set(null);
    multiSelection.set([]);
  }
  sheets.set(remaining);
}

export function findOffSheetTargetName(netLabel) {
  const targetName = String(netLabel ?? "").trim().toUpperCase();
  if (!targetName) return null;
  const curId = get(activeSheetId);
  for (const sh of get(sheets)) {
    if (sh.id === curId) continue;
    if ((sh.components ?? []).some((c) => c.id === "offsheet-port" && String(c.label ?? "").trim().toUpperCase() === targetName)) {
      return sh.name;
    }
  }
  return null;
}

export function jumpToOffSheetTarget(netLabel) {
  const targetName = String(netLabel ?? "").trim().toUpperCase();
  if (!targetName) return null;
  saveCurrentToActiveSheet();
  const curId = get(activeSheetId);
  const all = get(sheets);
  for (const sh of all) {
    if (sh.id === curId) continue;
    const match = (sh.components ?? []).find(
      (c) => c.id === "offsheet-port" && String(c.label ?? "").trim().toUpperCase() === targetName
    );
    if (match) {
      switchSheet(sh.id);
      return { sheetId: sh.id, sheetName: sh.name, compId: match.instanceId };
    }
  }
  return null;
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { get } from 'svelte/store'
import { computeProbeHover, computeHighlightedWires, computeRubberBandSelection, parseResistanceOhms } from '../src/lib/engine/canvas-probes.js'
import { findNearestE12, LED_PRESETS } from '../src/lib/engine/calc-helpers.js'
import { syncPcbComponentsList, generateProjectSilkscreenStamp } from '../src/lib/engine/pcb/sync-components.js'
import { pcbModalRequest, autoSaveStatus, sheets, activeSheetId, addSheet, switchSheet, renameSheet, deleteSheet, pushHistory, jumpToHistorySteps, clearHistoryStack, historyMeta, getDiagram, loadDiagram, getAllSheetsMerged, getNetlist, jumpToOffSheetTarget, findOffSheetTargetName, addComponent, alignComponents, distributeComponents, components } from '../src/lib/store/diagram.js'

test('computeProbeHover reports power rails, GND, and passive drop voltages', () => {
  const comps = [
    { instanceId: 'c1', id: 'vcc-flag', label: '+5V', x: 100, y: 100, width: 40, height: 40, pins: [{ id: 'p1', label: '5V', type: 'power', side: 'left', pos: 0.5 }] },
    { instanceId: 'c2', id: 'gnd-flag', label: 'GND', x: 300, y: 100, width: 40, height: 40, pins: [{ id: 'p1', label: 'GND', type: 'gnd', side: 'left', pos: 0.5 }] },
    { instanceId: 'c3', id: 'led-red', label: 'LED1', x: 500, y: 100, width: 40, height: 40, pins: [{ id: 'A', label: 'Anode', type: 'digital', side: 'left', pos: 0.5 }] },
  ]
  const wires = [{ id: 'w1', fromComp: 'c1', fromPin: 'p1', toComp: 'c3', toPin: 'A', label: 'LED_A' }]
  const evt = { clientX: 50, clientY: 60 }

  const vccProbe = computeProbeHover(evt, { x: 100, y: 140 }, comps, wires)
  assert.equal(vccProbe?.voltage, '+5.00 V')

  const gndProbe = computeProbeHover(evt, { x: 300, y: 140 }, comps, wires)
  assert.equal(gndProbe?.voltage, '0.00 V')

  const ledProbe = computeProbeHover(evt, { x: 500, y: 140 }, comps, wires)
  assert.equal(ledProbe?.voltage, '~2.10 V (Vf)')
  assert.match(ledProbe?.state ?? '', /CONDUCTING/)
})

test('computeHighlightedWires collects selection, net, and wireStart wires', () => {
  const ws = [
    { id: 'w1', fromComp: 'c1', fromPin: 'p1', toComp: 'c2', toPin: 'p1' },
    { id: 'w2', fromComp: 'c2', fromPin: 'p2', toComp: 'c3', toPin: 'p1' },
  ]
  const ids = computeHighlightedWires({
    ws,
    highlightedWireIdsStore: ['w0'],
    selection: { id: 'c1', type: 'component' },
    activeHighlightedNet: null,
    getDiscoveredNets: () => [],
    wireStart: null
  })
  assert.equal(ids.has('w0'), true)
  assert.equal(ids.has('w1'), true)
  assert.equal(ids.has('w2'), false)
})

test('computeRubberBandSelection selects enclosed components', () => {
  const comps = [
    { instanceId: 'c1', x: 10, y: 10, width: 40, height: 40, pins: [] },
    { instanceId: 'c2', x: 500, y: 500, width: 40, height: 40, pins: [] },
  ]
  const hits = computeRubberBandSelection({ x: 0, y: 0, w: 100, h: 100 }, comps, [])
  assert.deepEqual(hits, [{ id: 'c1', type: 'component' }])
})

test('pcbModalRequest and autoSaveStatus stores update cleanly', () => {
  pcbModalRequest.set('export')
  assert.equal(get(pcbModalRequest), 'export')
  pcbModalRequest.set(null)
  assert.equal(get(pcbModalRequest), null)

  autoSaveStatus.set('saving')
  assert.equal(get(autoSaveStatus), 'saving')
  autoSaveStatus.set('saved')
  assert.equal(get(autoSaveStatus), 'saved')
})

test('parseResistanceOhms parses ohm, k, and M suffixes', () => {
  assert.equal(parseResistanceOhms('220'), 220)
  assert.equal(parseResistanceOhms('4.7k'), 4700)
  assert.equal(parseResistanceOhms('1M'), 1000000)
})

test('history jump and multi-sheet switching work cleanly', () => {
  clearHistoryStack()
  pushHistory('Step 1')
  pushHistory('Step 2')
  assert.equal(get(historyMeta).undoCount, 2)
  jumpToHistorySteps(2)
  assert.equal(get(historyMeta).undoCount, 0)

  const initialId = get(activeSheetId)
  const s2 = addSheet('Power Stage')
  assert.equal(get(sheets).length, 2)
  assert.equal(get(activeSheetId), s2)
  renameSheet(s2, 'Power Supply')
  assert.equal(get(sheets).find(s => s.id === s2)?.name, 'Power Supply')
  switchSheet(initialId)
  assert.equal(get(activeSheetId), initialId)
  deleteSheet(s2)
  assert.equal(get(sheets).length, 1)
})

test('getDiagram and loadDiagram persist multi-sheet projects and merge netlists', () => {
  const s1 = get(activeSheetId)
  const s2 = addSheet('Sensor Stage')
  const saved = getDiagram()
  assert.equal(saved.sheets.length, 2)
  assert.equal(saved.activeSheetId, s2)

  loadDiagram(saved)
  assert.equal(get(sheets).length, 2)
  assert.equal(get(activeSheetId), s2)
  assert.equal(typeof getAllSheetsMerged, 'function')
  assert.ok(Array.isArray(getNetlist({ merged: true })))
  switchSheet(s1)
  deleteSheet(s2)
})

test('alignComponents and distributeComponents position selected components', () => {
  const c1 = addComponent({ id: 'resistor', label: 'R1', x: 100, y: 100, width: 40, height: 20, pins: [] })
  const c2 = addComponent({ id: 'resistor', label: 'R2', x: 200, y: 160, width: 40, height: 20, pins: [] })
  const c3 = addComponent({ id: 'resistor', label: 'R3', x: 400, y: 220, width: 40, height: 20, pins: [] })

  alignComponents([c1.instanceId, c2.instanceId, c3.instanceId], 'top')
  const aligned = get(components).filter(c => [c1.instanceId, c2.instanceId, c3.instanceId].includes(c.instanceId))
  assert.ok(aligned.every(c => c.y === 100))

  distributeComponents([c1.instanceId, c2.instanceId, c3.instanceId], 'h')
  const dist = get(components).filter(c => [c1.instanceId, c2.instanceId, c3.instanceId].includes(c.instanceId))
    .sort((a, b) => a.x - b.x)
  assert.equal(dist[1].x, 250)
})

test('findNearestE12 and syncPcbComponentsList work cleanly', () => {
  assert.equal(findNearestE12(205), 220)
  assert.equal(LED_PRESETS.red.vf, 1.9)
  const synced = syncPcbComponentsList({
    rawComps: [{ instanceId: 'c1', id: 'resistor' }],
    existingComponents: [],
    boardWidthMm: 100,
    getFootprintForComponent: () => ({ widthMm: 10, heightMm: 5 })
  })
  assert.equal(synced.length, 1)
  assert.equal(synced[0].xMm, 11)

  const stamp = generateProjectSilkscreenStamp('ESP32 Sensor', 'rev2')
  assert.match(stamp.text, /ESP32 Sensor · rev2/)
})

test('off-sheet portal jump switches to matching sheet', () => {
  const s1 = get(activeSheetId)
  addComponent({ id: 'offsheet-port', label: 'UART_TX', x: 50, y: 50, width: 90, height: 50, pins: [] })
  const s2 = addSheet('Target Sheet')
  addComponent({ id: 'offsheet-port', label: 'UART_TX', x: 80, y: 80, width: 90, height: 50, pins: [] })

  switchSheet(s1)
  assert.equal(findOffSheetTargetName('UART_TX'), 'Target Sheet')
  const hit = jumpToOffSheetTarget('UART_TX')
  assert.equal(hit?.sheetId, s2)
  assert.equal(get(activeSheetId), s2)

  switchSheet(s1)
  deleteSheet(s2)
})

test('alignComponents and distributeComponents position selected components', () => {
  const c1 = addComponent({ id: 'resistor', label: 'R1', x: 100, y: 100, width: 40, height: 20, pins: [] })
  const c2 = addComponent({ id: 'resistor', label: 'R2', x: 200, y: 160, width: 40, height: 20, pins: [] })
  const c3 = addComponent({ id: 'resistor', label: 'R3', x: 400, y: 220, width: 40, height: 20, pins: [] })

  alignComponents([c1.instanceId, c2.instanceId, c3.instanceId], 'top')
  const aligned = get(components).filter(c => [c1.instanceId, c2.instanceId, c3.instanceId].includes(c.instanceId))
  assert.ok(aligned.every(c => c.y === 100))

  distributeComponents([c1.instanceId, c2.instanceId, c3.instanceId], 'h')
  const dist = get(components).filter(c => [c1.instanceId, c2.instanceId, c3.instanceId].includes(c.instanceId))
    .sort((a, b) => a.x - b.x)
  assert.equal(dist[1].x, 250)
})

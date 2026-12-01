import { pinPos, nearestPin } from '$lib/engine/geometry.js'

export function computeRubberBandSelection(r, components, wires) {
  const hit = components.filter(c =>
    c.x < r.x + r.w && c.x + c.width > r.x &&
    c.y < r.y + r.h && c.y + c.height > r.y
  )
  const hitList = hit.map(c => ({ id: c.instanceId, type: 'component' }))
  const compMap = Object.fromEntries(components.map(c => [c.instanceId, c]))
  wires.forEach(w => {
    const c1 = compMap[w.fromComp]
    const c2 = compMap[w.toComp]
    if (c1 && c2) {
      const p1 = pinPos(c1)(w.fromPin)
      const p2 = pinPos(c2)(w.toPin)
      if (p1 && p2) {
        const mx = (p1.x + p2.x) / 2
        const my = (p1.y + p2.y) / 2
        if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) {
          hitList.push({ id: w.id, type: 'wire' })
        }
      }
    }
  })
  return hitList
}

function findCompPin(comp, pinId) {
  if (!comp) return null
  if (comp.pins) {
    const p = comp.pins.find(x => x.id === pinId)
    if (p) return p
  }
  const mcu = [...(comp.mcuPinsData?.left ?? []), ...(comp.mcuPinsData?.right ?? [])]
  return mcu.find(x => x.id === pinId) ?? { id: pinId, label: pinId, type: 'digital' }
}

export function computeProbeHover(e, w, components, wires = []) {
  const near = nearestPin(components, w.x, w.y, 22)
  if (!near) return null
  const pin = findCompPin(near.comp, near.pinId)
  if (!pin) return null
  const pinType = pin.type || 'digital'
  const pinLabel = pin.label || near.pinId
  const connected = wires.filter(
    wr => (wr.fromComp === near.comp?.instanceId && wr.fromPin === near.pinId) ||
          (wr.toComp === near.comp?.instanceId && wr.toPin === near.pinId)
  )
  const netNames = connected.map(wr => (wr.label || '').toUpperCase())
  const isResOrLed = /resistor|led/i.test(near.comp?.id || '')

  let vText = '3.30 V'
  let sType = 'Digital GPIO Bus'
  let sState = 'HIGH (Logic 1)'
  if (pinType === 'gnd' || pinLabel.toUpperCase() === 'GND' || netNames.some(n => n === 'GND')) {
    vText = '0.00 V'; sType = 'Ground Reference Rail'; sState = 'LOW (0V GND)'
  } else if (pinLabel.includes('12V') || near.comp?.id === 'v12-flag' || netNames.some(n => n.includes('12V'))) {
    vText = '+12.00 V'; sType = 'Main VMAIN Power Rail'; sState = 'ACTIVE (+12V)'
  } else if (pinLabel.includes('5V') || near.comp?.id === 'vcc-flag' || netNames.some(n => n.includes('5V') || n === 'VCC')) {
    vText = '+5.00 V'; sType = 'VCC Power Rail'; sState = 'ACTIVE (+5V)'
  } else if (pinLabel.includes('3V3') || near.comp?.id === 'v33-flag' || netNames.some(n => n.includes('3V3') || n.includes('3.3V'))) {
    vText = '+3.30 V'; sType = 'Core VDD Power Rail'; sState = 'ACTIVE (+3.3V)'
  } else if (isResOrLed) {
    vText = '~2.10 V (Drop)'; sType = 'Passive / Load Node'; sState = connected.length ? 'CONDUCTING (~10–15 mA)' : 'FLOATING'
  } else if (pinType === 'analog') {
    vText = '1.65 V'; sType = 'ADC Analog Channel'; sState = 'DYNAMIC SIGNAL'
  } else if (pinType === 'i2c') {
    vText = '3.30 V'; sType = 'I2C Open-Drain Bus (SDA / SCL)'; sState = 'PULLED HIGH'
  } else if (pinType === 'spi') {
    vText = '3.30 V'; sType = 'SPI High-Speed Clock / Data'; sState = 'IDLE HIGH'
  }
  return {
    screenX: e.clientX,
    screenY: e.clientY,
    title: `${near.comp.label || near.comp.name}: Pin ${pinLabel}`,
    voltage: vText,
    type: sType,
    state: sState
  }
}

export function computeHighlightedWires({ ws, highlightedWireIdsStore, selection, activeHighlightedNet, getDiscoveredNets, wireStart }) {
  const ids = new Set(highlightedWireIdsStore)
  const selWireId = selection?.type === 'wire' ? selection.id : null
  const selCompId = selection?.type === 'component' ? selection.id : null

  if (activeHighlightedNet) {
    const discNets = getDiscoveredNets()
    const match = discNets.find(n => n.name === activeHighlightedNet)
    if (match) match.wires.forEach(w => ids.add(w.id))
  }

  if (selWireId) {
    ids.add(selWireId)
    const selWire = ws.find(w => w.id === selWireId)
    if (selWire) {
      ws.forEach(w => {
        if ((w.fromComp === selWire.fromComp && w.fromPin === selWire.fromPin) ||
            (w.toComp === selWire.fromComp && w.toPin === selWire.fromPin) ||
            (w.fromComp === selWire.toComp && w.fromPin === selWire.toPin) ||
            (w.toComp === selWire.toComp && w.toPin === selWire.toPin)) {
          ids.add(w.id)
        }
      })
    }
  } else if (selCompId) {
    ws.forEach(w => {
      if (w.fromComp === selCompId || w.toComp === selCompId) ids.add(w.id)
    })
  }

  if (wireStart) {
    ws.forEach(w => {
      if ((w.fromComp === wireStart.comp.instanceId && w.fromPin === wireStart.pinId) ||
          (w.toComp === wireStart.comp.instanceId && w.toPin === wireStart.pinId)) {
        ids.add(w.id)
      }
    })
  }
  return ids
}

export function computePinHoverHud(e, w, components, wires) {
  const nearPin = nearestPin(components, w.x, w.y, 18)
  if (!nearPin) return null
  const p = findCompPin(nearPin.comp, nearPin.pinId)
  if (!p) return null
  const comp = nearPin.comp
  const pType = (p.type || 'digital').toLowerCase()
  const pLabel = p.label || nearPin.pinId
  const connectedWire = wires.find(
    wr => (wr.fromComp === comp.instanceId && wr.fromPin === nearPin.pinId) ||
          (wr.toComp === comp.instanceId && wr.toPin === nearPin.pinId)
  )
  let voltTolerance = '3.3V Logic Safe'
  if (/arduino-uno|arduino-nano|arduino-mega/i.test(comp.id)) voltTolerance = '5.0V Logic Tolerant'
  else if (pType === 'gnd') voltTolerance = '0V Reference Ground'
  else if (/vcc|5v|12v|vin/i.test(pLabel)) voltTolerance = 'Power Supply Rail'

  return {
    screenX: e.clientX,
    screenY: e.clientY,
    compName: comp.label || comp.name || comp.id,
    pinId: nearPin.pinId,
    pinLabel: pLabel,
    pinNum: p.num ? `GPIO${p.num}` : '',
    pinType: pType,
    tolerance: voltTolerance,
    isConnected: !!connectedWire,
    netLabel: connectedWire ? (connectedWire.label || connectedWire.color) : null
  }
}

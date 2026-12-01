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

export function computeProbeHover(e, w, components) {
  const near = nearestPin(components, w.x, w.y, 22)
  if (!near || !near.pin) return null
  const pinType = near.pin.type || 'digital'
  const pinLabel = near.pin.label || near.pinId
  let vText = '3.30 V'
  let sType = 'Digital GPIO Bus'
  let sState = 'HIGH (Logic 1)'
  if (pinType === 'gnd' || pinLabel.toUpperCase() === 'GND') {
    vText = '0.00 V'; sType = 'Ground Reference Rail'; sState = 'LOW (0V GND)'
  } else if (pinLabel.includes('5V') || near.comp?.id === 'vcc-flag') {
    vText = '+5.00 V'; sType = 'VCC Power Rail'; sState = 'ACTIVE (+5V)'
  } else if (pinLabel.includes('3V3') || near.comp?.id === 'v33-flag') {
    vText = '+3.30 V'; sType = 'Core VDD Power Rail'; sState = 'ACTIVE (+3.3V)'
  } else if (near.comp?.id === 'v12-flag') {
    vText = '+12.00 V'; sType = 'Main VMAIN Power Rail'; sState = 'ACTIVE (+12V)'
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

export function computePinHoverHud(e, w, components, wires) {
  const nearPin = nearestPin(components, w.x, w.y, 18)
  if (!nearPin || !nearPin.pin) return null
  const p = nearPin.pin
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

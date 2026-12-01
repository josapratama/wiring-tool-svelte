import * as THREE from 'three'
import { getFootprintForComponent } from '$lib/engine/pcb-engine.js'

  export const SOLDERMASK_PALETTES = {
    green: { name: 'Emerald Green (Standard)', hex: 0x14532d, specular: 0x22c55e, roughness: 0.35 },
    black: { name: 'Matte Jet Black', hex: 0x090d16, specular: 0x334155, roughness: 0.55 },
    blue:  { name: 'Royal Navy Blue', hex: 0x1e3a8a, specular: 0x38bdf8, roughness: 0.35 },
    red:   { name: 'Ferrari Racing Red', hex: 0x991b1b, specular: 0xf87171, roughness: 0.35 },
    white: { name: 'Arctic Studio White', hex: 0xe2e8f0, specular: 0xffffff, roughness: 0.40 },
    purple:{ name: 'Deep Violet CAD', hex: 0x581c87, specular: 0xc084fc, roughness: 0.35 }
  }

  // ── Camera Orbit State ────────────────────────────────────────────────────
  let isDragging = false
  let isPanning = false
  let prevMouseX = 0
  let prevMouseY = 0
  let spherical = { radius: 180, theta: Math.PI / 4, phi: Math.PI / 3 }
  let target = new THREE.Vector3(0, 0, 0)

  // ── Component Dimensions & Materials ──────────────────────────────────────
  let boardWidth = $pcbBoardConfig.widthMm || 100
  let boardHeight = $pcbBoardConfig.heightMm || 80
  let boardThickness = $pcbBoardConfig.thicknessMm || 1.6

  // ── Materials Cache ───────────────────────────────────────────────────────
  let materials = {}

export function createPcb3dMaterials(soldermaskColor) {
  Object.assign(materials, {
      fr4Core: new THREE.MeshStandardMaterial({
        color: 0x3f3f26,
        roughness: 0.8,
        metalness: 0.1
      }),
      soldermask: new THREE.MeshStandardMaterial({
        color: SOLDERMASK_PALETTES[soldermaskColor].hex,
        roughness: SOLDERMASK_PALETTES[soldermaskColor].roughness,
        metalness: 0.15,
        wireframe: isWireframe
      }),
      topCopper: new THREE.MeshStandardMaterial({
        color: 0xf59e0b, // Gold/Brass Immersion ENIG
        roughness: 0.25,
        metalness: 0.85
      }),
      bottomCopper: new THREE.MeshStandardMaterial({
        color: 0x38bdf8, // Tin/Lead HASL or B.Cu
        roughness: 0.30,
        metalness: 0.80
      }),
      silkscreen: new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95
      }),
      viaHole: new THREE.MeshStandardMaterial({
        color: 0x111827,
        roughness: 0.9
      }),
      icEpoxy: new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.5,
        metalness: 0.2
      }),
      icLeg: new THREE.MeshStandardMaterial({
        color: 0xd1d5db,
        roughness: 0.2,
        metalness: 0.9
      }),
      goldPin: new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        roughness: 0.15,
        metalness: 0.95
      }),
      rfShield: new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.25,
        metalness: 0.85
      }),
      resistorBody: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.4
      }),
      displayGlass: new THREE.MeshStandardMaterial({
        color: 0x020617,
        roughness: 0.1,
        metalness: 0.9
      }),
      servoBlue: new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        roughness: 0.35,
        metalness: 0.1
      }),
      relaySongle: new THREE.MeshStandardMaterial({
        color: 0x1d4ed8,
        roughness: 0.4,
        metalness: 0.1
      }),
      hornWhite: new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.3
      }),
      potMetal: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.2,
        metalness: 0.85
      })
    })
  return materials
}

export function populatePcb3dBoardDetails({
  boardWidth, boardHeight, boardThickness, materials,
  topTracesGroup, bottomTracesGroup, viasGroup, componentsGroup, silkscreenGroup,
  traces, vias, comps
}) {
  const $compsStore = comps
  const $tracesStore = traces
  const $viasStore = vias
  function buildCopperTraces() {
    const halfW = boardWidth / 2
    const halfH = boardHeight / 2
    const t = boardThickness

    const traces = $copperTraces || []

    for (const tr of traces) {
      const x1 = tr.x1 - halfW
      const y1 = -(tr.y1 - halfH)
      const x2 = tr.x2 - halfW
      const y2 = -(tr.y2 - halfH)

      const length = Math.hypot(x2 - x1, y2 - y1)
      if (length < 0.1) continue

      const width = tr.widthMm || 0.40
      const copperThick = 0.04 // 1oz copper (35 microns)

      const geom = new THREE.BoxGeometry(width, length, copperThick)
      const isTop = tr.layer === 'top'
      const mesh = new THREE.Mesh(geom, isTop ? materials.topCopper : materials.bottomCopper)

      mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, isTop ? (t / 2 + copperThick / 2) : (-t / 2 - copperThick / 2))
      mesh.rotation.z = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2

      if (isTop) {
        topTracesGroup.add(mesh)
      } else {
        bottomTracesGroup.add(mesh)
      }
    }
  }

  // ── Through-Hole Vias 3D Builder ──────────────────────────────────────────
  function buildVias() {
    const halfW = boardWidth / 2
    const halfH = boardHeight / 2
    const t = boardThickness
    const vias = $pcbVias || []

    for (const v of vias) {
      const vx = v.xMm - halfW
      const vy = -(v.yMm - halfH)
      const outerR = (v.outerMm || 0.8) / 2
      const drillR = (v.drillMm || 0.45) / 2

      // Copper annular ring top and bottom
      const ringGeom = new THREE.CylinderGeometry(outerR, outerR, 0.05, 16)
      ringGeom.rotateX(Math.PI / 2)

      const topRing = new THREE.Mesh(ringGeom, materials.topCopper)
      topRing.position.set(vx, vy, t / 2 + 0.03)
      viasGroup.add(topRing)

      const botRing = new THREE.Mesh(ringGeom, materials.bottomCopper)
      botRing.position.set(vx, vy, -t / 2 - 0.03)
      viasGroup.add(botRing)

      // Inner Drill Barrel
      const barrelGeom = new THREE.CylinderGeometry(drillR, drillR, t + 0.1, 12)
      barrelGeom.rotateX(Math.PI / 2)
      const barrelMesh = new THREE.Mesh(barrelGeom, materials.viaHole)
      barrelMesh.position.set(vx, vy, 0)
      viasGroup.add(barrelMesh)
    }
  }

  // ── Procedural Electronic Components 3D Builder ───────────────────────────
  function buildComponents() {
    const halfW = boardWidth / 2
    const halfH = boardHeight / 2
    const t = boardThickness

    const comps = $compsStore || []

    for (const c of comps) {
      const fp = getFootprintForComponent(c)
      if (!fp) continue

      const cx = (c.x ? (c.x / 4) : halfW) - halfW
      const cy = -((c.y ? (c.y / 4) : halfH) - halfH)
      const rotRad = ((c.rotation || 0) * Math.PI) / 180

      const comp3d = new THREE.Group()
      comp3d.position.set(cx, cy, t / 2)
      comp3d.rotation.z = -rotRad

      const id = (c.id || '').toLowerCase()

      // Model A: ESP32 / Microcontroller Module
      if (id.includes('esp32') || id.includes('mcu')) {
        const canW = 18
        const canH = 25
        const canThick = 3.2

        // PCB carrier board
        const pcbCarrier = new THREE.Mesh(
          new THREE.BoxGeometry(canW + 2, canH + 6, 1.0),
          materials.soldermask
        )
        pcbCarrier.position.set(0, 0, 0.5)
        comp3d.add(pcbCarrier)

        // Metal RF Shield
        const shieldMesh = new THREE.Mesh(
          new THREE.BoxGeometry(canW, canH - 6, canThick),
          materials.rfShield
        )
        shieldMesh.position.set(0, -3, 0.5 + canThick / 2)
        comp3d.add(shieldMesh)

        // Onboard Meander Antenna
        const antMesh = new THREE.Mesh(
          new THREE.BoxGeometry(canW - 4, 4, 0.2),
          materials.topCopper
        )
        antMesh.position.set(0, canH / 2 - 1, 1.1)
        comp3d.add(antMesh)
      }
      // Model B: OLED / LCD Display
      else if (id.includes('oled') || id.includes('lcd')) {
        const dw = 26
        const dh = 26
        const screenMesh = new THREE.Mesh(
          new THREE.BoxGeometry(dw, dh, 1.4),
          materials.displayGlass
        )
        screenMesh.position.set(0, 0, 1.2)
        comp3d.add(screenMesh)

        const glassGlow = new THREE.Mesh(
          new THREE.PlaneGeometry(dw - 4, dh - 8),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
        )
        glassGlow.position.set(0, 0, 1.95)
        comp3d.add(glassGlow)
      }
      // Model C: LED Indicator
      else if (id.includes('led')) {
        const ledDome = new THREE.Mesh(
          new THREE.SphereGeometry(2.5, 16, 16),
          new THREE.MeshStandardMaterial({
            color: 0xef4444,
            emissive: 0xef4444,
            emissiveIntensity: 0.6,
            roughness: 0.2
          })
        )
        ledDome.position.set(0, 0, 4)
        comp3d.add(ledDome)

        const ledBase = new THREE.Mesh(
          new THREE.CylinderGeometry(2.8, 2.8, 1.0, 16),
          materials.icEpoxy
        )
        ledBase.rotateX(Math.PI / 2)
        ledBase.position.set(0, 0, 1.5)
        comp3d.add(ledBase)
      }
      // Model D: Resistor (Axial Through-Hole)
      else if (id.includes('resistor')) {
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(1.2, 1.2, 6, 12),
          materials.resistorBody
        )
        body.rotateZ(Math.PI / 2)
        body.position.set(0, 0, 1.8)
        comp3d.add(body)

        // Resistor color stripes
        const stripe = new THREE.Mesh(
          new THREE.CylinderGeometry(1.25, 1.25, 0.6, 12),
          new THREE.MeshBasicMaterial({ color: 0x991b1b })
        )
        stripe.rotateZ(Math.PI / 2)
        stripe.position.set(-1.2, 0, 1.8)
        comp3d.add(stripe)
      }
      // Model E: Micro Servo SG90
      else if (id.includes('servo')) {
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(11.5, 22.5, 12),
          materials.servoBlue
        )
        body.position.set(0, 0, 6)
        comp3d.add(body)

        const shaftTower = new THREE.Mesh(
          new THREE.CylinderGeometry(2.5, 2.5, 4, 16),
          materials.servoBlue
        )
        shaftTower.rotateX(Math.PI / 2)
        shaftTower.position.set(0, 5, 14)
        comp3d.add(shaftTower)

        const horn = new THREE.Mesh(
          new THREE.BoxGeometry(3.5, 18, 1.2),
          materials.hornWhite
        )
        horn.position.set(0, 5, 16.5)
        comp3d.add(horn)
      }
      // Model F: Rotary Potentiometer
      else if (id.includes('potentiometer') || id.includes('potensio')) {
        const potBody = new THREE.Mesh(
          new THREE.CylinderGeometry(4.8, 4.8, 6.0, 24),
          materials.icEpoxy
        )
        potBody.rotateX(Math.PI / 2)
        potBody.position.set(0, 0, 3)
        comp3d.add(potBody)

        const shaft = new THREE.Mesh(
          new THREE.CylinderGeometry(1.5, 1.5, 8.0, 16),
          materials.potMetal
        )
        shaft.rotateX(Math.PI / 2)
        shaft.position.set(0, 0, 8.5)
        comp3d.add(shaft)
      }
      // Model G: 5V Relay Module
      else if (id.includes('relay')) {
        const relayCube = new THREE.Mesh(
          new THREE.BoxGeometry(15, 18, 14),
          materials.relaySongle
        )
        relayCube.position.set(0, 0, 7)
        comp3d.add(relayCube)

        const lbl = new THREE.Mesh(
          new THREE.PlaneGeometry(12, 14),
          materials.silkscreen
        )
        lbl.position.set(0, 0, 14.1)
        comp3d.add(lbl)
      }
      // Model H: NeoPixel WS2812B RGB
      else if (id.includes('neopixel') || id.includes('ws2812')) {
        const smdBase = new THREE.Mesh(
          new THREE.BoxGeometry(5.0, 5.0, 1.6),
          materials.hornWhite
        )
        smdBase.position.set(0, 0, 0.8)
        comp3d.add(smdBase)

        const lens = new THREE.Mesh(
          new THREE.CylinderGeometry(2.0, 2.0, 0.3, 16),
          new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x06b6d4,
            emissiveIntensity: 0.8,
            roughness: 0.1
          })
        )
        lens.rotateX(Math.PI / 2)
        lens.position.set(0, 0, 1.7)
        comp3d.add(lens)
      }
      // Model I: Generic IC DIP / SMD Package
      else {
        const pw = Math.max(8, (fp.widthMm || 12))
        const ph = Math.max(10, (fp.heightMm || 16))
        const icBody = new THREE.Mesh(
          new THREE.BoxGeometry(pw - 2, ph - 2, 2.5),
          materials.icEpoxy
        )
        icBody.position.set(0, 0, 1.25)
        comp3d.add(icBody)

        // IC Pin 1 Index Dot
        const dot = new THREE.Mesh(
          new THREE.CylinderGeometry(0.5, 0.5, 0.2, 8),
          materials.icLeg
        )
        dot.rotateX(Math.PI / 2)
        dot.position.set(-pw / 2 + 2, ph / 2 - 2, 2.5)
        comp3d.add(dot)
      }

      // Add component solder pads
      if (fp.pads) {
        for (const p of fp.pads) {
          const padGeom = new THREE.BoxGeometry(p.sizeMm || 1.6, p.sizeMm || 1.6, 0.08)
          const padMesh = new THREE.Mesh(padGeom, materials.topCopper)
          padMesh.position.set(p.x, -p.y, 0.04)
          comp3d.add(padMesh)
        }
      }

      componentsGroup.add(comp3d)
    }
  }

  // ── Silkscreen 3D Markings ────────────────────────────────────────────────
  function buildSilkscreen() {
    const halfW = boardWidth / 2
    const halfH = boardHeight / 2
    const t = boardThickness

    // Board Border Silkscreen
    const borderGeom = new THREE.RingGeometry(0.1, 0.3, 4)
    // Silkscreen Text / Logo simulation
    const logoPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 4),
      materials.silkscreen
    )
    logoPlate.position.set(-halfW + 12, halfH - 6, t / 2 + 0.06)
    silkscreenGroup.add(logoPlate)
  }


  buildCopperTraces()
  buildVias()
  buildComponents()
  buildSilkscreen()
}

import JSZip from 'jszip'
import {
  getFootprintForComponent,
  generateGerberRS274X,
  exportToEasyEDAJson,
  generateDiyEtchingSvg,
  generatePickAndPlaceCplCsv,
  generateEnclosureStl,
  exportToKiCadPcb,
  buildPcbNetlist,
  getCompPadAliases
} from '$lib/engine/pcb-engine.js'

export function downloadBlobFile(name, content, mime) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function getPadWorldPos(comp, pad) {
  const rot = comp.rotation || 0
  const rad = (rot * Math.PI) / 180
  const cosR = Math.cos(rad)
  const sinR = Math.sin(rad)
  return {
    x: Number((comp.xMm + (pad.x * cosR - pad.y * sinR)).toFixed(2)),
    y: Number((comp.yMm + (pad.x * sinR + pad.y * cosR)).toFixed(2))
  }
}

export function getPadNetId(comp, pad, padIndex, pcbComponents, wires) {
  try {
    const { pinToNetMap, dsu } = buildPcbNetlist(pcbComponents, wires)
    const aliases = getCompPadAliases(comp, pad, padIndex)
    for (const alias of aliases) {
      const key = `${comp.instanceId}:${alias}`
      if (pinToNetMap.has(key)) return pinToNetMap.get(key)
      if (dsu.parent.has(key)) {
        const root = dsu.find(key)
        if (root) return pinToNetMap.get(root) || `NET_${root}`
      }
    }
  } catch (err) {
    console.warn('getPadNetId error:', err)
  }
  return null
}

export function findSnapPad(worldX, worldY, pcbComponents, maxDistMm = 3.5) {
  let closest = null
  let minDist = maxDistMm

  for (const comp of pcbComponents) {
    const fp = comp.footprint || getFootprintForComponent(comp)
    if (!fp || !fp.pads) continue
    const rot = comp.rotation || 0
    const rad = (rot * Math.PI) / 180
    const cosR = Math.cos(rad)
    const sinR = Math.sin(rad)

    for (let idx = 0; idx < fp.pads.length; idx++) {
      const pad = fp.pads[idx]
      const wx = comp.xMm + (pad.x * cosR - pad.y * sinR)
      const wy = comp.yMm + (pad.x * sinR + pad.y * cosR)
      const d = Math.hypot(worldX - wx, worldY - wy)
      if (d < minDist) {
        minDist = d
        closest = {
          comp,
          pad,
          padIndex: idx,
          xMm: Number(wx.toFixed(2)),
          yMm: Number(wy.toFixed(2))
        }
      }
    }
  }
  return closest
}

export function checkRoutingDrcConflict(routingStart, routingCurrent, activeTraceWidth, pcbComponents, wires) {
  if (!routingStart || !routingCurrent) return false
  const currX = routingCurrent.xMm
  const currY = routingCurrent.yMm
  const safeClearance = 0.25
  const currentRadius = activeTraceWidth / 2

  for (const comp of pcbComponents) {
    const fp = comp.footprint || getFootprintForComponent(comp)
    if (!fp || !fp.pads) continue
    const rot = comp.rotation || 0
    const rad = (rot * Math.PI) / 180
    const cosR = Math.cos(rad)
    const sinR = Math.sin(rad)

    for (let idx = 0; idx < fp.pads.length; idx++) {
      const pad = fp.pads[idx]
      const padNet = getPadNetId(comp, pad, idx, pcbComponents, wires)
      if (routingStart.netId && padNet && padNet === routingStart.netId) continue
      const wx = comp.xMm + (pad.x * cosR - pad.y * sinR)
      const wy = comp.yMm + (pad.x * sinR + pad.y * cosR)
      const padRadius = (pad.sizeMm || 1.6) / 2
      if (Math.hypot(currX - wx, currY - wy) < padRadius + currentRadius + safeClearance) {
        return true
      }
    }
  }
  return false
}

export function computeAutoArrangedComponents(pcbComponents, boardWidthMm, boardHeightMm) {
  let curX = 6
  let curY = 6
  let rowMaxH = 0
  const margin = 3

  pcbComponents.forEach((comp) => {
    const fp = comp.footprint || getFootprintForComponent(comp)
    const isRotated90 = (comp.rotation || 0) % 180 !== 0
    const w = isRotated90 ? (fp.heightMm || 20) : (fp.widthMm || 20)
    const h = isRotated90 ? (fp.widthMm || 20) : (fp.heightMm || 20)

    if (curX + w + margin > boardWidthMm - margin && curX > 6) {
      curX = 6
      curY += rowMaxH + 6
      rowMaxH = 0
    }

    comp.xMm = Number((curX + w / 2).toFixed(2))
    comp.yMm = Number((curY + h / 2).toFixed(2))
    curX += w + 6
    if (h > rowMaxH) rowMaxH = h
  })

  const nextHeight = curY + rowMaxH + margin > boardHeightMm
    ? Math.ceil((curY + rowMaxH + margin + 10) / 10) * 10
    : boardHeightMm
  return { pcbComponents: [...pcbComponents], boardHeightMm: nextHeight }
}

export async function exportGerberZipArchive(board, pcbComponents, copperTraces, vias) {
  try {
    const gerbers = generateGerberRS274X(board, pcbComponents, copperTraces, vias)
    const zip = new JSZip()
    for (const [filename, content] of Object.entries(gerbers)) zip.file(filename, content)
    const zipBlob = await zip.generateAsync({ type: 'blob' })
    const url = URL.createObjectURL(zipBlob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Gerber_RS274X_${board.widthMm}x${board.heightMm}mm.zip`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    return 'Gerber RS-274X (8 Layers + Drill) berhasil dipaket ke ZIP! Siap langsung diupload ke JLCPCB / PCBWay.'
  } catch (err) {
    console.error('Gerber ZIP export fallback:', err)
    const gerbers = generateGerberRS274X(board, pcbComponents, copperTraces, vias)
    for (const [filename, content] of Object.entries(gerbers)) downloadBlobFile(filename, content, 'text/plain')
    return 'Gerber RS-274X berhasil di-generate! File siap dikirim ke JLCPCB / PCBWay.'
  }
}

export function exportEasyEdaFile(board, pcbComponents, copperTraces, vias) {
  const jsonDoc = exportToEasyEDAJson(board, pcbComponents, copperTraces, vias)
  downloadBlobFile('easyeda_pcb_project.json', JSON.stringify(jsonDoc, null, 2), 'application/json')
  return 'File EasyEDA Source JSON berhasil diunduh! Siap dibuka di EasyEDA Editor.'
}

export function exportEtchingSvgFile(board, pcbComponents, copperTraces, layer, inverted, vias) {
  const svgStr = generateDiyEtchingSvg(board, pcbComponents, copperTraces, layer, inverted, vias)
  downloadBlobFile(`pcb_diy_etching_${layer}.svg`, svgStr, 'image/svg+xml')
  return 'Masker SVG 1:1 Skala Riil berhasil diunduh untuk metode sablon / setrika PCB!'
}

export function exportKiCadPcbFile(board, pcbComponents, copperTraces, vias, cornerRadiusMm) {
  const kicadStr = exportToKiCadPcb(board, pcbComponents, copperTraces, vias, { cornerRadiusMm })
  downloadBlobFile(`CircuitCraft_${board.widthMm}x${board.heightMm}mm.kicad_pcb`, kicadStr, 'application/x-kicad-pcb')
  return 'File KiCad PCB (.kicad_pcb) berhasil diunduh! Siap dibuka langsung di KiCad PCB Editor.'
}

export function exportCplFile(board, pcbComponents) {
  const csvContent = generatePickAndPlaceCplCsv(board, pcbComponents)
  downloadBlobFile('JLCPCB_PickAndPlace_CPL.csv', csvContent, 'text/csv;charset=utf-8')
  return 'File CPL Centroid (Pick & Place) berhasil diunduh untuk perakitan SMT JLCPCB / PCBWay!'
}

export function exportEnclosureStlFile(board) {
  const stlContent = generateEnclosureStl(board)
  downloadBlobFile('circuit_craft_enclosure_box.stl', stlContent, 'model/stl')
  return 'File 3D Enclosure Casing (.stl) berhasil diunduh! Siap dicetak dengan 3D Printer.'
}

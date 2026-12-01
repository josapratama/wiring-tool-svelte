/**
 * Export and File Delivery Service
 * Pure utility functions for SVG, PNG, CSV, JSON, and Project Sharing.
 */
import JSZip from 'jszip'
import { generatePlatformIOProject } from '$lib/engine/codegen.js'
import { generateWokwiDiagram } from '$lib/engine/wokwi.js'
import { showAlert } from '$lib/store/dialog.js'
import {
  generateGerberRS274X,
  generatePickAndPlaceCplCsv,
  estimatePcbBOMCost
} from '$lib/engine/pcb-engine.js'

export function downloadFile(content, filename, mime, isDataUrl = false) {
  const a = document.createElement('a')
  a.download = filename
  if (isDataUrl) {
    a.href = content
  } else {
    a.href = URL.createObjectURL(new Blob([content], { type: mime }))
  }
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  if (!isDataUrl) URL.revokeObjectURL(a.href)
}

export function exportDiagramSvg(svgElement, projectName, isLightMode) {
  if (!svgElement) return null
  const clone = svgElement.cloneNode(true)
  const bg = isLightMode ? '#ffffff' : '#0d0d1a'
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('style', `background:${bg}`)
  const serializer = new XMLSerializer()
  const content = serializer.serializeToString(clone)
  const filename = `${projectName || 'wiring_diagram'}.svg`
  downloadFile(content, filename, 'image/svg+xml')
  return filename
}

export function exportDiagramPng(svgElement, projectName, isLightMode, callback) {
  if (!svgElement) return
  const rect = svgElement.getBoundingClientRect()
  const clone = svgElement.cloneNode(true)
  const bg = isLightMode ? '#ffffff' : '#0d0d1a'
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', rect.width)
  clone.setAttribute('height', rect.height)
  clone.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`)
  clone.setAttribute('style', `background:${bg}`)

  const s = new XMLSerializer().serializeToString(clone)
  const canvas = document.createElement('canvas')
  const scale = 2
  canvas.width = rect.width * scale
  canvas.height = rect.height * scale
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const img = new Image()
  const blob = new Blob([s], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  img.onload = () => {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const dataUrl = canvas.toDataURL('image/png')
    const filename = `${projectName || 'wiring_diagram'}.png`
    downloadFile(dataUrl, filename, null, true)
    URL.revokeObjectURL(url)
    if (callback) callback(null, filename)
  }

  img.onerror = (err) => {
    URL.revokeObjectURL(url)
    if (callback) callback(err)
  }

  img.src = url
}

export function exportNetlistCsv(nets, projectName) {
  if (!nets || !nets.length) return null
  const rows = [
    ['Net', 'Label', 'FromComp', 'FromPin', 'ToComp', 'ToPin', 'Color'],
    ...nets.map(n => [
      n.netId,
      n.label || '',
      n.from?.compLabel || '',
      n.from?.pinId || '',
      n.to?.compLabel || '',
      n.to?.pinId || '',
      n.color || ''
    ])
  ]
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
  const filename = `${projectName || 'wiring'}-netlist.csv`
  downloadFile(csv, filename, 'text/csv')
  return filename
}

export async function generateShareLink(projectName, components, wires, sheetConfig) {
  const payload = {
    project: projectName,
    components,
    wires,
    sheetConfig
  }
  const jsonStr = JSON.stringify(payload)
  const b64 = btoa(unescape(encodeURIComponent(jsonStr)))
  const url = new URL(window.location.href)
  url.hash = `data=${b64}`
  await navigator.clipboard.writeText(url.toString())
  return url.toString()
}

/**
 * Generates an official multi-page Engineering & Fabrication Documentation Pack (PDF).
 * Includes Cover Sheet, Schematic Drawing Sheet, PCB Layout Maps, and Bill of Materials.
 */
export function exportFabricationDocPack({
  projectName = 'CircuitCraft_Design',
  components = [],
  wires = [],
  sheetConfig = {},
  pcbBoardConfig = {},
  copperTraces = [],
  vias = []
}) {
  const printWin = window.open('', '_blank')
  if (!printWin) {
    showAlert('Pop-up Diblokir', 'Browser memblokir pop-up. Izinkan pop-up untuk mencetak Dokumen Fabrikasi PDF.')
    return false
  }

  const dateStr = new Date().toLocaleDateString('id-ID', {
    day: '2-digit', month: 'long', year: 'numeric'
  })

  // Count component categories
  const catCounts = {}
  components.forEach(c => {
    const th = c.theme || 'other'
    catCounts[th] = (catCounts[th] || 0) + 1
  })

  // Build BOM rows
  const bomMap = new Map()
  components.forEach(c => {
    const key = c.name || c.id
    if (!bomMap.has(key)) {
      bomMap.set(key, {
        name: c.name || c.id,
        desc: c.desc || c.label || '-',
        footprint: c.footprintId || c.footprint?.name || 'Standard DIP/SMD',
        designators: [c.label || c.name],
        count: 1
      })
    } else {
      const item = bomMap.get(key)
      item.count++
      item.designators.push(c.label || c.name)
    }
  })

  const bomRows = Array.from(bomMap.values()).map((item, idx) => `
    <tr>
      <td style="text-align:center;">${idx + 1}</td>
      <td><strong>${item.name}</strong></td>
      <td><code>${item.designators.join(', ')}</code></td>
      <td>${item.footprint}</td>
      <td style="text-align:center; font-weight:bold;">${item.count}</td>
      <td>${item.desc}</td>
    </tr>
  `).join('')

  // Grab schematic SVG
  const schSvg = document.querySelector('.canvas-wrap svg')
  let schSvgHtml = ''
  if (schSvg) {
    const clone = schSvg.cloneNode(true)
    clone.removeAttribute('width')
    clone.removeAttribute('height')
    clone.setAttribute('style', 'width:100%; height:100%; max-height:480px;')
    schSvgHtml = new XMLSerializer().serializeToString(clone)
  }

  // Grab PCB SVG
  const pcbSvg = document.querySelector('.pcb-svg')
  let pcbSvgHtml = ''
  if (pcbSvg) {
    const clonePcb = pcbSvg.cloneNode(true)
    clonePcb.removeAttribute('width')
    clonePcb.removeAttribute('height')
    clonePcb.setAttribute('style', 'width:100%; height:100%; max-height:480px;')
    pcbSvgHtml = new XMLSerializer().serializeToString(clonePcb)
  }

  const html = `
    <!DOCTYPE html>
    <html lang="id">
    <head>
      <meta charset="UTF-8">
      <title>${projectName} — Fabrication Pack</title>
      <style>
        @page {
          size: landscape A4;
          margin: 12mm 15mm;
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          color: #0f172a;
          background: #ffffff;
          line-height: 1.4;
          font-size: 12px;
        }
        .page {
          page-break-after: always;
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          padding: 10px 0;
        }
        .page:last-child {
          page-break-after: avoid;
        }
        .doc-header {
          border-bottom: 2px solid #0f172a;
          padding-bottom: 8px;
          margin-bottom: 16px;
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
        }
        .doc-title {
          font-size: 20px;
          font-weight: 800;
          color: #0369a1;
          letter-spacing: -0.5px;
        }
        .doc-subtitle {
          font-size: 11px;
          color: #64748b;
          font-weight: 600;
          text-transform: uppercase;
        }
        .doc-meta {
          text-align: right;
          font-size: 11px;
          color: #475569;
        }
        .cover-box {
          border: 2px solid #0f172a;
          border-radius: 8px;
          padding: 30px;
          margin: auto 0;
          background: #f8fafc;
        }
        .cover-proj {
          font-size: 32px;
          font-weight: 900;
          color: #0f172a;
          margin-bottom: 8px;
        }
        .specs-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 12px;
          margin-top: 24px;
        }
        .spec-card {
          border: 1px solid #cbd5e1;
          background: #ffffff;
          border-radius: 6px;
          padding: 12px;
        }
        .spec-val {
          font-size: 18px;
          font-weight: 800;
          color: #0284c7;
        }
        .spec-lbl {
          font-size: 10px;
          color: #64748b;
          text-transform: uppercase;
          font-weight: 700;
          margin-top: 2px;
        }
        .drawing-frame {
          border: 1.5px solid #0f172a;
          border-radius: 6px;
          padding: 10px;
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #ffffff;
        }
        table.bom-table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 10px;
          font-size: 11px;
        }
        table.bom-table th, table.bom-table td {
          border: 1px solid #cbd5e1;
          padding: 7px 10px;
          text-align: left;
        }
        table.bom-table th {
          background: #f1f5f9;
          font-weight: 700;
          color: #1e293b;
        }
        .doc-footer {
          border-top: 1px solid #cbd5e1;
          padding-top: 8px;
          display: flex;
          justify-content: space-between;
          font-size: 10px;
          color: #64748b;
        }
      </style>
    </head>
    <body>
      <!-- Page 1: Engineering Cover Sheet -->
      <div class="page">
        <div class="doc-header">
          <div>
            <div class="doc-title">CircuitCraft EDA — Engineering Specification</div>
            <div class="doc-subtitle">Fabrication & Assembly Documentation Pack</div>
          </div>
          <div class="doc-meta">
            <div>Tanggal: <strong>${dateStr}</strong></div>
            <div>Format: <strong>IPC-D-325A Standard</strong></div>
          </div>
        </div>

        <div class="cover-box">
          <div class="doc-subtitle">Nama Proyek Perancangan:</div>
          <div class="cover-proj">${projectName}</div>
          <p style="color:#475569; font-size:13px; max-width:650px;">
            Dokumen fabrikasi resmi yang mencakup skematik kelistrikan lengkap, pemetaan net sinyal, tata letak papan sirkuit tercetak (PCB 2-Layer), serta daftar komponen bill of materials (BOM).
          </p>

          <div class="specs-grid">
            <div class="spec-card">
              <div class="spec-val">${components.length}</div>
              <div class="spec-lbl">Total Komponen</div>
            </div>
            <div class="spec-card">
              <div class="spec-val">${wires.length}</div>
              <div class="spec-lbl">Total Net & Kabel</div>
            </div>
            <div class="spec-card">
              <div class="spec-val">${pcbBoardConfig.widthMm || 100} × ${pcbBoardConfig.heightMm || 80} mm</div>
              <div class="spec-lbl">Dimensi PCB FR-4</div>
            </div>
            <div class="spec-card">
              <div class="spec-val">${copperTraces.length} / ${vias.length}</div>
              <div class="spec-lbl">Jalur Tembaga / Via</div>
            </div>
          </div>
        </div>

        <div class="doc-footer">
          <span>CircuitCraft Professional EDA Engine</span>
          <span>Lembar 1 dari 4 (Cover Sheet)</span>
        </div>
      </div>

      <!-- Page 2: Schematic Vector Diagram -->
      <div class="page">
        <div class="doc-header">
          <div>
            <div class="doc-title">Lembar Skematik Sirkuit</div>
            <div class="doc-subtitle">${projectName} — Schematic View</div>
          </div>
          <div class="doc-meta">
            <div>Skema Ukuran: <strong>${sheetConfig.size || 'A4'} Lanskap</strong></div>
          </div>
        </div>

        <div class="drawing-frame">
          ${schSvgHtml || '<div style="color:#94a3b8; font-style:italic;">Diagram skematik kosong atau tidak tersedia.</div>'}
        </div>

        <div class="doc-footer">
          <span>Periksa aturan ERC sebelum pengiriman fabrikasi</span>
          <span>Lembar 2 dari 4 (Schematic Diagram)</span>
        </div>
      </div>

      <!-- Page 3: PCB Layout & Copper Traces -->
      <div class="page">
        <div class="doc-header">
          <div>
            <div class="doc-title">Tata Letak Papan PCB (Top & Bottom)</div>
            <div class="doc-subtitle">${projectName} — 2-Layer Copper Substrate</div>
          </div>
          <div class="doc-meta">
            <div>Ketebalan Substrat: <strong>1.6 mm FR-4 (1 oz Cu)</strong></div>
          </div>
        </div>

        <div class="drawing-frame" style="background: #0b0f19;">
          ${pcbSvgHtml || '<div style="color:#94a3b8; font-style:italic;">Kanvas PCB kosong. Buka mode PCB Studio untuk merender layout.</div>'}
        </div>

        <div class="doc-footer">
          <span>Merah = F.Cu (Top Layer) | Biru = B.Cu (Bottom Layer) | Emas = Pad | Hijau = Solder Mask</span>
          <span>Lembar 3 dari 4 (PCB Layout)</span>
        </div>
      </div>

      <!-- Page 4: Bill of Materials (BOM) Table -->
      <div class="page">
        <div class="doc-header">
          <div>
            <div class="doc-title">Bill of Materials (BOM) & Parts List</div>
            <div class="doc-subtitle">${projectName} — Komponen & Footprint Manufaktur</div>
          </div>
          <div class="doc-meta">
            <div>Total Item Unik: <strong>${bomMap.size} Jenis</strong></div>
          </div>
        </div>

        <table class="bom-table">
          <thead>
            <tr>
              <th style="width: 40px; text-align:center;">#</th>
              <th>Nama Komponen</th>
              <th>Designator / Label</th>
              <th>Footprint / Package</th>
              <th style="width: 60px; text-align:center;">Qty</th>
              <th>Deskripsi / Part Spec</th>
            </tr>
          </thead>
          <tbody>
            ${bomRows}
          </tbody>
        </table>

        <div class="doc-footer">
          <span>Standar Penamaan BOM sesuai standar JLCPCB SMT Assembly</span>
          <span>Lembar 4 dari 4 (Parts List)</span>
        </div>
      </div>

      <script>
        window.addEventListener('load', () => {
          setTimeout(() => {
            window.print();
          }, 350);
        });
      </script>
    </body>
    </html>
  `

  printWin.document.open()
  printWin.document.write(html)
  printWin.document.close()
  return true
}

export async function exportPlatformIOProjectZip({
  projectName = 'WiringDiagram',
  components = [],
  wires = []
}) {
  const zip = new JSZip()
  const pioData = generatePlatformIOProject(components, wires, projectName)
  const wokwiData = generateWokwiDiagram(components, wires, projectName)

  // Root files
  zip.file('platformio.ini', pioData.platformioIni)
  zip.file('README.md', pioData.readmeMd)
  zip.file('diagram.json', JSON.stringify(wokwiData, null, 2))

  // src directory
  const srcFolder = zip.folder('src')
  srcFolder.file('main.cpp', pioData.mainCpp)

  // include directory
  const incFolder = zip.folder('include')
  incFolder.file('pinout.h', pioData.pinoutH)

  const cleanName = (projectName || 'WiringDiagram').replace(/[^a-zA-Z0-9_\-]/g, '_')
  const blob = await zip.generateAsync({ type: 'blob' })

  const a = document.createElement('a')
  a.download = `${cleanName}_PlatformIO.zip`
  a.href = URL.createObjectURL(blob)
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(a.href)

  return `${cleanName}_PlatformIO.zip`
}

/**
 * Generates an official KiCad v6/v7/v8 S-Expression Schematic file (.kicad_sch).
 * Directly importable into KiCad Schematic Editor (Eeschema).
 */
export function exportToKiCadSchematic({
  projectName = 'CircuitCraft_Schematic',
  components = [],
  wires = [],
  sheetConfig = {}
}) {
  const cleanName = (projectName || 'CircuitCraft_Schematic').replace(/[^a-zA-Z0-9_\-]/g, '_')
  const dateStr = new Date().toISOString().slice(0, 10)
  const pxToMm = 0.25

  let sch = `(kicad_sch (version 20211123) (generator "CircuitCraft EDA")

  (paper "${sheetConfig?.size || 'A4'}")

  (title_block
    (title "${cleanName}")
    (date "${dateStr}")
    (company "CircuitCraft Web EDA")
    (comment 1 "Generated with CircuitCraft Svelte 5 Suite")
  )
`

  // 1. Symbol Placements
  const compPosMap = new Map()

  components.forEach((c, idx) => {
    const xMm = Number(((c.x || 100) * pxToMm).toFixed(2))
    const yMm = Number(((c.y || 100) * pxToMm).toFixed(2))
    const ref = c.label || c.name || `U${idx + 1}`
    const val = c.props?.value || c.name || c.id || 'PART'
    const uuid = `sym_${c.instanceId || idx}_${Date.now()}`
    const libId = c.theme === 'mcu' ? 'MCU_Module:Generic_MCU' : (c.theme === 'passive' ? 'Device:Generic_Passive' : 'Device:Generic_Component')
    const footprint = c.footprintId || 'Package_DIP:DIP-8_W7.62mm'

    compPosMap.set(c.instanceId || c.id, { xMm, yMm, c })

    sch += `\n  (symbol (lib_id "${libId}") (at ${xMm} ${yMm} 0) (unit 1)
    (in_bom yes) (on_board yes)
    (uuid "${uuid}")
    (property "Reference" "${ref}" (id 0) (at ${xMm} ${(yMm - 6).toFixed(2)} 0) (effects (font (size 1.27 1.27))))
    (property "Value" "${val}" (id 1) (at ${xMm} ${(yMm + 6).toFixed(2)} 0) (effects (font (size 1.27 1.27))))
    (property "Footprint" "${footprint}" (id 2) (at ${xMm} ${yMm} 0) (effects (font (size 1.27 1.27)) hide))
  )\n`
  })

  // 2. Wires & Connections
  sch += '\n  ;; Schematic Wire Connections\n'
  wires.forEach((w, wIdx) => {
    const fromCompId = w.from?.compId || w.fromComp
    const toCompId = w.to?.compId || w.toComp
    const fromInfo = compPosMap.get(fromCompId)
    const toInfo = compPosMap.get(toCompId)

    let x1 = fromInfo ? fromInfo.xMm : 20 + (wIdx * 5)
    let y1 = fromInfo ? fromInfo.yMm : 20 + (wIdx * 5)
    let x2 = toInfo ? toInfo.xMm : x1 + 25
    let y2 = toInfo ? toInfo.yMm : y1 + 25

    const wireUuid = `wire_${w.id || wIdx}_${Date.now()}`

    sch += `  (wire (pts (xy ${x1.toFixed(2)} ${y1.toFixed(2)}) (xy ${x2.toFixed(2)} ${y2.toFixed(2)}))
    (stroke (width 0) (type default) (color 0 0 0 0))
    (uuid "${wireUuid}")
  )\n`

    if (w.label) {
      const midX = ((x1 + x2) / 2).toFixed(2)
      const midY = ((y1 + y2) / 2).toFixed(2)
      sch += `  (label "${w.label}" (at ${midX} ${midY} 0)
    (effects (font (size 1.27 1.27)) (justify left bottom))
    (uuid "lbl_${wireUuid}")
  )\n`
    }
  })

  sch += ')\n'

  const filename = `${cleanName}.kicad_sch`
  downloadFile(sch, filename, 'application/x-kicad-schematic')
  return filename
}

/**
 * Generates a comprehensive GitHub-ready Markdown Wiring Guide & Project Documentation (README.md).
 */
export function exportMarkdownWiringGuide({
  projectName = 'CircuitCraft_Design',
  components = [],
  wires = []
}) {
  const cleanName = (projectName || 'CircuitCraft_Design').replace(/[^a-zA-Z0-9_\-]/g, '_')
  const dateStr = new Date().toLocaleDateString('id-ID', {
    day: '2-digit', month: 'long', year: 'numeric'
  })

  let md = `# ⚡ ${projectName} — Wiring Guide & Hardware Documentation\n\n`
  md += `> **Tanggal Desain:** ${dateStr}  \n`
  md += `> **Generator:** CircuitCraft Professional Web EDA Suite  \n`
  md += `> **Total Komponen:** ${components.length} unit | **Total Koneksi Kabel:** ${wires.length} jalur\n\n`

  md += `## 📋 1. Bill of Materials (Daftar Komponen)\n\n`
  md += `| No | Komponen | Label / Ref | Package / Footprint | Keterangan |\n`
  md += `|:--:|:---------|:-----------:|:-------------------:|:-----------|\n`

  components.forEach((c, idx) => {
    const name = c.name || c.id || 'Component'
    const ref = c.label || c.id || `U${idx + 1}`
    const fp = c.footprintId || 'DIP / THT Module'
    const desc = c.desc || (c.props?.value ? `Nilai: ${c.props.value}` : '-')
    md += `| ${idx + 1} | **${name}** | \`${ref}\` | ${fp} | ${desc} |\n`
  })

  md += `\n## 🔌 2. Panduan Pengkabelan (Pin-to-Pin Connection Guide)\n\n`
  md += `Ikuti tabel interkoneksi di bawah ini untuk merangkai modul pada breadboard atau PCB:\n\n`
  md += `| No | Dari Komponen | Pin Asal | Menuju Komponen | Pin Tujuan | Net / Fungsi | Warna Kabel |\n`
  md += `|:--:|:--------------|:--------:|:----------------|:----------:|:------------:|:-----------:|\n`

  const compLabelMap = new Map()
  components.forEach(c => compLabelMap.set(c.instanceId, c.label || c.name || c.id))

  wires.forEach((w, idx) => {
    const fromCompId = w.from?.compId || w.fromComp
    const toCompId = w.to?.compId || w.toComp
    const fromLabel = compLabelMap.get(fromCompId) || fromCompId || 'Comp A'
    const toLabel = compLabelMap.get(toCompId) || toCompId || 'Comp B'
    const fromPin = w.from?.pinId || w.fromPin || '-'
    const toPin = w.to?.pinId || w.toPin || '-'
    const netName = w.label || (w.color === '#ef4444' ? 'VCC' : w.color === '#38bdf8' ? 'GND' : 'Signal')
    const color = w.color || '#38bdf8'

    md += `| ${idx + 1} | **${fromLabel}** | \`${fromPin}\` | **${toLabel}** | \`${toPin}\` | \`${netName}\` | \`${color}\` |\n`
  })

  md += `\n## ⚡ 3. Petunjuk Catu Daya & Keselamatan Listrik\n\n`
  md += `- Pastikan seluruh pin **GND (Ground)** dari mikrokontroler dan seluruh modul sensor/aktuator terhubung menjadi satu (*Common Ground*).\n`
  md += `- Untuk modul aktuator berdaya tinggi (seperti Motor Servo SG90, Driver Motor L298N, atau Relai 5V), disarankan menggunakan catu daya eksternal (External 5V/12V Power Supply) terpisah dan tidak mengambil arus langsung dari pin 5V mikrokontroler agar chip tidak mengalami restart/brownout.\n`

  md += `\n## 💻 4. Panduan Firmware & Upload\n\n`
  md += `Proyek ini kompatibel langsung dengan PlatformIO dan Arduino IDE.\n\n`
  md += `\`\`\`bash\n# Kompilasi dan upload firmware via PlatformIO CLI\npio run --target upload\n\n# Membuka Serial Monitor (115200 baud)\npio device monitor -b 115200\n\`\`\`\n\n`
  md += `---\n*Dokumentasi ini dibuat otomatis oleh [CircuitCraft EDA](https://github.com).* \n`

  const filename = `${cleanName}_Wiring_Guide.md`
  downloadFile(md, filename, 'text/markdown;charset=utf-8')
  return filename
}

export async function buildFabricationZipBundle({
  projectName = 'CircuitCraft',
  board = { widthMm: 100, heightMm: 80 },
  pcbComponents = [],
  copperTraces = [],
  vias = []
} = {}) {
  const zip = new JSZip()
  const gerberFolder = zip.folder('Gerber')
  const gerbers = generateGerberRS274X(board, pcbComponents, copperTraces, vias)
  for (const [layerName, content] of Object.entries(gerbers || {})) {
    gerberFolder.file(layerName, String(content || ''))
  }

  const cplCsv = generatePickAndPlaceCplCsv(board, pcbComponents)
  zip.file('JLCPCB_PickAndPlace_CPL.csv', cplCsv)

  const bom = estimatePcbBOMCost(board, pcbComponents)
  const bomRows = ['Designator,Component,Footprint,Quantity,UnitPriceUSD']
  for (const item of bom?.items || []) {
    bomRows.push(`"${item.designator || ''}","${item.name || ''}","${item.footprint || ''}",${item.qty || 1},${item.unitPriceUsd || 0}`)
  }
  zip.file('JLCPCB_BOM.csv', bomRows.join('\n'))
  zip.file('README.txt', `Fabrication Bundle for ${projectName}\nBoard: ${board.widthMm}x${board.heightMm}mm\nIncludes: Gerber RS-274X, CPL Pick & Place, BOM CSV\n`)
  return zip
}

export async function exportFabricationZipBundle(options = {}) {
  const zip = await buildFabricationZipBundle(options)
  const blob = await zip.generateAsync({ type: 'blob' })
  const cleanName = String(options.projectName || 'CircuitCraft').replace(/[^a-zA-Z0-9_-]/g, '_')
  const url = URL.createObjectURL(blob)
  downloadFile(url, `${cleanName}_JLCPCB_Fabrication_Bundle.zip`, 'application/zip', true)
  URL.revokeObjectURL(url)
  return `${cleanName}_JLCPCB_Fabrication_Bundle.zip`
}



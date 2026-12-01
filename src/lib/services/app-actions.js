import { get } from 'svelte/store'
import {
  loadDiagram, getDiagram, getNetlist, getBOM,
  components as compsStore, wires as wiresStore,
  sheetConfig, pcbBoardConfig, copperTraces as tracesStore, pcbVias as viasStore,
  addComponent, addWire, pushHistory, activeEditorView, setActiveEditorView
} from '$lib/store/diagram.js'
import {
  exportDiagramSvg, exportDiagramPng, exportNetlistCsv,
  generateShareLink, downloadFile, exportFabricationDocPack,
  exportPlatformIOProjectZip, exportToKiCadSchematic, exportMarkdownWiringGuide
} from '$lib/services/export-service.js'
import { generatePinCode } from '$lib/engine/codegen.js'
import { generateWokwiDiagram } from '$lib/engine/wokwi.js'

export function computeDiagramStats(cs, ws) {
  const byTheme = {}
  cs.forEach(c => { byTheme[c.theme ?? 'other'] = (byTheme[c.theme ?? 'other'] ?? 0) + 1 })
  const usedPinKeys = new Set(ws.map(w => w.fromComp + '::' + w.fromPin).concat(ws.map(w => w.toComp + '::' + w.toPin)))
  let totalPins = 0, connectedPins = 0
  cs.forEach(c => {
    const pins = c.isMCU
      ? [...(c.mcuPinsData?.left ?? []), ...(c.mcuPinsData?.right ?? [])]
      : (c.pins ?? [])
    totalPins += pins.length
    pins.forEach(p => { if (usedPinKeys.has(c.instanceId + '::' + p.id)) connectedPins++ })
  })
  return { total: cs.length, wires: ws.length, byTheme, totalPins, connectedPins }
}

export function createAppActions({ getProjectName, setProjectName, getCanvasRef, getIsLightMode, openBomModal, flash, showAlert, setShowWokwi }) {
  const $compsStore = () => get(compsStore)
  const $wiresStore = () => get(wiresStore)
  const $sheetConfig = () => get(sheetConfig)
  const $boardConfigStore = () => get(pcbBoardConfig)
  const $tracesStore = () => get(tracesStore)
  const $viasStore = () => get(viasStore)

  function insertCircuitSnippet(snippet) {
    if (!snippet || !snippet.components) return
    const baseX = 240 + Math.floor(Math.random() * 50)
    const baseY = 180 + Math.floor(Math.random() * 50)
    const idMap = new Map()

    snippet.components.forEach((cDef, idx) => {
      const newInstId = `snp_${Date.now()}_${idx}`
      idMap.set(idx, newInstId)
      addComponent({
        ...cDef,
        instanceId: newInstId,
        x: baseX + (cDef.dx || 0),
        y: baseY + (cDef.dy || 0)
      })
    })

    if (snippet.wires && Array.isArray(snippet.wires)) {
      snippet.wires.forEach((wDef, wIdx) => {
        const fromCompId = idMap.get(wDef.fromIdx)
        const toCompId = idMap.get(wDef.toIdx)
        if (fromCompId && toCompId) {
          addWire({
            id: `w_snp_${Date.now()}_${wIdx}`,
            fromComp: fromCompId,
            fromPin: wDef.fromPin,
            toComp: toCompId,
            toPin: wDef.toPin,
            color: wDef.color || '#38bdf8',
            label: wDef.label || ''
          })
        }
      })
    }

    pushHistory(`Insert Snippet: ${snippet.name}`)
    flash(`Sub-Sirkuit "${snippet.name}" berhasil disisipkan ke diagram ✓`)
  }


  function exportJSON() {
    const data = { ...getDiagram(), project: getProjectName(), savedAt: new Date().toISOString() }
    downloadFile(JSON.stringify(data, null, 2), (getProjectName() || 'wiring') + '.json', 'application/json')
    flash('JSON exported ✓')
  }

  function importJSON() {
    pickFile('.json', text => {
      try {
        const d = JSON.parse(text)
        if (d.project) setProjectName(d.project)
        loadDiagram(d)
        setTimeout(() => getCanvasRef().fitView?.(), 120)
        flash('Imported ✓')
      } catch {
        showAlert({
          title: 'Format Tidak Valid',
          message: 'File JSON diagram tidak dapat dibaca atau formatnya rusak.',
          icon: '⚠️'
        })
      }
    })
  }

  function pickFile(accept, cb) {
    const inp = document.createElement('input')
    inp.type = 'file'
    inp.accept = accept
    inp.onchange = e => {
      const f = e.target.files[0]
      if (!f) return
      const r = new FileReader()
      r.onload = ev => cb(ev.target.result)
      r.readAsText(f)
    }
    inp.click()
  }

  function exportSVG() {
    const svg = document.querySelector('.canvas-wrap svg') || document.querySelector('.pcb-svg')
    if (!svg) return
    const file = exportDiagramSvg(svg, getProjectName(), getIsLightMode?.() ?? false)
    if (file) flash(`SVG exported (${file}) ✓`)
  }

  function exportPNG() {
    const svg = document.querySelector('.canvas-wrap svg') || document.querySelector('.pcb-svg')
    if (!svg) return
    exportDiagramPng(svg, getProjectName(), getIsLightMode?.() ?? false, (err, file) => {
      if (err) flash('⚠ Failed to export PNG', '#f87171')
      else flash(`PNG exported (${file}) ✓`)
    })
  }

  function exportNetlist() {
    const nets = getNetlist()
    if (!nets || !nets.length) { flash('⚠ Belum ada koneksi', '#f59e0b'); return }
    const file = exportNetlistCsv(nets, getProjectName())
    if (file) flash(`Netlist exported (${nets.length} nets) ✓`)
  }

  function exportBOM() {
    openBomModal?.()
    flash('📋 Membuka Maker BOM Studio & Cost Estimator...')
  }

  async function shareDiagramLink() {
    try {
      const url = await generateShareLink(getProjectName(), $compsStore(), $wiresStore(), $sheetConfig())
      if (url) {
        await navigator.clipboard.writeText(url)
        flash('Tautan diagram berhasil disalin ke clipboard! 🔗')
      }
    } catch {
      flash('Gagal menyalin tautan diagram', '#f87171')
    }
  }

  function printDiagram() {
    window.print()
  }

  function triggerPcbExport() {
    if (get(activeEditorView) !== 'pcb') setActiveEditorView('pcb')
    setTimeout(() => {
      const pcbExportBtn = document.querySelector('.pcb-btn-export')
      if (pcbExportBtn) pcbExportBtn.click()
    }, 120)
  }

  function triggerPcbInspector() {
    if (get(activeEditorView) !== 'pcb') setActiveEditorView('pcb')
    setTimeout(() => {
      const inspectorBtn = document.querySelector('.pcb-btn-inspector')
      if (inspectorBtn) inspectorBtn.click()
    }, 120)
  }

  function triggerPcbEtch() {
    if (get(activeEditorView) !== 'pcb') setActiveEditorView('pcb')
    setTimeout(() => {
      const etchBtn = document.querySelector('.pcb-btn-etch')
      if (etchBtn) etchBtn.click()
    }, 120)
  }

  function openSimulatorLab() {
    try {
      const pinCode = generatePinCode($compsStore(), $wiresStore(), getProjectName())
      const wokwiObj = generateWokwiDiagram($compsStore(), $wiresStore(), getProjectName())
      const data = {
        project: getProjectName(),
        code: pinCode.sketch || pinCode.cpp,
        wokwi: wokwiObj
      }
      localStorage.setItem('simulator_launch_data', JSON.stringify(data))
    } catch (e) {
      console.warn('Failed to save simulator launch data:', e)
    }
    window.open('./simulator/index.html', '_blank')
    flash('⚡ Membuka Virtual MCU Simulator Lab...')
  }

  async function handleExportPlatformIO() {
    try {
      flash('Sedang memaketkan proyek PlatformIO...')
      const filename = await exportPlatformIOProjectZip({
        projectName: getProjectName(),
        components: $compsStore(),
        wires: $wiresStore()
      })
      flash(`📦 Proyek PlatformIO berhasil diunduh: ${filename} ✓`)
    } catch (err) {
      console.error('Failed to export PlatformIO:', err)
      showAlert('Gagal Ekspor', 'Terjadi kesalahan saat memaketkan proyek PlatformIO: ' + err.message)
    }
  }

  function handleExportKiCadSchematic() {
    try {
      const filename = exportToKiCadSchematic({
        projectName: getProjectName(),
        components: $compsStore(),
        wires: $wiresStore(),
        sheetConfig: $sheetConfig()
      })
      flash(`🔷 File KiCad Skematik berhasil diunduh: ${filename} ✓`)
    } catch (err) {
      console.error('Failed to export KiCad Schematic:', err)
      showAlert({ title: 'Gagal Ekspor KiCad', message: err.message })
    }
  }

  function handleExportMarkdownGuide() {
    try {
      const filename = exportMarkdownWiringGuide({
        projectName: getProjectName(),
        components: $compsStore(),
        wires: $wiresStore()
      })
      flash(`📝 Panduan pengkabelan Markdown diunduh: ${filename} ✓`)
    } catch (err) {
      console.error('Failed to export Markdown guide:', err)
      showAlert({ title: 'Gagal Ekspor Markdown', message: err.message })
    }
  }

  function handleExportDocPack() {
    exportFabricationDocPack({
      projectName: getProjectName(),
      components: $compsStore(),
      wires: $wiresStore(),
      sheetConfig: $sheetConfig(),
      pcbBoardConfig: $boardConfigStore(),
      copperTraces: $tracesStore(),
      vias: $viasStore()
    })
    flash('📑 Membuka Dokumen Fabrikasi Lengkap (PDF Pack)...')
  }

  // ── Ribbon Menus & Export Handlers ─────────────────────────────────────────

  return {
    insertCircuitSnippet, exportJSON, importJSON, exportSVG, exportPNG,
    exportNetlist, exportBOM, shareDiagramLink, printDiagram,
    triggerPcbExport, triggerPcbInspector, triggerPcbEtch, openSimulatorLab,
    handleExportPlatformIO, handleExportKiCadSchematic, handleExportMarkdownGuide, handleExportDocPack
  }
}

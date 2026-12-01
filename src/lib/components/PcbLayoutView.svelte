<script>
  import '$lib/styles/pcb-layout.css'
  /**
   * PcbLayoutView.svelte — Interactive PCB Layout CAD Editor & Exporter
   * 
   * Features:
   * - Interactive millimeter-accurate PCB canvas with pan, zoom, and grid snap
   * - Automatic Schematic-to-PCB synchronization (Ratsnest Air-Wire solver)
   * - Component footprint placement, drag-and-drop, and 90-degree rotation
   * - Interactive Copper Trace Router (Top Layer Red & Bottom Layer Blue with 45-degree angle snap)
   * - Real-time Trace Width selection (0.25mm, 0.40mm, 0.80mm, 1.20mm)
   * - Via placement connecting Top and Bottom copper layers
   * - Integrated Design Rule Check (DRC) and Unrouted Net Auditor
   * - Gerber RS-274X, Excellon Drill, EasyEDA JSON, and 1:1 DIY Etching Mask Exporters
   * - Fully responsive UI with pure scoped CSS, collapsible inspector, and mobile HUD
   */

  import { onMount, createEventDispatcher } from 'svelte'
  import {
    components as compsStore,
    wires as wiresStore,
    copperTraces as copperTracesStore,
    pcbVias as pcbViasStore,
    pcbBoardConfig,
    updatePcbBoardConfig,
    batchAddTracesAndVias,
    activeDrcHighlight,
    setDrcHighlight,
    clearDrcHighlight,
    is3dViewerOpen,
    pcbModalRequest,
    activeEditorView,
    addCopperTrace,
    removeCopperTrace,
    clearCopperTraces,
    ripUpNetTraces,
    activeHighlightedNet,
    getDiscoveredNets,
    addPcbVia,
    removePcbVia,
    clearPcbVias,
    pushHistory
  } from '$lib/store/diagram.js'

  import {
    mm2px, px2mm, snapToPcbGrid, snapTo45Degrees,
    getFootprintForComponent, generateRatsnestLines, runPcbDrcCheck,
    generateGerberRS274X, exportToEasyEDAJson, generateDiyEtchingSvg,
    autoRoutePcbNets, generateCopperPourSvgPath, estimatePcbBOMCost,
    generatePcbTeardrops, generatePickAndPlaceCplCsv, generateEnclosureStl,
    generateThermalReliefs, buildPcbNetlist, getCompPadAliases, exportToKiCadPcb
  } from '$lib/engine/pcb-engine.js'

  import PcbRibbon from './pcb/PcbRibbon.svelte'
  import PcbInspector from './pcb/PcbInspector.svelte'
  import PcbBoardSvg from './pcb/PcbBoardSvg.svelte'
  import PcbHudOverlays from './pcb/PcbHudOverlays.svelte'
  import { createPcbInteractionHandlers } from '$lib/engine/pcb/layout-interactions.js'
  import {
    getPadWorldPos, getPadNetId as getPadNetIdHelper, findSnapPad as findSnapPadHelper,
    checkRoutingDrcConflict, computeAutoArrangedComponents as computeAutoArrange, exportGerberZipArchive,
    exportEasyEdaFile, exportEtchingSvgFile, exportKiCadPcbFile, exportCplFile, exportEnclosureStlFile
  } from '$lib/engine/pcb/layout-helpers.js'
  import PcbExportModals from './pcb/PcbExportModals.svelte'
  import JSZip from 'jszip'
  import { exportFabricationZipBundle } from '$lib/services/export-service.js'

  const dispatch = createEventDispatcher()

  // ── PCB Board & Viewport State ──────────────────────────────────────────────
  let boardWidthMm = 100
  let boardHeightMm = 80
  let gridStepMm = 2.54 // standard 100 mil grid (switchable to 1.27mm / 0.5mm)
  let cornerRadiusMm = 3
  let mountingHoles = true
  let showCopperPour = false
  let enableTeardrops = true

  // ── CAD Measuring Ruler & Custom Silkscreen State ───────────────────────────
  let pcbDimensions = [] // { id, x1, y1, x2, y2, distMm, dx, dy }
  let rulerStart = null
  let rulerCurrent = null

  let customSilkscreenTexts = [
    { id: 'txt-1', text: 'VER 1.0', xMm: 12, yMm: 72, layer: 'top', sizeMm: 2.0, rotation: 0 },
    { id: 'txt-2', text: 'JLCPCB / PCBWay', xMm: 80, yMm: 72, layer: 'top', sizeMm: 1.6, rotation: 0 }
  ]
  let selectedTextId = null

  // ── Auto-Router & Fab Estimator State ───────────────────────────────────────
  let isAutoRouting = false
  let autoRouteFeedback = ''
  let bomCostEstimate = { pcbFabCostUsd: 2, componentsCostUsd: 0, totalCostUsd: 2, areaCm2: 80, leadTimeDays: '2-3 Hari Kerja' }
  $: bomCostEstimate = estimatePcbBOMCost({ widthMm: boardWidthMm, heightMm: boardHeightMm }, pcbComponents)
  let activeHighlight = null
  $: activeHighlight = $activeDrcHighlight
  
  let zoom = 2.5 // scale factor (screen px per mm)
  let panX = 140
  let panY = 70
  let isPanning = false
  let panStartX = 0
  let panStartY = 0

  // ── PCB Tools & Layers ──────────────────────────────────────────────────────
  let activeTool = 'select' // 'select' | 'route' | 'via' | 'ruler' | 'text'
  let activeLayer = 'top' // 'top' (F.Cu - Red) | 'bottom' (B.Cu - Blue)
  let activeTraceWidth = 0.40 // mm (0.25, 0.40, 0.80, 1.20)

  // ── PCB Layout Data (Connected to Global Store) ──────────────────────────────
  let pcbComponents = []
  $: copperTraces = $copperTracesStore
  $: vias = $pcbViasStore
  $: thermalReliefs = showCopperPour ? generateThermalReliefs(pcbComponents, vias) : []
  let selectedCompId = null
  let selectedTraceId = null
  $: selectedCompObj = pcbComponents.find(c => c.instanceId === selectedCompId) || null

  $: teardrops = enableTeardrops ? generatePcbTeardrops(copperTraces, pcbComponents, vias) : []

  function handleRipUpNet(netId) {
    if (!netId) return
    ripUpNetTraces(netId)
    autoRouteFeedback = `⚡ Jalur Net "${netId}" berhasil dihapus (rip-up).`
    setTimeout(() => { if (autoRouteFeedback.includes(netId)) autoRouteFeedback = '' }, 3000)
  }

  async function handleExportModalAction(e) {
    const type = e.detail
    if (type === 'gerber-zip') triggerGerberDownload()
    else if (type === 'fabrication-zip') {
      await exportFabricationZipBundle({
        projectName: 'CircuitCraft',
        board: { widthMm: boardWidthMm, heightMm: boardHeightMm },
        pcbComponents,
        copperTraces,
        vias
      })
      exportSuccessMsg = 'Bundle Fabrikasi Lengkap (Gerber + CPL + BOM .zip) berhasil diunduh!'
    }
    else if (type === 'inspect-gerber') triggerGerberInspection()
    else if (type === 'kicad-pcb') triggerKiCadExport()
    else if (type === 'easyeda-json') triggerEasyEdaExport()
    else if (type === 'svg-top') triggerEtchingSvgExport('top', false)
    else if (type === 'svg-bottom') triggerEtchingSvgExport('bottom', false)
    else if (type === 'cpl-csv') triggerCplExport()
    else if (type === 'enclosure-stl') triggerEnclosureStlExport()
  }

  function triggerGerberInspection() {
    inspectedGerbers = generateGerberRS274X({ widthMm: boardWidthMm, heightMm: boardHeightMm }, pcbComponents, copperTraces, vias)
    showGerberInspector = true
  }

  function triggerKiCadExport() {
    exportSuccessMsg = exportKiCadPcbFile({ widthMm: boardWidthMm, heightMm: boardHeightMm }, pcbComponents, copperTraces, vias, cornerRadiusMm)
  }
  function triggerCplExport() {
    exportSuccessMsg = exportCplFile({ widthMm: boardWidthMm, heightMm: boardHeightMm }, pcbComponents)
  }
  function triggerEnclosureStlExport() {
    exportSuccessMsg = exportEnclosureStlFile({ widthMm: boardWidthMm, heightMm: boardHeightMm })
  }
  // ── Active Interactive Routing State ────────────────────────────────────────
  let routingStart = null // { pad, compId, xMm, yMm, netId }
  let routingCurrent = null // { xMm, yMm }

  // ── Ratsnest & Netlist State ────────────────────────────────────────────────
  let ratsnestLines = []
  let drcResults = { ok: true, unroutedCount: 0, totalNets: 0 }
  let showRatsnest = true
  let showSilkscreen = true
  let showTopCopper = true
  let showBottomCopper = true

  // ── Inspector & Modal State ─────────────────────────────────────────────────
  let showInspector = true
  let showExportModal = false
  let showEtchModal = false
  let showGerberInspector = false
  let inspectedGerbers = {}
  let exportSuccessMsg = ''

  $: if ($pcbModalRequest) {
    const req = $pcbModalRequest
    pcbModalRequest.set(null)
    if (req === 'export') showExportModal = true
    else if (req === 'etch') showEtchModal = true
    else if (req === 'inspector') showInspector = true
    else if (req === 'gerber') showGerberInspector = true
  }

  // ── Synchronize Components from Schematic ───────────────────────────────────
  $: {
    const rawComps = $compsStore
    const rawWires = $wiresStore
    const existingMap = new Map(pcbComponents.map(c => [c.instanceId, c]))
    
    let curX = 6
    let curY = 6
    let rowMaxH = 0
    const margin = 3

    pcbComponents = rawComps.map((sc) => {
      const existing = existingMap.get(sc.instanceId)
      const fp = getFootprintForComponent(sc)

      if (existing) {
        return {
          ...sc,
          xMm: existing.xMm,
          yMm: existing.yMm,
          rotation: existing.rotation || 0,
          footprint: fp
        }
      }

      const w = fp.widthMm || 20
      const h = fp.heightMm || 20

      if (curX + w + margin > boardWidthMm - margin && curX > 6) {
        curX = 6
        curY += rowMaxH + 6
        rowMaxH = 0
      }

      const compObj = {
        ...sc,
        xMm: Number((curX + w / 2).toFixed(2)),
        yMm: Number((curY + h / 2).toFixed(2)),
        rotation: 0,
        footprint: fp
      }

      curX += w + 6
      if (h > rowMaxH) rowMaxH = h

      return compObj
    })

    // Recompute ratsnest air-wires
    updateRatsnest()
  }

  // Reactive trigger for ratsnest when copper traces, vias, or board size change
  $: if (copperTraces || vias || boardWidthMm || boardHeightMm) {
    updateRatsnest()
  }

  function updateRatsnest() {
    ratsnestLines = generateRatsnestLines(pcbComponents, $wiresStore, copperTraces)
    drcResults = runPcbDrcCheck(
      { widthMm: boardWidthMm, heightMm: boardHeightMm },
      pcbComponents,
      copperTraces,
      vias,
      $wiresStore
    )
  }

  // ── Viewport Canvas Pan & Zoom Handlers ─────────────────────────────────────
  function handleWheel(e) {
    e.preventDefault()
    const zoomFactor = e.deltaY < 0 ? 1.15 : 0.87
    const newZoom = Math.min(Math.max(zoom * zoomFactor, 0.6), 9.0)
    
    const rect = e.currentTarget.getBoundingClientRect()
    const mouseX = e.clientX - rect.left
    const mouseY = e.clientY - rect.top

    panX = mouseX - (mouseX - panX) * (newZoom / zoom)
    panY = mouseY - (mouseY - panY) * (newZoom / zoom)
    zoom = newZoom
  }

  function startPan(e) {
    if (e.button === 1 || (e.button === 0 && e.altKey) || (e.button === 0 && e.shiftKey)) {
      isPanning = true
      panStartX = e.clientX - panX
      panStartY = e.clientY - panY
    }
  }

  function onMouseMove(e) {
    if (isPanning) {
      panX = e.clientX - panStartX
      panY = e.clientY - panStartY
      return
    }

    // Interactive routing cursor position with magnetic pad snap
    if (activeTool === 'route') {
      const rect = e.currentTarget.getBoundingClientRect()
      const rawX = (e.clientX - rect.left - panX) / zoom
      const rawY = (e.clientY - rect.top - panY) / zoom

      // Detect pad magnetic snap
      const nearPad = findSnapPad(rawX, rawY, 3.5)
      snappedPad = nearPad

      if (routingStart) {
        if (nearPad) {
          routingCurrent = { xMm: nearPad.xMm, yMm: nearPad.yMm }
        } else {
          const snapped = snapTo45Degrees(
            routingStart.xMm,
            routingStart.yMm,
            snapToPcbGrid(rawX, gridStepMm),
            snapToPcbGrid(rawY, gridStepMm)
          )
          routingCurrent = snapped
        }
      }
    }

    // Interactive CAD ruler measurement preview
    if (activeTool === 'ruler' && rulerStart) {
      const rect = e.currentTarget.getBoundingClientRect()
      const rawX = (e.clientX - rect.left - panX) / zoom
      const rawY = (e.clientY - rect.top - panY) / zoom
      rulerCurrent = {
        xMm: Number(snapToPcbGrid(rawX, gridStepMm).toFixed(2)),
        yMm: Number(snapToPcbGrid(rawY, gridStepMm).toFixed(2))
      }
    }
  }

  function stopPan() {
    isPanning = false
  }

  let canvasAreaEl

  function fitToBoard() {
    if (canvasAreaEl) {
      const rect = canvasAreaEl.getBoundingClientRect()
      const w = rect.width || 800
      const h = rect.height || 600
      const padding = 50
      const fitZoom = Math.max(1.0, Math.min(5.5, Math.min((w - padding * 2) / boardWidthMm, (h - padding * 2) / boardHeightMm)))
      zoom = Number(fitZoom.toFixed(2))
      panX = Math.round((w - boardWidthMm * zoom) / 2)
      panY = Math.round((h - boardHeightMm * zoom) / 2)
    } else {
      zoom = 2.8
      panX = 120
      panY = 60
    }
  }

  function resetView() {
    fitToBoard()
  }

  function autoArrangeComponents() {
    pushHistory()
    const res = computeAutoArrange(pcbComponents, boardWidthMm, boardHeightMm)
    pcbComponents = res.pcbComponents
    boardHeightMm = res.boardHeightMm
    updateRatsnest()
    fitToBoard()
  }
  // ── Footprint Dragging ──────────────────────────────────────────────────────
  let draggingComp = null
  let dragOffsetMm = { x: 0, y: 0 }

  function startDragComp(e, comp) {
    if (activeTool !== 'select') return
    e.stopPropagation()
    pushHistory()
    selectedCompId = comp.instanceId
    selectedTraceId = null

    const rect = e.currentTarget.ownerSVGElement.getBoundingClientRect()
    const mouseXmm = (e.clientX - rect.left - panX) / zoom
    const mouseYmm = (e.clientY - rect.top - panY) / zoom

    draggingComp = comp
    dragOffsetMm = {
      x: mouseXmm - comp.xMm,
      y: mouseYmm - comp.yMm
    }
  }

  function onBoardPointerMove(e) {
    if (draggingComp) {
      const rect = e.currentTarget.getBoundingClientRect()
      const mouseXmm = (e.clientX - rect.left - panX) / zoom
      const mouseYmm = (e.clientY - rect.top - panY) / zoom

      const newX = snapToPcbGrid(mouseXmm - dragOffsetMm.x, gridStepMm)
      const newY = snapToPcbGrid(mouseYmm - dragOffsetMm.y, gridStepMm)

      const fp = draggingComp.footprint || getFootprintForComponent(draggingComp)
      const isRotated90 = (draggingComp.rotation || 0) % 180 !== 0
      const boundW = isRotated90 ? (fp.heightMm || 20) : (fp.widthMm || 20)
      const boundH = isRotated90 ? (fp.widthMm || 20) : (fp.heightMm || 20)
      const halfW = boundW / 2
      const halfH = boundH / 2
      const margin = 2

      // Keep strictly within physical board outline
      draggingComp.xMm = Math.max(halfW + margin, Math.min(boardWidthMm - halfW - margin, newX))
      draggingComp.yMm = Math.max(halfH + margin, Math.min(boardHeightMm - halfH - margin, newY))
      
      pcbComponents = [...pcbComponents]
      updateRatsnest()
    }
  }

  function onBoardPointerUp() {
    if (draggingComp) {
      draggingComp = null
      updateRatsnest()
    }
  }

  function rotateSelectedComponent(deg = 90) {
    if (!selectedCompId) {
      if (pcbComponents.length > 0) {
        selectedCompId = pcbComponents[0].instanceId
      } else {
        return
      }
    }
    const comp = pcbComponents.find(c => c.instanceId === selectedCompId)
    if (comp) {
      pushHistory()
      comp.rotation = ((comp.rotation || 0) + deg) % 360
      pcbComponents = [...pcbComponents]
      updateRatsnest()
    }
  }

  // ── Pad Coordinate & Net Discovery Helpers ─────────────────────────────────
  let snappedPad = null

  function getPadNetId(comp, pad, padIndex = 0) {
    return getPadNetIdHelper(comp, pad, padIndex, pcbComponents, $wiresStore)
  }
  function findSnapPad(worldX, worldY, maxDistMm = 3.5) {
    return findSnapPadHelper(worldX, worldY, pcbComponents, maxDistMm)
  }
  $: routingDrcConflict = checkRoutingDrcConflict(routingStart, routingCurrent, activeTraceWidth, pcbComponents, $wiresStore)
  // ── Interactive Copper Trace Routing ────────────────────────────────────────
  const {
    handlePadClick, handleCanvasClick, handleCanvasContextMenu,
    deleteSelectedTrace, clearAllTraces, onKeyDown
  } = createPcbInteractionHandlers({
    getState: () => ({
      activeTool, activeLayer, activeTraceWidth, zoom, panX, panY, gridStepMm,
      boardWidthMm, boardHeightMm, routingStart, routingCurrent, rulerStart, snappedPad,
      selectedCompId, selectedTraceId
    }),
    setState: (patch) => {
      if ('activeTool' in patch) activeTool = patch.activeTool
      if ('activeLayer' in patch) activeLayer = patch.activeLayer
      if ('routingStart' in patch) routingStart = patch.routingStart
      if ('routingCurrent' in patch) routingCurrent = patch.routingCurrent
      if ('rulerStart' in patch) rulerStart = patch.rulerStart
      if ('rulerCurrent' in patch) rulerCurrent = patch.rulerCurrent
      if ('snappedPad' in patch) snappedPad = patch.snappedPad
      if ('selectedCompId' in patch) selectedCompId = patch.selectedCompId
      if ('selectedTraceId' in patch) selectedTraceId = patch.selectedTraceId
    },
    addDimension: (d) => { pcbDimensions = [...pcbDimensions, d] },
    addSilkscreenText: (t) => { customSilkscreenTexts = [...customSilkscreenTexts, t] },
    getPadNetId, updateRatsnest, rotateSelectedComponent
  })
  // ── Gerber & Export Triggers ────────────────────────────────────────────────
  async function triggerGerberDownload() {
    exportSuccessMsg = await exportGerberZipArchive({ widthMm: boardWidthMm, heightMm: boardHeightMm }, pcbComponents, copperTraces, vias)
  }
  function triggerEasyEdaExport() {
    exportSuccessMsg = exportEasyEdaFile({ widthMm: boardWidthMm, heightMm: boardHeightMm }, pcbComponents, copperTraces, vias)
  }
  function triggerEtchingSvgExport(layer = 'bottom', inverted = false) {
    exportSuccessMsg = exportEtchingSvgFile({ widthMm: boardWidthMm, heightMm: boardHeightMm }, pcbComponents, copperTraces, layer, inverted, vias)
  }
  // ── ⚡ 2-Layer Auto-Router Engine Trigger ────────────────────────────────────
  function triggerAutoRouter() {
    isAutoRouting = true
    autoRouteFeedback = ''
    setTimeout(() => {
      const res = autoRoutePcbNets(
        { widthMm: boardWidthMm, heightMm: boardHeightMm },
        pcbComponents,
        $wiresStore,
        copperTraces,
        vias,
        { traceWidthMm: activeTraceWidth }
      )
      if (res.newTraces.length > 0 || res.newVias.length > 0) {
        batchAddTracesAndVias(res.newTraces, res.newVias)
        autoRouteFeedback = `⚡ Auto-Router: Berhasil menghubungkan ${res.routedCount} jalur tembaga (${res.newTraces.length} segmen, ${res.newVias.length} via)!`
      } else {
        autoRouteFeedback = 'Auto-Router: Tidak ada jalur yang perlu dihubungkan atau semua netlist sudah terhubung sempurna.'
      }
      isAutoRouting = false
      setTimeout(() => { autoRouteFeedback = '' }, 6000)
    }, 200)
  }

  // ── Interactive DRC Highlight Marker Navigator ─────────────────────────────
  function highlightDrcIssue(issue) {
    if (issue && issue.item) {
      const x = issue.item.xMm ?? issue.item.x1 ?? (boardWidthMm / 2)
      const y = issue.item.yMm ?? issue.item.y1 ?? (boardHeightMm / 2)
      setDrcHighlight({ xMm: x, yMm: y, code: issue.code, message: issue.message })
      // Pan camera smoothly to center coordinate
      panX = 360 - x * zoom
      panY = 220 - y * zoom
    }
  }

  function returnToWiringView() {
    activeEditorView.set('wiring')
  }

  // ── Keyboard Shortcuts ──────────────────────────────────────────────────────
</script>

<svelte:window on:keydown={onKeyDown} />

<!-- Main PCB Studio Container -->
<div class="pcb-studio">
  
  <!-- 1. Modular Top Ribbon Toolbar -->
  <PcbRibbon
    {activeTool}
    {activeLayer}
    {activeTraceWidth}
    {gridStepMm}
    {isAutoRouting}
    {showInspector}
    on:back={returnToWiringView}
    on:tool-change={e => activeTool = e.detail}
    on:layer-change={e => activeLayer = e.detail}
    on:trace-width-change={e => activeTraceWidth = e.detail}
    on:grid-step-change={e => gridStepMm = e.detail}
    on:autoroute={triggerAutoRouter}
    on:open-3d={() => is3dViewerOpen.set(true)}
    on:open-etch={() => showEtchModal = true}
    on:rotate-selected={() => rotateSelectedComponent(90)}
    on:toggle-inspector={() => showInspector = !showInspector}
    on:open-export={() => showExportModal = true}
  />

  <!-- 2. Main Workspace Body (Canvas + Properties Panel) -->
  <div class="pcb-body">

    <!-- Interactive SVG PCB Canvas Container -->
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
    <div
      bind:this={canvasAreaEl}
      class="pcb-canvas-area"
      on:wheel={handleWheel}
      on:mousedown={startPan}
      on:mousemove={onMouseMove}
      on:mouseup={stopPan}
      on:click={handleCanvasClick}
      on:contextmenu={handleCanvasContextMenu}
    >
      <!-- Canvas SVG Surface -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <PcbBoardSvg
        {gridStepMm} {zoom} {panX} {panY}
        {boardWidthMm} {boardHeightMm} {cornerRadiusMm}
        {mountingHoles} {showSilkscreen} {showCopperPour}
        {showRatsnest} {showTopCopper} {showBottomCopper}
        {pcbComponents}
        copperTraces={$copperTracesStore} vias={$pcbViasStore}
        {ratsnestLines}
        {selectedCompId} {selectedTraceId}
        {routingStart}
        {activeLayer} {activeTraceWidth} {activeTool}
        {onBoardPointerMove} {onBoardPointerUp} {startDragComp} {handlePadClick}
        {getPadWorldPos}
        {thermalReliefs} {teardrops}
        {routingCurrent} {routingDrcConflict} {snappedPad}
        {customSilkscreenTexts} {selectedTextId}
        {pcbDimensions} {rulerStart} {rulerCurrent}
        {activeHighlight}
      />

      <PcbHudOverlays
        {autoRouteFeedback} {drcResults} {zoom} {activeTool}
        {routingDrcConflict} {routingStart}
        bind:showRatsnest bind:showSilkscreen bind:showTopCopper bind:showBottomCopper
        {fitToBoard} {resetView}
      />

    </div>

    <!-- Right Sidebar Inspector Panel -->
    {#if showInspector}
      <PcbInspector
        bind:boardWidthMm
        bind:boardHeightMm
        bind:cornerRadiusMm
        bind:includeMountHoles={mountingHoles}
        bind:showCopperPour
        bind:enableTeardrops
        activeHighlightedNet={$activeHighlightedNet}
        selectedComp={selectedCompObj}
        {selectedTraceId}
        copperTracesCount={copperTraces.length}
        viasCount={vias.length}
        dimensionsCount={pcbDimensions.length}
        customTextsCount={customSilkscreenTexts.length}
        {drcResults}
        {bomCostEstimate}
        on:close={() => showInspector = false}
        on:rotate-component={() => rotateSelectedComponent(90)}
        on:delete-selected-trace={deleteSelectedTrace}
        on:clear-all-traces={clearAllTraces}
        on:clear-dimensions={() => pcbDimensions = []}
        on:clear-texts={() => customSilkscreenTexts = []}
        on:rip-up-net={e => handleRipUpNet(e.detail)}
        on:toggle-teardrops={e => enableTeardrops = e.detail}
        on:auto-arrange={autoArrangeComponents}
        on:highlight-drc={e => highlightDrcIssue(e.detail)}
        on:open-export={() => showExportModal = true}
      />
    {/if}

  </div>

  <PcbExportModals
    bind:showExportModal bind:showGerberInspector bind:showEtchModal
    {inspectedGerbers} {boardWidthMm} {boardHeightMm}
    onExport={handleExportModalAction}
    onDownloadZip={triggerGerberDownload}
    onFlash={(msg) => exportSuccessMsg = msg}
  />

</div>


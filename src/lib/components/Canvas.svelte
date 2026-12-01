<script>
  import '$lib/styles/canvas.css'
  /**
   * Canvas v2 — all bugs fixed, all features implemented:
   * Bug fixes: #1 scale prop, #2 unified formula, #3 dup wire,
   *            #4 history reset, #5 path midpoint, #6 alt+pan
   * Features: multi-select, duplicate, auto-label, snap-to-pin,
   *           minimap, context menu, arrow nudge
   */
  import { onMount } from 'svelte'
  import CompNode    from './CompNode.svelte'
  import WireLayer   from './WireLayer.svelte'
  import CanvasSvgDefs from './canvas/CanvasSvgDefs.svelte'
  import CanvasDrawingSheet from './canvas/CanvasDrawingSheet.svelte'
  import { computeRubberBandSelection, computeProbeHover, computePinHoverHud } from '$lib/engine/canvas-probes.js'
  import CanvasStatusOverlays from './canvas/CanvasStatusOverlays.svelte'
  import { executeCanvasCtxAction, handleCanvasKeyDown } from '$lib/engine/canvas-ctx.js'
  import { computeBoundsViewport, editSheetTitlePrompt, createTouchHandlers, quickPlaceCanvasComp, panToCanvasComp } from '$lib/engine/canvas-viewport.js'
  import { createCanvasEventHandlers } from '$lib/engine/canvas-events.js'

  import {
    components, wires, labels, selection, multiSelection, activeTool,
    addComponent, addWire, addLabel, removeLabel, removeWire, removeComponent,
    updateLabel, updateComponent, updateWire, duplicateComponent, pushHistory,
    rotateComponent, rotateComponents, flipComponents,
    edaGridType, showDrawingSheet, showPowerFlow, activeHighlightedNet, getDiscoveredNets, highlightedWireIds as highlightedWireIdsStore,
    sheetConfig, updateSheetConfig,
    getConnectedWireIds, getUsedPins,
    autoConnectBus
  } from '$lib/store/diagram.js'

  import { findCompDef }                     from '$lib/data/components-db.js'
  import { pinPos, snap, nearestPin, allPinPositions } from '$lib/engine/geometry.js'
  import { findCompatiblePins }              from '$lib/engine/erc.js'
  import { showAlert, showConfirm, showPrompt } from '../store/dialog.js'

  // ── Public API exposed to parent via bind:api ─────────
  // Parent does: <Canvas bind:api={canvasRef}/>
  // then calls:  canvasRef?.fitView()
  export let api = {}
  export let isLightMode = false
  export let projectName = 'ESP32-S3 FI Diagnostic'

  $: Object.assign(api, {
    fitView, zoomIn, zoomOut, zoomToSelection,
    toggleGrid, toggleMinimap, toggleSheet,
    handleDrop, setWireColor, cancelWire,
    selectWire, selectComponent, getViewCenter,
    panToComponent, quickPlaceComponent
  })

  function getViewCenter() {
    return {
      x: Math.round((canvasW / 2 - vx) / vscale),
      y: Math.round((canvasH / 2 - vy) / vscale)
    }
  }

  function panToComponent(instanceId) {
    if (!containerEl) return
    panToCanvasComp($components.find(c => c.instanceId === instanceId), containerEl.offsetWidth || canvasW, containerEl.offsetHeight || canvasH, vscale, setViewport)
  }

  function quickPlaceComponent(compId) {
    return quickPlaceCanvasComp(compId, getViewCenter(), flashStatus)
  }

  // ── Viewport ──────────────────────────────────────────
  let vx = 0, vy = 0, vscale = 1
  let zoomPct = 100
  let svgEl, containerEl

  // Safe viewport setters — prevent NaN from propagating into SVG attributes
  function setViewport(x, y, s) {
    vx     = isFinite(x) ? x : 0
    vy     = isFinite(y) ? y : 0
    vscale = isFinite(s) && s > 0 ? s : 1
    zoomPct = Math.round(vscale * 100)
  }

  // ── BUG FIX #4: canvasW/H reactive via ResizeObserver ──
  let canvasW = 800, canvasH = 600
  let _ro = null
  function attachResizeObserver(el) {
    if (!el) return
    if (_ro) _ro.disconnect()
    _ro = new ResizeObserver(entries => {
      for (const entry of entries) {
        canvasW = entry.contentRect.width
        canvasH = entry.contentRect.height
      }
    })
    _ro.observe(el)
    canvasW = el.offsetWidth
    canvasH = el.offsetHeight
  }
  $: if (containerEl) attachResizeObserver(containerEl)

  // ── Wire drawing ──────────────────────────────────────
  let wireStart    = null   // { comp, pinId }
  let wireColor    = '#ef4444'
  let cursorWorld  = { x: 0, y: 0 }
  let snapTarget   = null   // { comp, pinId, pos } — Feature 4

  $: previewData = wireStart
    ? { fromComp: wireStart.comp, fromPinId: wireStart.pinId,
        cursorX: snapTarget ? snapTarget.pos.x : cursorWorld.x,
        cursorY: snapTarget ? snapTarget.pos.y : cursorWorld.y }
    : null

  $: compatiblePins = wireStart ? findCompatiblePins(wireStart.comp, wireStart.pinId, $components) : null
  $: activeWireSourceKey = wireStart ? `${wireStart.comp.instanceId}::${wireStart.pinId}` : null

  // Auto-label map — Feature 3
  const AUTO_LABELS = {
    SDA:'SDA', SCL:'SCL', MOSI:'MOSI', MISO:'MISO', SCK:'SCK',
    CS:'CS', TX:'TX', RX:'RX', TX0:'TX', RX0:'RX',
    VCC:'VCC', GND:'GND', '+':'VCC', '-':'GND',
    G1:'Batt', G2:'TPS', G3:'Temp', G4:'MIL', G5:'STR',
    G6:'IGN', G7:'INJ', G14:'Buzzer', G16:'K-RX', G17:'K-TX',
    G35:'MOSI', G36:'SCK', G37:'MISO', G38:'CS',
    DATA:'DATA', SIG:'Signal', IN:'IN', OUT:'OUT',
    TRIG:'TRIG', ECHO:'ECHO',
  }

  function autoLabel(fromPin, toPin) {
    return AUTO_LABELS[fromPin] ?? AUTO_LABELS[toPin] ?? fromPin ?? ''
  }

  // ── Pan & Selection / Hover / Context Menu State ──
  let panning = false, panStart = null
  let selBox = null
  $: selRect = selBox
    ? {
        x: Math.min(selBox.sx, selBox.ex),
        y: Math.min(selBox.sy, selBox.ey),
        w: Math.abs(selBox.ex - selBox.sx),
        h: Math.abs(selBox.ey - selBox.sy)
      }
    : null
  let probeHover = null
  let pinHoverHud = null
  let ctxMenu = null

  const { onMouseDown, onPinClick, onSelectNode, onNodeDragStart, onNodeDragged } = createCanvasEventHandlers({
    getState: () => ({ vx, vy, vscale, wireStart, snapTarget, wireColor, svgEl }),
    setState: (p) => {
      if ('panning' in p) panning = p.panning
      if ('panStart' in p) panStart = p.panStart
      if ('wireStart' in p) wireStart = p.wireStart
      if ('snapTarget' in p) snapTarget = p.snapTarget
      if ('selBox' in p) selBox = p.selBox
    },
    s2w, autoLabel
  })

  function finishRubberBand() {
    if (!selBox || !selBox.active) { selBox = null; return }
    const r = selRect
    if (r.w > 4 && r.h > 4) {
      const hitList = computeRubberBandSelection(r, $components, $wires)
      multiSelection.set(hitList)
      if (hitList.length === 1) selection.set(hitList[0])
    }
    selBox = null
  }

  let statusX = 0, statusY = 0
  function onMouseMove(e) {
    if (panning) return
    const w = s2w(e.clientX, e.clientY)
    cursorWorld = w
    statusX = Math.round(w.x); statusY = Math.round(w.y)
    if (selBox?.active) { selBox = { ...selBox, ex: w.x, ey: w.y }; return }
    if (wireStart) {
      snapTarget = nearestPin($components, w.x, w.y, 32, wireStart.comp.instanceId, wireStart.pinId) ?? null
    } else {
      snapTarget = null
    }
    probeHover = $showPowerFlow ? computeProbeHover(e, w, $components) : null
    pinHoverHud = (!wireStart && !selBox?.active && !$showPowerFlow)
      ? computePinHoverHud(e, w, $components, $wires)
      : null
  }

  function onMouseUp(e) {
    if (panning) return  // handled by onWindowMouseUp
    if (selBox?.active) finishRubberBand()
  }

  // Window-level mouse move — only active during pan to track mouse outside canvas
  function onWindowMouseMove(e) {
    if (!panning || !panStart) return
    const nx = e.clientX - panStart.x
    const ny = e.clientY - panStart.y
    if (isFinite(nx) && isFinite(ny)) { vx = nx; vy = ny }
  }

  function onWindowMouseUp() {
    if (panning) {
      panning = false; panStart = null
      window.removeEventListener('mousemove', onWindowMouseMove)
      window.removeEventListener('mouseup', onWindowMouseUp)
    }
    if (selBox?.active) selBox = null
  }

  // ── Wheel zoom ────────────────────────────────────────
  function onWheel(e) {
    e.preventDefault()
    const rect = containerEl.getBoundingClientRect()
    const mx = e.clientX - rect.left, my = e.clientY - rect.top
    const f  = e.deltaY < 0 ? 1.1 : 0.909
    const ns = Math.min(4, Math.max(0.12, vscale * f))
    if (!isFinite(ns) || ns <= 0) return
    setViewport(
      mx - (mx - vx) * (ns / vscale),
      my - (my - vy) * (ns / vscale),
      ns
    )
  }

  // ── Coordinate helpers ────────────────────────────────
  function s2w(sx, sy) {
    const r = containerEl?.getBoundingClientRect() ?? { left:0, top:0 }
    return { x:(sx - r.left - vx)/vscale, y:(sy - r.top - vy)/vscale }
  }

  // ── Zoom ──────────────────────────────────────────────
  function zoomIn()  { zoomBy(1.2)   }
  function zoomOut() { zoomBy(0.833) }
  export function fitView() {
    const cs = $components
    if (!cs.length) { setViewport(120, 60, 1); return }
    let minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity
    cs.forEach(c => {
      minX=Math.min(minX,c.x); minY=Math.min(minY,c.y)
      maxX=Math.max(maxX,c.x+c.width); maxY=Math.max(maxY,c.y+c.height)
    })
    if (!containerEl) return
    const cw = containerEl.offsetWidth  || canvasW
    const ch = containerEl.offsetHeight || canvasH
    if (!cw || !ch) return   // not rendered yet
    const pad=80
    const sw = maxX - minX + 1
    const sh = maxY - minY + 1
    if (sw <= 0 || sh <= 0) return
    const s = Math.min(2, Math.max(0.15, Math.min((cw-pad*2)/sw, (ch-pad*2)/sh)))
    setViewport(
      (cw - (maxX + minX) * s) / 2,
      (ch - (maxY + minY) * s) / 2,
      s
    )
  }

  function zoomBy(f) {
    if (!containerEl) return
    const cw = containerEl.offsetWidth  || canvasW
    const ch = containerEl.offsetHeight || canvasH
    if (!cw || !ch) return
    const ns = Math.min(4, Math.max(0.12, vscale * f))
    if (!isFinite(ns) || ns <= 0) return
    setViewport(
      cw/2 - (cw/2 - vx) * (ns / vscale),
      ch/2 - (ch/2 - vy) * (ns / vscale),
      ns
    )
  }

  // ── Grid & Sheet ───────────────────────────────────────
  function toggleGrid() {
    edaGridType.update(t => {
      if (t === 'dots') return 'lines'
      if (t === 'lines') return 'off'
      return 'dots'
    })
  }

  function toggleSheet() {
    showDrawingSheet.update(s => !s)
  }

  // ── Minimap ───────────────────────────────────────────
  let showMinimap = true
  function toggleMinimap() { showMinimap = !showMinimap }

  function onMinipan(e) {
    const { wx, wy } = e.detail
    if (!isFinite(wx) || !isFinite(wy)) return
    vx = canvasW/2 - wx * vscale
    vy = canvasH/2 - wy * vscale
  }

  // ── Drop from sidebar ─────────────────────────────────
  function handleDrop(compId, clientX, clientY) {
    const def = findCompDef(compId); if (!def) return
    let wx2, wy2
    if (clientX != null) {
      const w = s2w(clientX, clientY)
      wx2 = snap(w.x - (def.width ?? 120)/2)
      wy2 = snap(w.y - (def.height > 0 ? def.height/2 : 60))
    } else {
      wx2 = snap(120 + Math.random()*80)
      wy2 = snap(100 + Math.random()*80)
    }
    pushHistory()
    addComponent({ ...def, x:wx2, y:wy2 })
  }

  function setWireColor(c) { wireColor = c }

  // ── Pin click → wire (Feature 3: auto-label) ──────────
  function onCompContextMenu({ detail: { comp, e } }) {
    ctxMenu = { x: e.clientX, y: e.clientY, type:'component', target: comp }
  }

  function onCanvasContextMenu(e) {
    e.preventDefault()
    // Check if right-clicking a wire
    const el = document.elementFromPoint(e.clientX, e.clientY)
    const wireEl = el?.closest('[data-wire-id]') ?? el?.closest('.wire-grp')
    if (wireEl) {
      const wireId = wireEl.dataset.wireId
      const wire   = $wires.find(w => w.id === wireId)
      if (wire) { ctxMenu = { x:e.clientX, y:e.clientY, type:'wire', target:wire }; return }
    }
    ctxMenu = { x: e.clientX, y: e.clientY, type:'canvas', target: null }
  }

  function onCtxAction(e) {
    const saved = ctxMenu; ctxMenu = null
    executeCanvasCtxAction(e.detail, saved, { quickPlaceComponent, fitView, toggleGrid })
  }

  // ── Cancel wire ───────────────────────────────────────
  function cancelWire() { wireStart = null; snapTarget = null }

  // ── Net Highlighting & Connection Glow ──────────────────
  $: effectiveHighlightedWires = (() => {
    const ws = $wires
    const ids = new Set($highlightedWireIdsStore)
    const selWireId = $selection?.type === 'wire' ? $selection.id : null
    const selCompId = $selection?.type === 'component' ? $selection.id : null

    if ($activeHighlightedNet) {
      const discNets = getDiscoveredNets()
      const match = discNets.find(n => n.name === $activeHighlightedNet)
      if (match) {
        match.wires.forEach(w => ids.add(w.id))
      }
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
        if (w.fromComp === selCompId || w.toComp === selCompId) {
          ids.add(w.id)
        }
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
  })()

  export function selectWire(id) {
    selection.set({ id, type: 'wire' })
    const w = $wires.find(wire => wire.id === id)
    if (w) {
      const fc = $components.find(c => c.instanceId === w.fromComp)
      if (fc && containerEl) {
        const cw = containerEl.offsetWidth || canvasW
        const ch = containerEl.offsetHeight || canvasH
        setViewport(cw / 2 - fc.x * vscale, ch / 2 - fc.y * vscale, vscale)
      }
    }
  }

  export function selectComponent(id) {
    selection.set({ id, type: 'component' })
    const c = $components.find(comp => comp.instanceId === id)
    if (c && containerEl) {
      const cw = containerEl.offsetWidth || canvasW
      const ch = containerEl.offsetHeight || canvasH
      setViewport(cw / 2 - (c.x + c.width / 2) * vscale, ch / 2 - (c.y + c.height / 2) * vscale, vscale)
    }
  }

  // ── Feature #5: Used pins per component ───────────────
  // Passed to CompNode as a Set of used pinIds
  function usedPinsFor(instanceId) { return getUsedPins(instanceId) }

  // ── Feature #3: Inline rename ─────────────────────────
  // BUG FIX: store instanceId + component ref so position recomputes
  // reactively with vx/vy/vscale instead of computing once at click time
  let inlineEditId = null  // instanceId

  $: inlineEdit = (() => {
    if (!inlineEditId) return null
    const comp = $components.find(c => c.instanceId === inlineEditId)
    if (!comp) { inlineEditId = null; return null }
    const cpx = comp.x * vscale + vx
    const cpy = comp.y * vscale + vy
    return {
      instanceId: comp.instanceId,
      x: cpx + (comp.width * vscale) / 2,
      y: cpy + 20 * vscale,
      w: comp.width * vscale,
      label: comp.label
    }
  })()

  // Separate mutable label for the input (can't bind to $: derived directly)
  let inlineLabel = ''
  // BUG FIX: sync inlineLabel when a new inline edit session opens
  let _prevInlineEditId = null
  $: if (inlineEditId && inlineEditId !== _prevInlineEditId) {
    const comp = $components.find(c => c.instanceId === inlineEditId)
    if (comp) inlineLabel = comp.label
    _prevInlineEditId = inlineEditId
  }
  $: if (!inlineEditId) _prevInlineEditId = null

  function onNodeDblClick({ detail: { comp } }) {
    if (comp.theme === 'switch' || comp.id?.includes('switch') || comp.id?.includes('button')) {
      const nextState = comp.state === 'closed' ? 'open' : 'closed'
      updateComponent(comp.instanceId, { state: nextState })
      flashStatus(`⚡ Saklar ${comp.label || comp.name}: ${nextState === 'closed' ? 'ON (Sirkuit Tertutup)' : 'OFF (Terbuka)'}`)
      return
    }
    inlineLabel = comp.label
    inlineEditId = comp.instanceId
  }

  function commitInlineEdit() {
    if (!inlineEditId) return
    const val = inlineLabel?.trim()
    if (val) updateComponent(inlineEditId, { label: val })
    inlineEditId = null
  }

  // ── Feature #10: Zoom to selection (Shift+F) ──────────
  function zoomToSelection() {
    const ids = new Set()
    if ($selection?.type === 'component') ids.add($selection.id)
    $multiSelection.forEach(s => { if (s.type === 'component') ids.add(s.id) })
    const cs = $components.filter(c => ids.has(c.instanceId))
    if (!cs.length) { fitView(); return }
    const res = computeBoundsViewport(cs, containerEl?.offsetWidth || canvasW, containerEl?.offsetHeight || canvasH)
    if (res) setViewport(res.vx, res.vy, res.vscale)
  }

  // ── SVG drag/drop ─────────────────────────────────────
  function onDragOver(e) { e.preventDefault() }
  function onDrop(e) {
    e.preventDefault()
    const id = e.dataTransfer.getData('comp-id')
    if (id) handleDrop(id, e.clientX, e.clientY)
  }

  // ── Sheet Dimensions & Title Block ───────────────────
  $: sheetW = $sheetConfig?.size === 'A4' ? 2000 : 2400
  $: sheetH = $sheetConfig?.size === 'A4' ? 1350 : 1500
  $: innerW = sheetW - 40
  $: innerH = sheetH - 40
  $: tbX    = sheetW - 460
  $: tbY    = sheetH - 200

  function editSheetTitle() { return editSheetTitlePrompt($sheetConfig, projectName) }

  // ── Status ────────────────────────────────────────────
  $: compCount  = $components.length
  $: wireCount  = $wires.length
  $: multiCount = $multiSelection.length
  $: selInfo    = multiCount > 1
    ? `${multiCount} selected`
    : wireStart
    ? 'Click a pin to connect — Esc to cancel'
    : ''

  let statusFlash = ''
  function flashStatus(msg, color = '#4ade80') {
    statusFlash = msg
    statusFlashColor = color
    setTimeout(() => { if (statusFlash === msg) statusFlash = '' }, 3000)
  }
  let statusFlashColor = '#4ade80'

  // ── Keyboard (canvas-level) ───────────────────────────
  function onKeyDown(e) { handleCanvasKeyDown(e, { cancelWire, fitView, zoomIn, zoomOut, flashStatus, getInlineEditId: () => inlineEditId }) }

  const { onTouchStart, onTouchMove, onTouchEnd } = createTouchHandlers({
    getView: () => ({ vx, vy, vscale, containerEl }),
    setPos: (nx, ny) => { vx = nx; vy = ny },
    setViewport
  })

  // ── Safe viewport values for SVG (guard against NaN) ─────────
  $: svgVx     = isFinite(vx)     ? vx     : 0
  $: svgVy     = isFinite(vy)     ? vy     : 0
  $: svgVscale = isFinite(vscale) && vscale > 0 ? vscale : 1

  onMount(() => {
    if (!containerEl) {
      console.error('[Canvas] containerEl not ready in onMount')
      return
    }
    containerEl.addEventListener('wheel',       onWheel,            { passive: false })
    containerEl.addEventListener('mousedown',   onMouseDown,        { passive: false })
    containerEl.addEventListener('mousemove',   onMouseMove,        { passive: true  })
    containerEl.addEventListener('mouseup',     onMouseUp,          { passive: true  })
    containerEl.addEventListener('contextmenu', onCanvasContextMenu)
    containerEl.addEventListener('dragover',    onDragOver)
    containerEl.addEventListener('drop',        onDrop)

    setTimeout(fitView, 150)

    return () => {
      containerEl.removeEventListener('wheel',       onWheel)
      containerEl.removeEventListener('mousedown',   onMouseDown)
      containerEl.removeEventListener('mousemove',   onMouseMove)
      containerEl.removeEventListener('mouseup',     onMouseUp)
      containerEl.removeEventListener('contextmenu', onCanvasContextMenu)
      containerEl.removeEventListener('dragover',    onDragOver)
      containerEl.removeEventListener('drop',        onDrop)
    }
  })
</script>

<!-- Svelte 5: onkeydown / onmouseup (no colon) -->
<svelte:window onkeydown={onKeyDown} onmouseup={onWindowMouseUp}/>

<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<div
  class="canvas-wrap"
  class:light-mode={isLightMode}
  bind:this={containerEl}
  role="application"
  aria-label="Wiring diagram canvas"
  on:touchstart={onTouchStart}
  on:touchmove={onTouchMove}
  on:touchend={onTouchEnd}
>
  <svg
    bind:this={svgEl}
    width="100%" height="100%"
    xmlns="http://www.w3.org/2000/svg"
    class:cur-cross={$activeTool==='wire'}
    class:cur-text={$activeTool==='label'}
    class:cur-del={$activeTool==='delete'}
  >
    <CanvasSvgDefs {svgVx} {svgVy} {svgVscale} />

    <!-- Background -->
    {#if $edaGridType === 'dots'}
      <rect id="grid-bg" width="100%" height="100%" fill={isLightMode ? 'url(#grid-dots-light)' : 'url(#grid-dots)'}/>
    {:else if $edaGridType === 'lines'}
      <rect id="grid-bg" width="100%" height="100%" fill={isLightMode ? 'url(#grid-light)' : 'url(#grid-lg)'}/>
    {:else}
      <rect id="grid-bg" width="100%" height="100%" fill={isLightMode ? '#f8fafc' : '#0d0d1a'}/>
    {/if}

    <g transform="translate({svgVx},{svgVy}) scale({svgVscale})">
      <CanvasDrawingSheet {sheetW} {sheetH} {innerW} {innerH} {tbX} {tbY} {isLightMode} {projectName} {editSheetTitle} />

      <!-- Wires layer with active net highlight and scale -->
      <WireLayer components={$components} {previewData} {wireColor} snapTargetPin={snapTarget} highlightedWireIds={effectiveHighlightedWires} scale={svgVscale}/>

      <!-- Labels -->
      {#each $labels as lbl (lbl.id)}
        {@const sel = $selection?.id === lbl.id}
        <!-- svelte-ignore a11y-no-static-element-interactions -->
        <text
          x={lbl.x} y={lbl.y}
          font-size={lbl.fontSize ?? 14}
          fill={lbl.color ?? '#facc15'}
          font-weight="600"
          font-family="-apple-system, sans-serif"
          class="lbl-node"
          class:lbl-sel={sel}
          on:mousedown={(e) => {
            if ($activeTool==='delete') { removeLabel(lbl.id); return }
            selection.set({ id:lbl.id, type:'label' })
            e.stopPropagation()
            // Feature: drag label directly on canvas
            if ($activeTool === 'select') {
              const startX = e.clientX, startY = e.clientY
              const origX = lbl.x, origY = lbl.y
              let moved = false
              function onLblMove(me) {
                const dx = (me.clientX - startX) / vscale
                const dy = (me.clientY - startY) / vscale
                if (!moved && Math.hypot(dx, dy) > 3) { pushHistory(); moved = true }
                if (moved) updateLabel(lbl.id, { x: snap(origX + dx), y: snap(origY + dy) })
              }
              function onLblUp() {
                window.removeEventListener('mousemove', onLblMove)
                window.removeEventListener('mouseup', onLblUp)
              }
              window.addEventListener('mousemove', onLblMove)
              window.addEventListener('mouseup', onLblUp)
            }
          }}
          role="button" tabindex="0"
        >{lbl.text}</text>
      {/each}

      <!-- Components -->
      {#each $components as comp (comp.instanceId)}
        <CompNode
          {comp}
          scale={svgVscale}
          {isLightMode}
          {compatiblePins}
          {activeWireSourceKey}
          selected={$selection?.id === comp.instanceId && $selection?.type === 'component'}
          inMultiSel={$multiSelection.some(s => s.id === comp.instanceId)}
          usedPins={usedPinsFor(comp.instanceId)}
          on:pinclick={onPinClick}
          on:selectnode={onSelectNode}
          on:dragstart={onNodeDragStart}
          on:dragged={onNodeDragged}
          on:dblclick={onNodeDblClick}
          on:contextmenu={onCompContextMenu}
        />
      {/each}

      <!-- Feature 1: rubber-band selection box -->
      {#if selRect && selBox?.active && selRect.w > 2}
        <rect
          x={selRect.x} y={selRect.y}
          width={selRect.w} height={selRect.h}
          fill="rgba(79,156,249,0.06)"
          stroke="#4f9cf9" stroke-width={1/svgVscale}
          stroke-dasharray="{4/svgVscale},{3/svgVscale}"
          pointer-events="none"
        />
      {/if}
    </g>
  </svg>

  <!-- Status bar -->
  <CanvasStatusOverlays
    {statusX} {statusY} {compCount} {wireCount} {selInfo} {statusFlash} {statusFlashColor}
    {zoomPct} {probeHover} {pinHoverHud} {showMinimap} {vx} {vy} {vscale}
    cw={canvasW} ch={canvasH} canvasW={canvasW} canvasH={canvasH} {ctxMenu}
    {onMinipan} {onCtxAction}
  />

  <!-- Feature #3: Inline rename overlay -->
  {#if inlineEdit}
    <!-- svelte-ignore a11y-autofocus -->
    <input
      class="inline-edit"
      style="left:{inlineEdit.x}px; top:{inlineEdit.y}px; width:{inlineEdit.w}px; transform:translateX(-50%)"
      bind:value={inlineLabel}
      autofocus
      on:blur={commitInlineEdit}
      on:keydown={(e) => {
        if (e.key === 'Enter') commitInlineEdit()
        if (e.key === 'Escape') { inlineEditId = null }
        e.stopPropagation()
      }}
    />
  {/if}
</div>


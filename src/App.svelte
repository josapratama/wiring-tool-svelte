<script>
  import '$lib/styles/app-shell.css'
  import CadHeader       from '$lib/components/header/CadHeader.svelte'
  import SchematicToolbar from '$lib/components/toolbar/SchematicToolbar.svelte'
  import SheetTabs       from '$lib/components/toolbar/SheetTabs.svelte'
  import Canvas          from '$lib/components/Canvas.svelte'
  import Sidebar         from '$lib/components/Sidebar.svelte'
  import PropertiesPanel from '$lib/components/PropertiesPanel.svelte'
  import AppModals from '$lib/components/AppModals.svelte'
  import { showAlert, showConfirm } from '$lib/store/dialog.js'
  import { TEMPLATES }   from '$lib/store/templates.js'
  import {
    loadDiagram, clearDiagram, getDiagram, getNetlist,
    activeTool, undo, redo, pushHistory,
    selection, multiSelection, routingMode,
    components as compsStore, wires as wiresStore,
    copperTraces as tracesStore, pcbVias as viasStore, pcbBoardConfig as boardConfigStore,
    duplicateComponent, duplicateComponents, rotateComponent, rotateComponents,
    flipComponentX, flipComponentY, flipComponents,
    edaGridType, showDrawingSheet, showPowerFlow, sheetConfig, updateSheetConfig,
    removeComponent, removeComponents,
    removeWire, removeLabel,
    getAutoSave, clearAutoSave, initAutoSave,
    renderMode, toggleRenderMode, activeEditorView, setActiveEditorView,
    is3dViewerOpen, isSerialMonitorOpen, addComponent, addWire,
    autoColorPowerRails, sheets, getAllSheetsMerged
  } from '$lib/store/diagram.js'
  import { runERC }      from '$lib/engine/erc.js'
  import { onMount }     from 'svelte'

  // ── State Variables ───────────────────────────────────────────────────────
  let canvasRef = {}
  let projectName = 'ESP32-S3 FI Diagnostic'
  let isLightMode = false
  let activeColor = '#ef4444'

  // Modals state
  let showERCModal = false
  let showCodeGenModal = false
  let showWokwiModal = false
  let showQuickPalette = false
  let showBomModal = false
  let showStats = false
  let showShortcuts = false
  let showSnapshotModal = false
  let showCustomCompModal = false
  let showScopeModal = false
  let showCalcModal = false
  let showSnippetsModal = false
  let showPinoutModal = false
  let showDiffModal = false
  let diffInitialSnapshotId = null

  // Layout sidebars & status flash
  let showLeftSidebar = true
  let showRightSidebar = true
  let flashMsg = ''

  function flash(msg) {
    flashMsg = msg
    setTimeout(() => { if (flashMsg === msg) flashMsg = '' }, 2800)
  }

  function toggleLeftSidebar() { showLeftSidebar = !showLeftSidebar }
  function toggleRightSidebar() { showRightSidebar = !showRightSidebar }

  // ── CAD Quick Actions ─────────────────────────────────────────────────────
  function setTool(id) {
    activeTool.set(id)
    if (id !== 'wire') canvasRef.cancelWire?.()
  }

  function pickColor(c) {
    activeColor = c
    canvasRef.setWireColor?.(c)
  }

  function placeGND() {
    canvasRef.quickPlaceComponent?.('gnd-flag')
    flash('Net Flag GND diletakkan (⏚) ✓')
  }

  function placeVCC(id = 'vcc-flag') {
    canvasRef.quickPlaceComponent?.(id)
    flash('Power Port diletakkan (▲) ✓')
  }

  function selectAll() {
    multiSelection.set($compsStore.map(c => ({ id: c.instanceId, type: 'component' })))
    flash(`Semua komponen dipilih (${$compsStore.length})`)
  }

  function doRotate(deg = 90) {
    const ms = $multiSelection
    if (ms.length > 1) {
      rotateComponents(ms.filter(s => s.type === 'component').map(s => s.id), deg)
    } else if ($selection?.type === 'component') {
      rotateComponent($selection.id, deg)
    }
  }

  function doFlipX() {
    const ms = $multiSelection
    if (ms.length > 1) {
      flipComponents(ms.filter(s => s.type === 'component').map(s => s.id), 'x')
    } else if ($selection?.type === 'component') {
      flipComponentX($selection.id)
    }
    flash('Flip Horizontal (X) ✓')
  }

  function doFlipY() {
    const ms = $multiSelection
    if (ms.length > 1) {
      flipComponents(ms.filter(s => s.type === 'component').map(s => s.id), 'y')
    } else if ($selection?.type === 'component') {
      flipComponentY($selection.id)
    }
    flash('Flip Vertical (Y) ✓')
  }

  function doDelete() {
    const ms = $multiSelection
    if (ms.length > 1) {
      removeComponents(ms.filter(s => s.type === 'component').map(s => s.id))
      return
    }
    const s = $selection
    if (!s) return
    if (s.type === 'component') removeComponent(s.id)
    else if (s.type === 'wire') removeWire(s.id)
    else if (s.type === 'label') removeLabel(s.id)
  }

  function toggleTheme() {
    isLightMode = !isLightMode
    try { localStorage.setItem('wiretool_theme', isLightMode ? 'light' : 'dark') } catch {}
    flash(isLightMode ? '☀️ Light Mode diaktifkan' : '🌙 Dark Mode diaktifkan')
  }

  import { createAppActions, computeDiagramStats } from '$lib/services/app-actions.js'
  const {
    insertCircuitSnippet, exportJSON, importJSON, exportSVG, exportPNG,
    exportNetlist, exportBOM, shareDiagramLink, printDiagram,
    triggerPcbExport, triggerPcbInspector, triggerPcbEtch, openSimulatorLab,
    handleExportPlatformIO, handleExportKiCadSchematic, handleExportMarkdownGuide, handleExportDocPack
  } = createAppActions({
    getProjectName: () => projectName,
    setProjectName: (v) => { projectName = v },
    getCanvasRef: () => canvasRef,
    getIsLightMode: () => isLightMode,
    openBomModal: () => { showBomModal = true },
    setShowWokwi: (v) => { showWokwiModal = v },
    flash,
    showAlert
  })
  // Reactive ERC analysis (supports multi-sheet when > 1 sheet)
  $: ercResult = (() => {
    const _c = $compsStore
    const _w = $wiresStore
    if ($sheets.length > 1) {
      const merged = getAllSheetsMerged()
      return runERC(merged.components, merged.wires)
    }
    return runERC(_c, _w)
  })()

  // ── Import / Export Utilities ─────────────────────────────────────────────
  function handleMenuAction(actionEvent) {
    const action = typeof actionEvent === 'object' && actionEvent !== null ? (actionEvent.name || actionEvent.id || actionEvent) : actionEvent
    const payload = typeof actionEvent === 'object' && actionEvent !== null ? actionEvent.payload : null

    switch (action) {
      case 'new':
      case 'new-diagram': handleClearDiagram(); break
      case 'open':
      case 'open-json': importJSON(); break
      case 'save':
      case 'save-json': exportJSON(); break
      case 'open-snapshots': showSnapshotModal = true; break
      case 'open-diff': showDiffModal = true; break
      case 'export-doc-pack': handleExportDocPack(); break
      case 'export-platformio':
      case 'platformio-zip': handleExportPlatformIO(); break
      case 'kicad-sch':
      case 'export-kicad-sch': handleExportKiCadSchematic(); break
      case 'markdown-guide':
      case 'export-markdown-guide': handleExportMarkdownGuide(); break
      case 'open-pinout': showPinoutModal = true; break
      case 'open-custom-comp': showCustomCompModal = true; break
      case 'open-bom':
      case 'export-bom': exportBOM(); break
      case 'open-wokwi-modal':
      case 'wokwi': showWokwiModal = true; break
      case 'export-json': exportJSON(); break
      case 'export-svg': exportSVG(); break
      case 'export-png': exportPNG(); break
      case 'export-csv':
      case 'export-netlist': exportNetlist(); break
      case 'clear-diagram': handleClearDiagram(); break
      case 'print': printDiagram(); break
      case 'share':
      case 'share-link': shareDiagramLink(); break
      case 'undo': undo(); break
      case 'redo': redo(); break
      case 'select-all': selectAll(); break
      case 'delete': doDelete(); break
      case 'rotate': doRotate(payload || 90); break
      case 'flip-x': doFlipX(); break
      case 'flip-y': doFlipY(); break
      case 'auto-color-rails': handleAutoColorRails(); break
      case 'place-wire':
      case 'tool-wire': setTool('wire'); break
      case 'place-label':
      case 'tool-label': setTool('label'); break
      case 'place-gnd': placeGND(); break
      case 'place-vcc': placeVCC(payload || 'vcc-flag'); break
      case 'place-quick':
      case 'open-quick-palette': showQuickPalette = true; break
      case 'fit-view': canvasRef.fitView?.(); break
      case 'zoom-in': canvasRef.zoomIn?.(); break
      case 'zoom-out': canvasRef.zoomOut?.(); break
      case 'toggle-grid': canvasRef.toggleGrid?.(); break
      case 'toggle-sheet': canvasRef.toggleSheet?.(); break
      case 'toggle-theme': toggleTheme(); break
      case 'toggle-minimap': canvasRef.toggleMinimap?.(); break
      case 'toggle-left-sidebar': toggleLeftSidebar(); break
      case 'toggle-right-sidebar': toggleRightSidebar(); break
      case 'open-erc':
      case 'run-erc': showERCModal = true; break
      case 'open-codegen':
      case 'run-codegen': showCodeGenModal = true; break
      case 'open-simulator':
      case 'run-simulator': openSimulatorLab(); break
      case 'open-3d':
      case 'open-3d-view': is3dViewerOpen.set(true); break
      case 'open-serial':
      case 'open-serial-monitor': isSerialMonitorOpen.set(true); break
      case 'open-oscilloscope': showScopeModal = true; break
      case 'open-calc': showCalcModal = true; break
      case 'open-snippets': showSnippetsModal = true; break
      case 'pcb-inspector':
      case 'open-pcb-inspector': triggerPcbInspector(); break
      case 'shortcuts':
      case 'open-help': showShortcuts = true; break
      case 'circuit-stats':
      case 'open-stats': showStats = true; break
      case 'about':
        showAlert({
          title: 'EasyEDA Web Schematic',
          message: 'Aplikasi schematic CAD berbasis web yang dilengkapi dengan Dot Grid, Drawing Sheet CAD, EELib, Design Manager (Net & Part inspector), rotasi & flip komponen, serta export Netlist & BOM.',
          icon: '✨'
        })
        break
    }
  }

  function handleExportAction(type) {
    switch (type) {
      case 'pcb-export':
      case 'gerber-zip': triggerPcbExport(); break
      case 'pcb-etch': triggerPcbEtch(); break
      case 'json': exportJSON(); break
      case 'svg': exportSVG(); break
      case 'png': exportPNG(); break
      case 'csv':
      case 'netlist': exportNetlist(); break
      case 'bom': exportBOM(); break
      case 'doc-pack': handleExportDocPack(); break
      case 'platformio-zip':
      case 'platformio': handleExportPlatformIO(); break
      case 'kicad-sch':
      case 'export-kicad-sch': handleExportKiCadSchematic(); break
      case 'markdown-guide':
      case 'export-markdown-guide': handleExportMarkdownGuide(); break
      case 'wokwi': showWokwiModal = true; break
      case 'share':
      case 'share-link': shareDiagramLink(); break
      case 'print': printDiagram(); break
    }
  }

  // ── Statistics Calculation ────────────────────────────────────────────────
  $: statsData = computeDiagramStats($compsStore, $wiresStore)

  // ── Multi-Voltage Power Rail Color Coder ─────────────────────────────────
  async function handleAutoColorRails() {
    const updated = autoColorPowerRails()
    if (updated > 0) {
      await showAlert({
        title: 'Power Rails Diselaraskan',
        message: `Berhasil mewarnai ${updated} kabel net berdasarkan level tegangan dan bus (12V Ungu, 5V Merah, 3.3V Oranye, GND Hitam, I2C Biru/Kuning).`,
        icon: '🎨'
      })
    } else {
      await showAlert({
        title: 'Power Rails',
        message: 'Semua kabel sudah sesuai dengan warna level tegangannya atau belum ada kabel terhubung.',
        icon: 'ℹ️'
      })
    }
  }

  import { createAppKeyHandler } from '$lib/services/app-shortcuts.js'
  const onKeyDown = createAppKeyHandler({
    openQuickPalette: () => { showQuickPalette = true },
    toggleShortcuts: () => { showShortcuts = !showShortcuts },
    closeAllModals: () => {
      showShortcuts = false; showStats = false; showERCModal = false
      showCodeGenModal = false; showWokwiModal = false; showQuickPalette = false
    },
    selectAll, doFlipX, doFlipY, placeVCC, placeGND, doRotate, doDelete, setTool,
    getCanvasRef: () => canvasRef
  })

  function handleDrop(compId, cx, cy) { canvasRef.handleDrop?.(compId, cx, cy) }

  // ── Template Loader ───────────────────────────────────────────────────────
  async function loadTemplate(key) {
    const t = TEMPLATES[key]
    if (!t) return
    const cs = $compsStore
    if (cs.length > 0) {
      const ok = await showConfirm({
        title: 'Muat Template Baru?',
        message: `Buka template "${t.label}"?\nDiagram kerja saat ini akan digantikan.`,
        confirmText: 'Muat Template',
        cancelText: 'Batal',
        icon: '📋'
      })
      if (!ok) return
    }
    loadDiagram({ components: t.components, wires: t.wires, labels: [] })
    projectName = t.label
    setTimeout(() => canvasRef.fitView?.(), 150)
  }

  async function handleClearDiagram() {
    const ok = await showConfirm({
      title: 'Kosongkan Seluruh Diagram?',
      message: 'Semua komponen dan kabel di kanvas saat ini akan dihapus bersih.',
      confirmText: 'Ya, Kosongkan',
      cancelText: 'Batal',
      danger: true,
      icon: '🗑️'
    })
    if (ok) {
      pushHistory()
      clearDiagram()
      flash('Diagram dikosongkan ✓')
    }
  }

  // ── Lifecycle & Auto-Save ─────────────────────────────────────────────────
  onMount(async () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      showLeftSidebar = false
      showRightSidebar = false
    }

    try {
      const savedTheme = localStorage.getItem('wiretool_theme')
      if (savedTheme === 'light') isLightMode = true
    } catch {}

    // Check shared URL hash
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#data=')) {
      try {
        const b64 = window.location.hash.slice(6)
        const jsonStr = decodeURIComponent(escape(atob(b64)))
        const parsed = JSON.parse(jsonStr)
        if (parsed.components && parsed.wires) {
          if (parsed.project) projectName = parsed.project
          loadDiagram(parsed)
          if (parsed.sheetConfig) updateSheetConfig(parsed.sheetConfig)
          clearAutoSave()
          initAutoSave()
          setTimeout(() => canvasRef.fitView?.(), 150)
          flash('Diagram berhasil dimuat dari link bersama 🔗')
          return
        }
      } catch (err) {
        console.error('Failed to parse share link:', err)
      }
    }

    const saved = getAutoSave()
    if (saved && saved.components?.length) {
      const ok = await showConfirm({
        title: 'Pulihkan Diagram Otomatis?',
        message: `Ditemukan diagram tersimpan otomatis (${saved.components.length} komponen, ${saved.wires?.length ?? 0} kabel).\nApakah Anda ingin memulihkan diagram sesi terakhir ini?`,
        confirmText: 'Pulihkan Diagram',
        cancelText: 'Abaikan (Mulai Baru)',
        icon: '💾'
      })
      if (ok) {
        if (saved.project) projectName = saved.project
        loadDiagram(saved)
        clearAutoSave()
        initAutoSave()
        setTimeout(() => canvasRef.fitView?.(), 150)
        return
      } else {
        clearAutoSave()
      }
    }
    initAutoSave()
    loadTemplate('esp32s3-fi')
  })
  function handleQuickAction(e) {
    const act = e.detail
    if (act === 'erc') showERCModal = true
    else if (act === 'pcb') setActiveEditorView('pcb')
    else if (act === 'schematic') setActiveEditorView('schematic')
    else if (act === '3d') is3dViewerOpen.set(true)
    else if (act === 'bom') showBomModal = true
    else if (act === 'serial') isSerialMonitorOpen.set(true)
    else if (act === 'codegen') showCodeGenModal = true
    else if (act === 'pinout') showPinoutModal = true
    else if (act === 'calc') showCalcModal = true
    else if (act === 'stats') showStats = true
    else if (act === 'help') showShortcuts = true
  }
</script>

<svelte:window on:keydown={onKeyDown} />

<div class="app" class:light-app={isLightMode}>
  <!-- CAD HEADER: EasyEDA MENU RIBBON & ACTIONS -->
  <CadHeader
    bind:projectName
    activeEditorView={$activeEditorView}
    renderMode={$renderMode}
    {ercResult}
    {showLeftSidebar}
    {showRightSidebar}
    {isLightMode}
    {flashMsg}
    on:toggle-left-sidebar={toggleLeftSidebar}
    on:toggle-right-sidebar={toggleRightSidebar}
    on:switch-view={e => setActiveEditorView(e.detail)}
    on:toggle-render-mode={toggleRenderMode}
    on:menu-action={e => handleMenuAction(e.detail)}
    on:export-action={e => handleExportAction(e.detail)}
    on:open-quick-palette={() => showQuickPalette = true}
    on:open-erc={() => showERCModal = true}
    on:open-codegen={() => showCodeGenModal = true}
    on:open-simulator={openSimulatorLab}
    on:open-serial={() => isSerialMonitorOpen.set(true)}
    on:open-calc={() => showCalcModal = true}
    on:open-snippets={() => showSnippetsModal = true}
    on:open-pinout={() => showPinoutModal = true}
    on:open-pcb-inspector={triggerPcbInspector}
  />

  <div class="body">
    <!-- LEFT SIDEBAR (EELib & DESIGN MANAGER) -->
    {#if showLeftSidebar && $activeEditorView === 'wiring'}
      <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
      <div class="drawer-backdrop left-bd" on:click={() => showLeftSidebar = false}></div>
      <div class="sidebar-wrapper left-wrap">
        <div class="mobile-sidebar-head">
          <span>📦 Library & Manager</span>
          <button class="drawer-close-btn" on:click={() => showLeftSidebar = false}>✕</button>
        </div>
        <Sidebar onDrop={handleDrop} onFocusComp={(id) => canvasRef.panToComponent?.(id)}/>
      </div>
    {/if}

    <!-- CANVAS COLUMN -->
    <div class="canvas-col">
      <!-- TIER 2: CAD ACTION TOOLSTRIP (Schematic Mode) -->
      {#if $activeEditorView === 'wiring'}
        <SchematicToolbar
          curTool={$activeTool}
          routingMode={$routingMode}
          {activeColor}
          edaGridType={$edaGridType}
          showDrawingSheet={$showDrawingSheet}
          showPowerFlow={$showPowerFlow}
          {isLightMode}
          on:set-tool={e => setTool(e.detail)}
          on:place-gnd={placeGND}
          on:place-vcc={e => placeVCC(e.detail)}
          on:set-routing-mode={e => routingMode.set(e.detail)}
          on:change-color={e => pickColor(e.detail)}
          on:auto-color-rails={handleAutoColorRails}
          on:rotate={e => doRotate(e.detail)}
          on:flip-x={doFlipX}
          on:flip-y={doFlipY}
          on:toggle-grid={() => canvasRef.toggleGrid?.()}
          on:toggle-sheet={() => canvasRef.toggleSheet?.()}
          on:toggle-probe={() => showPowerFlow.update(v => !v)}
          on:share-link={shareDiagramLink}
          on:toggle-minimap={() => canvasRef.toggleMinimap?.()}
          on:toggle-theme={toggleTheme}
          on:undo={undo}
          on:redo={redo}
          on:fit-view={() => canvasRef.fitView?.()}
          on:zoom-in={() => canvasRef.zoomIn?.()}
          on:zoom-out={() => canvasRef.zoomOut?.()}
        />
      {/if}

      <!-- CANVAS OR PCB STUDIO -->
      {#if $activeEditorView === 'pcb'}
        {#await import('$lib/components/PcbLayoutView.svelte') then { default: PcbLayoutView }}
          <PcbLayoutView />
        {/await}
      {:else}
        <Canvas bind:api={canvasRef} {isLightMode} {projectName}/>
        <SheetTabs {isLightMode} />
      {/if}
    </div>

    <!-- RIGHT SIDEBAR (PROPERTIES & TEMPLATES) -->
    {#if showRightSidebar && $activeEditorView === 'wiring'}
      <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
      <div class="drawer-backdrop right-bd" on:click={() => showRightSidebar = false}></div>
      <aside class="rsb sidebar-wrapper right-wrap">
        <div class="rsb-head">
          <span>Properties</span>
          <button class="drawer-close-btn" on:click={() => showRightSidebar = false}>✕</button>
        </div>
        <PropertiesPanel/>

        <!-- Templates -->
        <div class="tpls">
          <div class="tpls-title">Quick Templates</div>
          {#each Object.entries(TEMPLATES) as [key, t]}
            <button class="tpl-btn" on:click={() => loadTemplate(key)}>
              <span>{t.icon}</span><span>{t.label}</span>
            </button>
          {/each}
        </div>
      </aside>
    {/if}
  </div>

  <AppModals
    bind:showStats {statsData}
    bind:showShortcuts
    bind:showERCModal {ercResult}
    bind:showCodeGenModal
    bind:showWokwiModal
    bind:showQuickPalette
    bind:showBomModal
    bind:showSnapshotModal
    bind:showDiffModal
    bind:diffInitialSnapshotId
    bind:showCustomCompModal
    bind:showScopeModal
    bind:showCalcModal
    bind:showSnippetsModal
    bind:showPinoutModal
    {projectName} {canvasRef} {flash} {handleQuickAction} {insertCircuitSnippet}
  />
</div>


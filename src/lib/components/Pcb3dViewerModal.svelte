<script>
  import '$lib/styles/pcb-3d-modal.css'
  /**
   * ─────────────────────────────────────────────────────────────────────────────
   * Pcb3dViewerModal.svelte — Interactive 3D WebGL PCB & Hardware Visualizer
   * ─────────────────────────────────────────────────────────────────────────────
   * High-fidelity 3D hardware rendering engine built on Three.js WebGL.
   * 
   * Features:
   *  • 3D FR-4 Substrate with realistic thickness, solder mask colorways, and rounded corners
   *  • Plated copper traces (Top F.Cu & Bottom B.Cu) with metallic sheen
   *  • Real drilled through-hole vias and pad barrels
   *  • Procedural 3D Electronic Components:
   *      - ESP32 RF Shield module with antenna trace
   *      - Dual-in-line (DIP) IC chips with silver pin leads
   *      - Carbon film resistors with color identification bands
   *      - High-luminescence LEDs with bloom emissive glow
   *      - Dual-row and single-row gold pin headers
   *      - OLED / LCD graphic display glass panels
   *  • Studio Lighting with multi-point key, fill, and rim lights
   *  • Interactive Orbit, Pan, and Smooth Zoom Camera Controls
   *  • Exploded View mode (Z-axis stack layer separation)
   *  • High-Resolution CAD Screenshot Capture
   * ─────────────────────────────────────────────────────────────────────────────
   */
  import { onMount, onDestroy } from 'svelte'
  import * as THREE from 'three'
  import {
    pcbBoardConfig,
    copperTraces,
    pcbVias,
    components as compsStore,
    is3dViewerOpen
  } from '$lib/store/diagram.js'
  import { getFootprintForComponent } from '$lib/engine/pcb-engine.js'

  export let onClose = () => { is3dViewerOpen.set(false) }

  // ── DOM Canvas Container ──────────────────────────────────────────────────
  let canvasContainer
  let renderer = null
  let scene = null
  let camera = null
  let animationFrameId = null

  // ── 3D Scene Groups ───────────────────────────────────────────────────────
  let rootGroup = null
  let boardMesh = null
  let topTracesGroup = null
  let bottomTracesGroup = null
  let viasGroup = null
  let componentsGroup = null
  let silkscreenGroup = null

  // ── Viewer Display Settings ───────────────────────────────────────────────
  let soldermaskColor = $pcbBoardConfig.soldermaskColor || 'green'
  let showTopCopper = true
  let showBottomCopper = true
  let showComponents = true
  let showSilkscreen = true
  let autoRotate = false
  let autoRotateSpeed = 1.0
  let isWireframe = false
  let explodedZ = 0 // 0mm (compact) to 25mm (exploded layers)

  // ── Colorway Palette Definitions ──────────────────────────────────────────
  import { SOLDERMASK_PALETTES, createPcb3dMaterials, populatePcb3dBoardDetails } from '$lib/engine/pcb/viewer3d-builders.js'
  let isDragging = false
  let isPanning = false
  let prevMouseX = 0
  let prevMouseY = 0
  let spherical = { radius: 180, theta: Math.PI / 4, phi: Math.PI / 3 }
  let target = new THREE.Vector3(0, 0, 0)
  $: boardWidth = $pcbBoardConfig.widthMm || 100
  $: boardHeight = $pcbBoardConfig.heightMm || 80
  $: boardThickness = $pcbBoardConfig.thicknessMm || 1.6
  let materials = {}
  function initMaterials() { materials = createPcb3dMaterials(soldermaskColor, isWireframe) }
  function initScene() {
    if (!canvasContainer) return

    const width = canvasContainer.clientWidth
    const height = canvasContainer.clientHeight

    scene = new THREE.Scene()
    scene.background = new THREE.Color(0x0a0f1d)

    camera = new THREE.PerspectiveCamera(40, width / height, 1, 2000)
    updateCameraPosition()

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap

    canvasContainer.innerHTML = ''
    canvasContainer.appendChild(renderer.domElement)

    // Lighting Setup
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.75)
    scene.add(ambientLight)

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.2)
    keyLight.position.set(100, 180, 150)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.width = 2048
    keyLight.shadow.mapSize.height = 2048
    keyLight.shadow.camera.near = 10
    keyLight.shadow.camera.far = 600
    scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.5)
    fillLight.position.set(-120, -80, -100)
    scene.add(fillLight)

    const rimLight = new THREE.DirectionalLight(0xfef08a, 0.4)
    rimLight.position.set(0, 120, -160)
    scene.add(rimLight)

    // Root Group
    rootGroup = new THREE.Group()
    scene.add(rootGroup)

    initMaterials()
    buildPcb3dModel()

    animate()
  }

  // ── Build Full 3D PCB Hierarchy ───────────────────────────────────────────
  function buildPcb3dModel() {
    if (!rootGroup) return

    // Clear previous children
    while (rootGroup.children.length > 0) {
      const obj = rootGroup.children[0]
      rootGroup.remove(obj)
    }

    const halfW = boardWidth / 2
    const halfH = boardHeight / 2
    const cornerR = $pcbBoardConfig.cornerRadiusMm || 3
    const t = boardThickness

    // 1. Substrate Board Mesh
    const boardShape = new THREE.Shape()
    boardShape.moveTo(-halfW + cornerR, -halfH)
    boardShape.lineTo(halfW - cornerR, -halfH)
    boardShape.quadraticCurveTo(halfW, -halfH, halfW, -halfH + cornerR)
    boardShape.lineTo(halfW, halfH - cornerR)
    boardShape.quadraticCurveTo(halfW, halfH, halfW - cornerR, halfH)
    boardShape.lineTo(-halfW + cornerR, halfH)
    boardShape.quadraticCurveTo(-halfW, halfH, -halfW, halfH - cornerR)
    boardShape.lineTo(-halfW, -halfH + cornerR)
    boardShape.quadraticCurveTo(-halfW, -halfH, -halfW + cornerR, -halfH)

    // Corner Mounting Holes
    if ($pcbBoardConfig.mountingHoles) {
      const holeR = ($pcbBoardConfig.mountingHoleDiaMm || 3.2) / 2
      const mOffset = 4
      const corners = [
        [-halfW + mOffset, -halfH + mOffset],
        [halfW - mOffset, -halfH + mOffset],
        [halfW - mOffset, halfH - mOffset],
        [-halfW + mOffset, halfH - mOffset]
      ]
      corners.forEach(([hx, hy]) => {
        const holePath = new THREE.Path()
        holePath.absarc(hx, hy, holeR, 0, Math.PI * 2, true)
        boardShape.holes.push(holePath)
      })
    }

    const extrudeSettings = {
      depth: t,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.15,
      bevelThickness: 0.15
    }

    const boardGeometry = new THREE.ExtrudeGeometry(boardShape, extrudeSettings)
    boardMesh = new THREE.Mesh(boardGeometry, materials.soldermask)
    boardMesh.receiveShadow = true
    boardMesh.castShadow = true
    boardMesh.position.z = -t / 2
    rootGroup.add(boardMesh)

    // 2. Copper Traces Groups
    topTracesGroup = new THREE.Group()
    bottomTracesGroup = new THREE.Group()
    rootGroup.add(topTracesGroup)
    rootGroup.add(bottomTracesGroup)

    // 3. Through-Hole Vias Group
    viasGroup = new THREE.Group()
    rootGroup.add(viasGroup)

    // 4. Electronic 3D Components Group
    componentsGroup = new THREE.Group()
    rootGroup.add(componentsGroup)

    // 5. Silkscreen Markings Group
    silkscreenGroup = new THREE.Group()
    rootGroup.add(silkscreenGroup)

    buildBoardDetails()

    applyLayerVisibility()
  }

  // ── Copper Traces 3D Builder ──────────────────────────────────────────────
  function buildBoardDetails() {
    populatePcb3dBoardDetails({
      boardWidth, boardHeight, boardThickness, materials,
      topTracesGroup, bottomTracesGroup, viasGroup, componentsGroup, silkscreenGroup,
      traces: $copperTraces, vias: $pcbVias, comps: $compsStore
    })
  }
  // ── Layer Visibility & Exploded View ──────────────────────────────────────
  function applyLayerVisibility() {
    if (topTracesGroup) topTracesGroup.visible = showTopCopper
    if (bottomTracesGroup) bottomTracesGroup.visible = showBottomCopper
    if (componentsGroup) componentsGroup.visible = showComponents
    if (silkscreenGroup) silkscreenGroup.visible = showSilkscreen
    applyExplodedZ()
  }

  function applyExplodedZ() {
    const t = boardThickness
    if (componentsGroup) {
      componentsGroup.position.z = explodedZ * 1.5
    }
    if (topTracesGroup) {
      topTracesGroup.position.z = explodedZ * 0.7
    }
    if (silkscreenGroup) {
      silkscreenGroup.position.z = explodedZ * 0.9
    }
    if (bottomTracesGroup) {
      bottomTracesGroup.position.z = -explodedZ * 0.7
    }
  }

  function setSoldermask(colorKey) {
    soldermaskColor = colorKey
    if (materials.soldermask && SOLDERMASK_PALETTES[colorKey]) {
      materials.soldermask.color.setHex(SOLDERMASK_PALETTES[colorKey].hex)
    }
  }

  function toggleWireframe() {
    isWireframe = !isWireframe
    if (materials.soldermask) {
      materials.soldermask.wireframe = isWireframe
    }
  }

  // ── Interactive Orbit Camera ──────────────────────────────────────────────
  function updateCameraPosition() {
    const x = target.x + spherical.radius * Math.sin(spherical.phi) * Math.sin(spherical.theta)
    const y = target.y + spherical.radius * Math.cos(spherical.phi)
    const z = target.z + spherical.radius * Math.sin(spherical.phi) * Math.cos(spherical.theta)

    if (camera) {
      camera.position.set(x, y, z)
      camera.lookAt(target)
    }
  }

  function setCameraView(preset) {
    if (preset === 'top') {
      spherical.theta = 0
      spherical.phi = 0.01
      spherical.radius = 160
    } else if (preset === 'bottom') {
      spherical.theta = 0
      spherical.phi = Math.PI - 0.01
      spherical.radius = 160
    } else if (preset === 'iso') {
      spherical.theta = Math.PI / 4
      spherical.phi = Math.PI / 3
      spherical.radius = 180
    } else if (preset === 'front') {
      spherical.theta = 0
      spherical.phi = Math.PI / 2
      spherical.radius = 160
    }
    target.set(0, 0, 0)
    updateCameraPosition()
  }

  function onPointerDown(e) {
    isDragging = e.button === 0
    isPanning = e.button === 2
    prevMouseX = e.clientX
    prevMouseY = e.clientY
  }

  function onPointerMove(e) {
    if (!isDragging && !isPanning) return
    const dx = e.clientX - prevMouseX
    const dy = e.clientY - prevMouseY
    prevMouseX = e.clientX
    prevMouseY = e.clientY

    if (isDragging) {
      spherical.theta -= dx * 0.008
      spherical.phi = Math.max(0.05, Math.min(Math.PI - 0.05, spherical.phi - dy * 0.008))
      updateCameraPosition()
    } else if (isPanning) {
      const panFactor = spherical.radius * 0.001
      target.x -= dx * panFactor
      target.y += dy * panFactor
      updateCameraPosition()
    }
  }

  function onPointerUp() {
    isDragging = false
    isPanning = false
  }

  function onWheel(e) {
    e.preventDefault()
    spherical.radius = Math.max(30, Math.min(600, spherical.radius + e.deltaY * 0.15))
    updateCameraPosition()
  }

  // ── Render Loop ───────────────────────────────────────────────────────────
  function animate() {
    animationFrameId = requestAnimationFrame(animate)

    if (autoRotate && rootGroup) {
      rootGroup.rotation.z += 0.005 * autoRotateSpeed
    }

    if (renderer && scene && camera) {
      renderer.render(scene, camera)
    }
  }

  // ── Screenshot Capture ────────────────────────────────────────────────────
  function capturePcbScreenshot() {
    if (!renderer) return
    const dataUrl = renderer.domElement.toDataURL('image/png')
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = `pcb_3d_render_${soldermaskColor}_${Date.now()}.png`
    a.click()
  }

  function onResize() {
    if (!canvasContainer || !camera || !renderer) return
    const width = canvasContainer.clientWidth
    const height = canvasContainer.clientHeight
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setSize(width, height)
  }

  onMount(() => {
    initScene()
    window.addEventListener('resize', onResize)
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('keydown', handleKey)
    }
  })

  onDestroy(() => {
    if (animationFrameId) cancelAnimationFrame(animationFrameId)
    window.removeEventListener('resize', onResize)
    if (renderer) renderer.dispose()
  })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="p3d-backdrop" on:click|self={onClose}>
  <div class="p3d-modal">
    <!-- Top Header Bar -->
    <header class="p3d-header">
      <div class="p3d-title-group">
        <span class="p3d-logo-icon">🪐</span>
        <div>
          <h2 class="p3d-title">Studio 3D PCB Visualizer</h2>
          <p class="p3d-subtitle">Pratinjau fotorealistik WebGL dengan material solder mask dan paket komponen riil</p>
        </div>
      </div>

      <div class="p3d-header-actions">
        <button on:click={capturePcbScreenshot} class="p3d-btn p3d-btn-action" title="Ambil Foto Tangkapan Layar HD">
          <span>📷</span>
          <span>Ambil Foto HD</span>
        </button>
        <button on:click={onClose} class="p3d-btn-close" aria-label="Tutup">✕</button>
      </div>
    </header>

    <!-- Main Body: 3D Canvas + Control Toolbars -->
    <div class="p3d-body">
      <!-- 3D WebGL Canvas Viewport -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="p3d-canvas-wrap"
        bind:this={canvasContainer}
        on:pointerdown={onPointerDown}
        on:pointermove={onPointerMove}
        on:pointerup={onPointerUp}
        on:pointerleave={onPointerUp}
        on:wheel={onWheel}
        on:contextmenu|preventDefault
      ></div>

      <!-- Left Floating HUD: Soldermask & View Presets -->
      <div class="p3d-hud p3d-hud-left">
        <div class="p3d-hud-card">
          <span class="p3d-hud-title">Warna Soldermask</span>
          <div class="p3d-color-picker">
            {#each Object.entries(SOLDERMASK_PALETTES) as [key, pal]}
              <button
                class="p3d-color-dot"
                class:active={soldermaskColor === key}
                style="background-color: #{pal.hex.toString(16).padStart(6, '0')}"
                title={pal.name}
                on:click={() => setSoldermask(key)}
              ></button>
            {/each}
          </div>
        </div>

        <div class="p3d-hud-card">
          <span class="p3d-hud-title">Sudut Kamera</span>
          <div class="p3d-btn-grid">
            <button class="p3d-mini-btn" on:click={() => setCameraView('iso')}>Isometric 3D</button>
            <button class="p3d-mini-btn" on:click={() => setCameraView('top')}>Top (F.Cu)</button>
            <button class="p3d-mini-btn" on:click={() => setCameraView('bottom')}>Bottom (B.Cu)</button>
            <button class="p3d-mini-btn" on:click={() => setCameraView('front')}>Edge 1.6mm</button>
          </div>
        </div>

        <div class="p3d-hud-card">
          <span class="p3d-hud-title">Exploded View (Pisah Layer)</span>
          <div class="p3d-slider-row">
            <input
              type="range"
              min="0"
              max="25"
              step="0.5"
              bind:value={explodedZ}
              on:input={applyExplodedZ}
              class="p3d-slider"
            />
            <span class="p3d-val-badge">{explodedZ}mm</span>
          </div>
        </div>
      </div>

      <!-- Right Floating HUD: Layer Toggles & Animation -->
      <div class="p3d-hud p3d-hud-right">
        <div class="p3d-hud-card">
          <span class="p3d-hud-title">Visibilitas Layer 3D</span>
          <label class="p3d-toggle-row">
            <input type="checkbox" bind:checked={showTopCopper} on:change={applyLayerVisibility} class="p3d-chk" />
            <span class="p3d-chk-lbl">Top Copper (F.Cu)</span>
          </label>
          <label class="p3d-toggle-row">
            <input type="checkbox" bind:checked={showBottomCopper} on:change={applyLayerVisibility} class="p3d-chk" />
            <span class="p3d-chk-lbl">Bottom Copper (B.Cu)</span>
          </label>
          <label class="p3d-toggle-row">
            <input type="checkbox" bind:checked={showComponents} on:change={applyLayerVisibility} class="p3d-chk" />
            <span class="p3d-chk-lbl">Komponen 3D</span>
          </label>
          <label class="p3d-toggle-row">
            <input type="checkbox" bind:checked={showSilkscreen} on:change={applyLayerVisibility} class="p3d-chk" />
            <span class="p3d-chk-lbl">Silkscreen Putih</span>
          </label>
          <label class="p3d-toggle-row">
            <input type="checkbox" checked={isWireframe} on:change={toggleWireframe} class="p3d-chk" />
            <span class="p3d-chk-lbl">Rangka Kawat (Wireframe)</span>
          </label>
        </div>

        <div class="p3d-hud-card">
          <span class="p3d-hud-title">Animasi Orbit Otomatis</span>
          <label class="p3d-toggle-row">
            <input type="checkbox" bind:checked={autoRotate} class="p3d-chk" />
            <span class="p3d-chk-lbl">Putar Otomatis (360°)</span>
          </label>
          {#if autoRotate}
            <div class="p3d-slider-row" style="margin-top: 6px;">
              <span class="p3d-hint">Kecepatan:</span>
              <input type="range" min="0.5" max="3" step="0.5" bind:value={autoRotateSpeed} class="p3d-slider" />
            </div>
          {/if}
        </div>

        <div class="p3d-hud-card p3d-hud-stats">
          <span class="p3d-hud-title">Spesifikasi Papan</span>
          <div class="p3d-stat-item">
            <span>Dimensi FR-4:</span>
            <strong>{boardWidth} × {boardHeight} mm</strong>
          </div>
          <div class="p3d-stat-item">
            <span>Ketebalan Substrat:</span>
            <strong>{boardThickness} mm (Standar)</strong>
          </div>
          <div class="p3d-stat-item">
            <span>Finishing Pad:</span>
            <strong>ENIG Gold / HASL</strong>
          </div>
        </div>
      </div>

      <!-- Bottom Hint Bar -->
      <div class="p3d-bottom-bar">
        <span class="p3d-tip">
          💡 <strong>Navigasi 3D:</strong> Klik & seret kiri untuk Memutar • Klik kanan / Geser dua jari untuk Menggeser • Scroll roda mouse untuk Zoom
        </span>
      </div>
    </div>
  </div>
</div>


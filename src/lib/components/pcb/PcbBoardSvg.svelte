<script>
  import { getFootprintForComponent, generateCopperPourSvgPath, generatePcbTeardrops, generateThermalReliefs } from '$lib/engine/pcb-engine.js'
  import { activeHighlightedNet, clearDrcHighlight } from '$lib/store/diagram.js'

  export let gridStepMm = 2.54
  export let zoom = 4.5
  export let panX = 0
  export let panY = 0
  export let boardWidthMm = 100
  export let boardHeightMm = 80
  export let cornerRadiusMm = 3
  export let mountingHoles = true
  export let showSilkscreen = true
  export let showCopperPour = false
  export let showRatsnest = true
  export let showTopCopper = true
  export let showBottomCopper = true
  export let pcbComponents = []
  export let copperTraces = []
  export let vias = []
  export let ratsnestLines = []
  export let selectedCompId = null
  export let selectedTraceId = null
  export let routingStart = null
  export let activeLayer = 'top'
  export let activeTraceWidth = 0.40
  export let activeTool = 'select'
  export let onBoardPointerMove = () => {}
  export let onBoardPointerUp = () => {}
  export let startDragComp = () => {}
  export let handlePadClick = () => {}
  export let getPadWorldPos = () => ({ x: 0, y: 0 })
  export let thermalReliefs = []
  export let teardrops = []
  export let routingCurrent = null
  export let routingDrcConflict = null
  export let snappedPad = null
  export let customSilkscreenTexts = []
  export let selectedTextId = null
  export let pcbDimensions = []
  export let rulerStart = null
  export let rulerCurrent = null
  export let activeHighlight = null
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<svg
        class="pcb-svg"
        on:pointermove={onBoardPointerMove}
        on:pointerup={onBoardPointerUp}
      >
        <defs>
          <!-- PCB Grid Pattern -->
          <pattern id="pcb-grid-pattern" width={gridStepMm * zoom} height={gridStepMm * zoom} patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.75" fill="#334155" opacity="0.65" />
          </pattern>
          <!-- Keepout Hatching Pattern -->
          <pattern id="pcb-keepout-pattern" width="4" height="4" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
            <line x1="0" y1="0" x2="0" y2="4" stroke="#ef4444" stroke-width="0.8" opacity="0.6" />
          </pattern>
        </defs>

        <!-- World Transform Container -->
        <g transform="translate({panX}, {panY}) scale({zoom})">
          
          <!-- Background Grid Area -->
          <rect x="-100" y="-100" width={boardWidthMm + 200} height={boardHeightMm + 200} fill="url(#pcb-grid-pattern)" pointer-events="none" />

          <!-- A. The Physical PCB Board (Green Soldermask) -->
          <g id="pcb-board">
            <!-- Green Board Substrate -->
            <rect
              x="0"
              y="0"
              width={boardWidthMm}
              height={boardHeightMm}
              rx={cornerRadiusMm}
              ry={cornerRadiusMm}
              fill="#062e17"
              stroke="#eab308"
              stroke-width="0.35"
              filter="drop-shadow(0 12px 28px rgba(0,0,0,0.8))"
            />

            <!-- 4 Corner M3 Mounting Holes -->
            {#if mountingHoles}
              <g id="pcb-mounting-holes">
                {#each [
                  { cx: 4, cy: 4 },
                  { cx: boardWidthMm - 4, cy: 4 },
                  { cx: boardWidthMm - 4, cy: boardHeightMm - 4 },
                  { cx: 4, cy: boardHeightMm - 4 }
                ] as h}
                  <circle cx={h.cx} cy={h.cy} r="3.2" fill="none" stroke="#f59e0b" stroke-width="0.7" />
                  <circle cx={h.cx} cy={h.cy} r="1.6" fill="#030712" stroke="#eab308" stroke-width="0.2" />
                {/each}
              </g>
            {/if}
            
            <!-- Silkscreen Header Title -->
            {#if showSilkscreen}
              <text x="5" y="7" font-size="2.4" font-family="monospace" font-weight="bold" fill="#ffffff" opacity="0.8">
                CIRCUIT-CRAFT PCB v1.0 — {boardWidthMm}x{boardHeightMm}mm (FR-4)
              </text>
            {/if}
          </g>

          <!-- Ground Plane / Copper Pour (GND Zone Polygon Fill) -->
          {#if showCopperPour}
            <path
              d={generateCopperPourSvgPath({ widthMm: boardWidthMm, heightMm: boardHeightMm }, cornerRadiusMm)}
              fill="rgba(37, 99, 235, 0.16)"
              stroke="#38bdf8"
              stroke-width="0.35"
              stroke-dasharray="1 1"
              pointer-events="none"
            />
            <!-- Thermal Relief Spokes for Ground Pads -->
            <g id="thermal-reliefs-layer">
              {#each thermalReliefs as tr (tr.id)}
                <circle cx={tr.x} cy={tr.y} r={tr.radius + tr.gap} fill="none" stroke="#062e17" stroke-width={tr.gap} pointer-events="none" />
                <line x1={tr.x - tr.radius - tr.gap} y1={tr.y} x2={tr.x + tr.radius + tr.gap} y2={tr.y} stroke="#38bdf8" stroke-width={tr.spokeW} pointer-events="none" />
                <line x1={tr.x} y1={tr.y - tr.radius - tr.gap} x2={tr.x} y2={tr.y + tr.radius + tr.gap} stroke="#38bdf8" stroke-width={tr.spokeW} pointer-events="none" />
              {/each}
            </g>
          {/if}

          <!-- B. Ratsnest Air-Wires (Dashed Yellow Connectivity Guides) -->
          {#if showRatsnest}
            <g id="ratsnest-layer" stroke="#facc15" stroke-width="0.22" stroke-dasharray="0.8, 0.8" opacity="0.85" pointer-events="none">
              {#each ratsnestLines as r}
                <line x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} />
              {/each}
            </g>
          {/if}

          <!-- C. Copper Traces (Bottom Layer B.Cu - Blue) -->
          {#if showBottomCopper}
            <g id="bottom-copper-layer">
              <!-- Teardrops Fillets on Bottom Layer -->
              {#each teardrops.filter(td => td.layer === 'bottom') as td (td.id)}
                <polygon
                  points={td.points}
                  fill={$activeHighlightedNet && td.netId === $activeHighlightedNet ? '#38bdf8' : '#2563eb'}
                  opacity="0.95"
                  pointer-events="none"
                />
              {/each}

              {#each copperTraces.filter(t => t.layer === 'bottom') as trace}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <line
                  x1={trace.x1} y1={trace.y1} x2={trace.x2} y2={trace.y2}
                  stroke={selectedTraceId === trace.id ? '#60a5fa' : ($activeHighlightedNet && trace.netId === $activeHighlightedNet) ? '#38bdf8' : '#2563eb'}
                  stroke-width={trace.widthMm}
                  stroke-linecap="round"
                  on:click={(e) => {
                    e.stopPropagation()
                    selectedTraceId = trace.id
                    selectedCompId = null
                    if (trace.netId) activeHighlightedNet.set(trace.netId)
                  }}
                  class="pcb-trace"
                  class:pcb-trace-highlight={$activeHighlightedNet && trace.netId === $activeHighlightedNet}
                />
              {/each}
            </g>
          {/if}

          <!-- D. Copper Traces (Top Layer F.Cu - Red) -->
          {#if showTopCopper}
            <g id="top-copper-layer">
              <!-- Teardrops Fillets on Top Layer -->
              {#each teardrops.filter(td => td.layer === 'top') as td (td.id)}
                <polygon
                  points={td.points}
                  fill={$activeHighlightedNet && td.netId === $activeHighlightedNet ? '#38bdf8' : '#dc2626'}
                  opacity="0.95"
                  pointer-events="none"
                />
              {/each}

              {#each copperTraces.filter(t => t.layer === 'top') as trace}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <line
                  x1={trace.x1} y1={trace.y1} x2={trace.x2} y2={trace.y2}
                  stroke={selectedTraceId === trace.id ? '#f87171' : ($activeHighlightedNet && trace.netId === $activeHighlightedNet) ? '#38bdf8' : '#dc2626'}
                  stroke-width={trace.widthMm}
                  stroke-linecap="round"
                  on:click={(e) => {
                    e.stopPropagation()
                    selectedTraceId = trace.id
                    selectedCompId = null
                    if (trace.netId) activeHighlightedNet.set(trace.netId)
                  }}
                  class="pcb-trace"
                  class:pcb-trace-highlight={$activeHighlightedNet && trace.netId === $activeHighlightedNet}
                />
              {/each}
            </g>
          {/if}

          <!-- E. Plated Through-Hole Vias (Connecting Top & Bottom Layers) -->
          <g id="vias-layer">
            {#each vias as via (via.id)}
              <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
              <g
                class="pcb-via"
                on:click={(e) => { e.stopPropagation(); selectedTraceId = via.id; selectedCompId = null; }}
              >
                <!-- Annular copper ring -->
                <circle
                  cx={via.xMm} cy={via.yMm}
                  r={(via.outerMm || 0.8) / 2}
                  fill={selectedTraceId === via.id ? "#38bdf8" : "#f59e0b"}
                  stroke="#d97706"
                  stroke-width="0.08"
                />
                <!-- Drill hole through substrate -->
                <circle
                  cx={via.xMm} cy={via.yMm}
                  r={(via.drillMm || 0.45) / 2}
                  fill="#090d16"
                />
              </g>
            {/each}
          </g>

          <!-- F. Active In-Progress Routing Line with Real-time DRC Clearance Halo -->
          {#if routingStart && routingCurrent}
            <line
              x1={routingStart.xMm} y1={routingStart.yMm} x2={routingCurrent.xMm} y2={routingCurrent.yMm}
              stroke={routingDrcConflict ? '#ef4444' : (activeLayer === 'top' ? '#f43f5e' : '#38bdf8')}
              stroke-width={activeTraceWidth}
              stroke-dasharray="0.6, 0.4"
              stroke-linecap="round"
              pointer-events="none"
            />

            <!-- Real-time DRC Clearance Halo around Active Routing Cursor -->
            <g class="routing-halo" pointer-events="none">
              <!-- Outer Clearance Ring (0.25mm safety buffer) -->
              <circle
                cx={routingCurrent.xMm}
                cy={routingCurrent.yMm}
                r={(activeTraceWidth / 2) + 0.25}
                fill={routingDrcConflict ? 'rgba(239, 68, 68, 0.35)' : 'rgba(56, 189, 248, 0.18)'}
                stroke={routingDrcConflict ? '#ef4444' : '#38bdf8'}
                stroke-width="0.08"
                stroke-dasharray="0.3, 0.2"
              />
              <!-- Center Wire Point -->
              <circle
                cx={routingCurrent.xMm}
                cy={routingCurrent.yMm}
                r={activeTraceWidth / 2}
                fill={routingDrcConflict ? '#ef4444' : (activeLayer === 'top' ? '#f43f5e' : '#38bdf8')}
              />
            </g>
          {/if}

          <!-- F. Component Footprints (Silkscreen + Through-hole / SMD Pads) -->
          <g id="components-layer">
            {#each pcbComponents as comp (comp.instanceId)}
              {@const fp = comp.footprint || getFootprintForComponent(comp)}
              {@const isSel = selectedCompId === comp.instanceId}
              
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <g
                transform="translate({comp.xMm}, {comp.yMm}) rotate({comp.rotation || 0})"
                on:mousedown={(e) => startDragComp(e, comp)}
                class="pcb-comp-group"
              >
                <!-- Selection Highlight Bounding Box -->
                {#if isSel}
                  <rect
                    x={-fp.widthMm / 2 - 1.5}
                    y={-fp.heightMm / 2 - 1.5}
                    width={fp.widthMm + 3}
                    height={fp.heightMm + 3}
                    fill="rgba(56, 189, 248, 0.08)"
                    stroke="#38bdf8"
                    stroke-width="0.35"
                    stroke-dasharray="1.2, 0.8"
                  />
                {/if}

                <!-- Keepout Area (RF Antenna / High Voltage Isolation) -->
                {#if fp.keepout}
                  <rect
                    x={fp.keepout.x}
                    y={fp.keepout.y}
                    width={fp.keepout.w}
                    height={fp.keepout.h}
                    fill="url(#pcb-keepout-pattern)"
                    stroke="#ef4444"
                    stroke-width="0.3"
                    stroke-dasharray="0.8, 0.6"
                    pointer-events="none"
                  />
                  <text
                    x={fp.keepout.x + fp.keepout.w / 2}
                    y={fp.keepout.y + fp.keepout.h / 2 + 0.4}
                    font-size="1.2"
                    font-family="monospace"
                    font-weight="bold"
                    fill="#f87171"
                    text-anchor="middle"
                    pointer-events="none"
                  >
                    KEEPOUT
                  </text>
                {/if}

                <!-- Silkscreen Geometry (White outline & component markings) -->
                {#if showSilkscreen}
                  <g stroke="#ffffff" stroke-width="0.22" fill="none" opacity="0.88" pointer-events="none">
                    {#each (fp.silkscreen || []) as s}
                      {#if s.type === 'rect'}
                        <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r || 0} />
                      {:else if s.type === 'circle'}
                        <circle cx={s.cx} cy={s.cy} r={s.r} />
                      {:else if s.type === 'line'}
                        <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
                      {:else if s.type === 'text'}
                        <text x={s.x} y={s.y} font-size={s.size} text-anchor="middle" fill="#ffffff" font-family="monospace">
                          {s.text}
                        </text>
                      {/if}
                    {/each}
                    <!-- Reference Label -->
                    <text x="0" y={fp.heightMm / 2 + 2.5} font-size="1.8" text-anchor="middle" fill="#facc15" font-family="monospace" font-weight="bold">
                      {comp.label || comp.name}
                    </text>
                  </g>
                {/if}

                <!-- Pads (Annular Copper Rings with Drill Hole) -->
                {#each fp.pads as pad, idx}
                  {@const worldPos = getPadWorldPos(comp, pad)}
                  <!-- svelte-ignore a11y_click_events_have_key_events -->
                  <g
                    class="pcb-pad-group"
                    on:click={(e) => handlePadClick(e, comp, pad, worldPos.x, worldPos.y, idx)}
                  >
                    <!-- Generous Invisible Click & Snap Area -->
                    <circle
                      cx={pad.x}
                      cy={pad.y}
                      r={Math.max(3.2, (pad.sizeMm || 1.8) * 1.4)}
                      fill="transparent"
                      pointer-events="all"
                      cursor="crosshair"
                    />

                    <!-- Copper Pad (Gold / Solder finish) -->
                    {#if pad.shape === 'rect'}
                      <rect
                        x={pad.x - pad.sizeMm / 2}
                        y={pad.y - pad.sizeMm / 2}
                        width={pad.sizeMm}
                        height={pad.sizeMm}
                        rx="0.1"
                        fill="#fbbf24"
                        stroke="#d97706"
                        stroke-width="0.15"
                      />
                    {:else}
                      <circle
                        cx={pad.x}
                        cy={pad.y}
                        r={pad.sizeMm / 2}
                        fill="#fbbf24"
                        stroke="#d97706"
                        stroke-width="0.15"
                      />
                    {/if}

                    <!-- Drill Hole (Dark Center) -->
                    {#if pad.drillMm}
                      <circle
                        cx={pad.x}
                        cy={pad.y}
                        r={pad.drillMm / 2}
                        fill="#03160b"
                        pointer-events="none"
                      />
                    {/if}

                    <!-- Pin Number Tooltip -->
                    <title>{comp.label || comp.name}: Pin {pad.num || pad.name}</title>
                  </g>
                {/each}

              </g>
            {/each}
          </g>

          <!-- Magnetic Pad Snap Target Halo -->
          {#if activeTool === 'route' && snappedPad}
            <g id="magnetic-pad-snap" pointer-events="none">
              <circle
                cx={snappedPad.xMm}
                cy={snappedPad.yMm}
                r="3.5"
                fill="rgba(74, 222, 128, 0.2)"
                stroke="#4ade80"
                stroke-width="0.5"
                stroke-dasharray="1 0.6"
              />
              <circle cx={snappedPad.xMm} cy={snappedPad.yMm} r="1.0" fill="#4ade80" />
            </g>
          {/if}
          {#if showSilkscreen}
            <g id="custom-silkscreen-layer">
              {#each customSilkscreenTexts as st (st.id)}
                <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
                <g
                  transform="translate({st.xMm}, {st.yMm}) rotate({st.rotation || 0})"
                  class="pcb-silk-text"
                  role="button"
                  tabindex="0"
                  on:click={(e) => { e.stopPropagation(); selectedTextId = st.id }}
                >
                  <text
                    x="0" y="0"
                    font-size={st.sizeMm || 2.0}
                    font-family="monospace"
                    font-weight="bold"
                    fill={st.layer === 'bottom' ? '#93c5fd' : '#ffffff'}
                    text-anchor="middle"
                    stroke={selectedTextId === st.id ? '#38bdf8' : 'none'}
                    stroke-width={selectedTextId === st.id ? '0.3' : '0'}
                    cursor="pointer"
                  >
                    {st.text}
                  </text>
                </g>
              {/each}
            </g>
          {/if}

          <!-- CAD Dimension Ruler Annotations Layer -->
          <g id="cad-dimensions-layer">
            {#each pcbDimensions as dim (dim.id)}
              {@const midX = (dim.x1 + dim.x2) / 2}
              {@const midY = (dim.y1 + dim.y2) / 2}
              <g class="pcb-dimension-item">
                <line x1={dim.x1} y1={dim.y1} x2={dim.x2} y2={dim.y2} stroke="#38bdf8" stroke-width="0.3" stroke-dasharray="1,0.6" />
                <circle cx={dim.x1} cy={dim.y1} r="0.8" fill="#38bdf8" />
                <circle cx={dim.x2} cy={dim.y2} r="0.8" fill="#38bdf8" />
                <rect x={midX - 12} y={midY - 2.5} width="24" height="5" rx="1.2" fill="#0f172a" stroke="#38bdf8" stroke-width="0.3" />
                <text x={midX} y={midY + 0.9} font-size="1.8" font-family="monospace" font-weight="bold" fill="#38bdf8" text-anchor="middle">
                  ↔ {dim.distMm}mm
                </text>
              </g>
            {/each}

            <!-- Live Measuring Preview -->
            {#if activeTool === 'ruler' && rulerStart && rulerCurrent}
              {@const curDist = Math.hypot(rulerCurrent.xMm - rulerStart.xMm, rulerCurrent.yMm - rulerStart.yMm)}
              {@const curMidX = (rulerStart.xMm + rulerCurrent.xMm) / 2}
              {@const curMidY = (rulerStart.yMm + rulerCurrent.yMm) / 2}
              <g class="pcb-ruler-preview">
                <line x1={rulerStart.xMm} y1={rulerStart.yMm} x2={rulerCurrent.xMm} y2={rulerCurrent.yMm} stroke="#f59e0b" stroke-width="0.4" stroke-dasharray="1.2,0.8" />
                <circle cx={rulerStart.xMm} cy={rulerStart.yMm} r="1.0" fill="#f59e0b" />
                <circle cx={rulerCurrent.xMm} cy={rulerCurrent.yMm} r="1.0" fill="#f59e0b" />
                <rect x={curMidX - 14} y={curMidY - 3} width="28" height="6" rx="1.5" fill="#1e293b" stroke="#f59e0b" stroke-width="0.4" />
                <text x={curMidX} y={curMidY + 1.2} font-size="2.0" font-family="monospace" font-weight="bold" fill="#facc15" text-anchor="middle">
                  📏 {curDist.toFixed(2)} mm
                </text>
              </g>
            {/if}
          </g>

          <!-- E. DRC Active Highlight Target Pulsing Marker -->
          {#if activeHighlight}
            <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
            <g id="drc-highlight-target" on:click={() => clearDrcHighlight()} class="drc-pulsing-marker" cursor="pointer">
              <circle cx={activeHighlight.xMm} cy={activeHighlight.yMm} r="5" fill="none" stroke="#ef4444" stroke-width="0.7" stroke-dasharray="1 1" />
              <circle cx={activeHighlight.xMm} cy={activeHighlight.yMm} r="1.5" fill="#ef4444" />
              <rect x={activeHighlight.xMm + 2} y={activeHighlight.yMm - 6} width="22" height="5" rx="1" fill="#0f172a" stroke="#ef4444" stroke-width="0.3" />
              <text x={activeHighlight.xMm + 4} y={activeHighlight.yMm - 2.5} font-size="2.4" font-family="monospace" font-weight="bold" fill="#fca5a5">
                {activeHighlight.code}
              </text>
            </g>
          {/if}

        </g>
      </svg>

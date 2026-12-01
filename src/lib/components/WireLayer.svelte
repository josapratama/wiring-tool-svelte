<script>
  /**
   * WireLayer v3:
   *  - All user-drawn wires are rendered clearly with selection, styling, and hover
   *  - Wire labels placed on the longest segment (less overlap)
   *  - Label collision detection: stagger overlapping labels vertically
   *  - Junction dots at T-intersections
   *  - Full data-wire-id for context menu & selection hit-testing
   *  - Draggable wire waypoints / bend handles when selected
   *  - Visual Voltage Probe / Animated Power Flow simulation
   */
  import { pinPos, routeWire, routePreview, pathMidpoint, labelPos } from '$lib/engine/geometry.js'
  import {
    wires,
    components as componentsStore,
    selection,
    activeTool,
    removeWire,
    updateWire,
    routingMode,
    showPowerFlow,
    activeHighlightedNet,
    getDiscoveredNets
  } from '$lib/store/diagram.js'

  export let components = null
  export let previewData        = null
  export let wireColor          = '#ef4444'
  export let snapTargetPin      = null
  export let highlightedWireIds = new Set()
  export let scale              = 1

  $: currentComponents = components || $componentsStore

  function getWireVoltageEstimate(w, fc, tc) {
    const fPin = (w.fromPin || '').toUpperCase()
    const tPin = (w.toPin || '').toUpperCase()
    const lbl = (w.label || '').toUpperCase()

    if (fPin.includes('12V') || tPin.includes('12V') || lbl.includes('12V')) return { v: '⚡ +12.0V', color: '#c084fc', bg: '#3b0764' }
    if (fPin.includes('5V') || tPin.includes('5V') || lbl.includes('5V')) return { v: '⚡ +5.0V', color: '#f87171', bg: '#450a0a' }
    if (fPin.includes('3V3') || tPin.includes('3V3') || fPin.includes('3.3') || tPin.includes('3.3') || lbl.includes('3.3') || lbl.includes('3V3')) return { v: '⚡ +3.3V', color: '#fbbf24', bg: '#451a03' }
    if (fPin === 'GND' || tPin === 'GND' || lbl === 'GND' || fPin === '-' || tPin === '-') return { v: '⏚ 0.0V (GND)', color: '#38bdf8', bg: '#082f49' }
    return null
  }

  $: normalWires = (() => {
    const cs = currentComponents
    const ws = $wires
    const rm = $routingMode
    if (!cs || !ws) return []
    return ws.map((w, i) => {
      const fc = cs.find(c => c.instanceId === w.fromComp)
      const tc = cs.find(c => c.instanceId === w.toComp)
      if (!fc || !tc) return null
      const p1 = pinPos(fc)(w.fromPin)
      const p2 = pinPos(tc)(w.toPin)
      if (!p1 || !p2) return null
      const { d, pts } = routeWire(p1, p2, i, w.routingMode || rm, w.userOffset || 0)
      const mid  = pathMidpoint(pts)
      const lpos = labelPos(pts)
      const volt = getWireVoltageEstimate(w, fc, tc)
      return { d, pts, p1, p2, mid, lpos, wire: w, volt }
    }).filter(Boolean)
  })()

  $: labeledWires = (() => {
    const labeled = normalWires.filter(r => r.wire.label)
    const placed = []
    return labeled.map(r => {
      const lx = r.lpos.x, ly = r.lpos.y
      const nearby = placed.filter(p => Math.hypot(p.x - lx, p.y - ly) < 28)
      const slot   = nearby.length
      const dy     = slot === 0 ? 0 : (slot % 2 === 1 ? 1 : -1) * Math.ceil(slot / 2) * 14
      placed.push({ x: lx, y: ly + dy })
      return { ...r, labelX: lx, labelY: ly + dy }
    })
  })()

  $: junctions = computeJunctions(normalWires)

  function computeJunctions(rw) {
    const jpts = []
    for (let i = 0; i < rw.length; i++) {
      const ri = rw[i]
      const { p2, wire } = ri
      for (let j = 0; j < rw.length; j++) {
        if (i === j) continue
        if (rw[j].wire.fromComp === wire.toComp && rw[j].wire.fromPin === wire.toPin) {
          jpts.push({ x: p2.x, y: p2.y, color: wire.color ?? '#4f9cf9' })
        }
      }
    }
    return jpts
  }

  function computeWireCrossings(rw) {
    const crossList = []
    const segs = []
    rw.forEach(r => {
      const pts = r.pts || []
      for (let i = 0; i < pts.length - 1; i++) {
        segs.push({
          p1: pts[i],
          p2: pts[i + 1],
          wire: r.wire,
          isHorizontal: Math.abs(pts[i].y - pts[i + 1].y) < 1.5,
          isVertical: Math.abs(pts[i].x - pts[i + 1].x) < 1.5
        })
      }
    })

    for (let i = 0; i < segs.length; i++) {
      for (let j = 0; j < segs.length; j++) {
        if (i === j) continue
        const sH = segs[i]
        const sV = segs[j]
        if (sH.wire.id === sV.wire.id) continue
        if (!sH.isHorizontal || !sV.isVertical) continue

        const xHmin = Math.min(sH.p1.x, sH.p2.x) + 5
        const xHmax = Math.max(sH.p1.x, sH.p2.x) - 5
        const yVmin = Math.min(sV.p1.y, sV.p2.y) + 5
        const yVmax = Math.max(sV.p1.y, sV.p2.y) - 5

        const ix = sV.p1.x
        const iy = sH.p1.y

        if (ix > xHmin && ix < xHmax && iy > yVmin && iy < yVmax) {
          crossList.push({
            id: `cr-${sH.wire.id}-${sV.wire.id}-${Math.round(ix)}-${Math.round(iy)}`,
            x: ix,
            y: iy,
            color: sH.wire.color || '#4f9cf9'
          })
        }
      }
    }
    return crossList
  }

  $: wireCrossings = computeWireCrossings(normalWires)

  $: previewPath = (() => {
    if (!previewData) return null
    const p1 = pinPos(previewData.fromComp)(previewData.fromPinId)
    if (!p1) return null
    return routePreview(p1, previewData.cursorX, previewData.cursorY, $routingMode)
  })()

  function handleClick(w, e) {
    if ($activeTool === 'delete') { removeWire(w.id); return }
    selection.set({ id: w.id, type: 'wire' })
    const discNets = getDiscoveredNets()
    const found = discNets.find(n => n.wires.some(wire => wire.id === w.id))
    if (found) activeHighlightedNet.set(found.name)
    else if (w.label) activeHighlightedNet.set(w.label)
    e.stopPropagation()
  }

  function startWaypointDrag(wire, e) {
    e.stopPropagation()
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const initOffset = wire.userOffset || 0
    const currentScale = scale > 0 ? scale : 1

    function onMove(me) {
      const dx = (me.clientX - startX) / currentScale
      const dy = (me.clientY - startY) / currentScale
      const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy
      const newOffset = Math.round((initOffset + delta) / 10) * 10
      updateWire(wire.id, { userOffset: newOffset })
    }

    function onUp() {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  $: snapComp  = snapTargetPin?.comp
  $: snapPinId = snapTargetPin?.pinId
</script>

<!-- Preview wire -->
{#if previewPath}
  <path d={previewPath} stroke={wireColor} stroke-width="2.5" fill="none"
    stroke-dasharray="8,4" opacity="0.9" pointer-events="none"/>
{/if}

<!-- Snap target highlight -->
{#if snapTargetPin}
  {@const sp = pinPos(snapComp)(snapPinId)}
  {#if sp}
    <circle cx={sp.x} cy={sp.y} r="12" fill="none"
      stroke="#4ade80" stroke-width="2" stroke-dasharray="4,3" opacity="0.9"
      pointer-events="none"/>
    <circle cx={sp.x} cy={sp.y} r="6" fill="#4ade80" opacity="0.4" pointer-events="none"/>
  {/if}
{/if}

<!-- Wires -->
{#each normalWires as { d, p1, p2, mid, wire } (wire.id)}
  {@const sel = $selection?.id === wire.id && $selection?.type === 'wire'}
  {@const highlighted = highlightedWireIds.has(wire.id)}
  {@const col = wire.color ?? '#4f9cf9'}
  {@const isPowerNet = col === '#ef4444' || col === '#dc2626' || col === '#f59e0b' || col === '#64748b' || wire.label === 'GND' || wire.label?.includes('V')}
  {@const isFlowing = $showPowerFlow && (isPowerNet || highlighted)}
  <!-- svelte-ignore a11y-interactive-supports-focus -->
  <g class="wire-grp" data-wire-id={wire.id} role="button" tabindex="0"
    aria-label="wire {wire.label || wire.id}"
    on:click={(e) => handleClick(wire, e)}
    on:contextmenu={(e) => { e.preventDefault(); e.stopPropagation(); handleClick(wire, e) }}
    on:keydown={(e) => e.key === 'Delete' && removeWire(wire.id)}
  >
    <!-- Hit area -->
    <path {d} stroke="transparent" stroke-width="16" fill="none"/>
    <!-- Wire -->
    <path {d} stroke={col} stroke-width={sel ? 4 : highlighted ? 3.5 : 2.5} fill="none"
      class:flow-active={isFlowing}
      opacity={highlighted ? 1 : sel ? 1 : 0.85}
      filter={sel ? `drop-shadow(0 0 6px ${col})` : highlighted ? `drop-shadow(0 0 5px ${col})` : undefined}/>
    <!-- Endpoints -->
    <circle cx={p1.x} cy={p1.y} r="4" fill={col} pointer-events="none"/>
    <circle cx={p2.x} cy={p2.y} r="4" fill={col} pointer-events="none"/>

    <!-- Waypoint drag handle when selected -->
    {#if sel && mid}
      <!-- svelte-ignore a11y-interactive-supports-focus -->
      <circle
        cx={mid.x}
        cy={mid.y}
        r="6.5"
        class="waypoint-handle"
        role="button"
        tabindex="0"
        on:mousedown={(e) => startWaypointDrag(wire, e)}
      ><title>Geser tekukan kabel (drag waypoint)</title></circle>
    {/if}
  </g>
{/each}

<!-- Wire labels — rendered on top, after all wires, with collision offset -->
{#each labeledWires as { wire, labelX, labelY } (wire.id)}
  {@const col = wire.color ?? '#4f9cf9'}
  {@const bw = wire.label.length * 6.5 + 14}
  <g pointer-events="none">
    <rect x={labelX - bw/2} y={labelY - 9} width={bw} height={18} rx="4"
      fill="#0f0f1e" stroke={col} stroke-width="1.2"/>
    <text x={labelX} y={labelY + 1} dominant-baseline="central" text-anchor="middle"
      fill={col} style="font:700 11px 'Consolas',monospace">{wire.label}</text>
  </g>
{/each}

<!-- Live Power Flow & Voltage Probe Telemetry Badges -->
{#if $showPowerFlow}
  {#each normalWires as { wire, mid, volt } (wire.id)}
    {#if volt && mid}
      <g pointer-events="none" class="voltage-probe-badge">
        <rect
          x={mid.x - 36}
          y={mid.y - 10}
          width="72"
          height="20"
          rx="5"
          fill={volt.bg}
          stroke={volt.color}
          stroke-width="1.2"
          filter="drop-shadow(0 2px 4px rgba(0,0,0,0.5))"
        />
        <text
          x={mid.x}
          y={mid.y + 1}
          dominant-baseline="central"
          text-anchor="middle"
          fill={volt.color}
          style="font: 700 10.5px monospace; letter-spacing: -0.2px;"
        >
          {volt.v}
        </text>
      </g>
    {/if}
  {/each}
{/if}

<!-- Wire Crossing Bridge Hops (IEEE Standard 4-Way Jumps) -->
{#each wireCrossings as cr (cr.id)}
  <!-- Mask horizontal wire underneath -->
  <line x1={cr.x - 7} y1={cr.y} x2={cr.x + 7} y2={cr.y} stroke="#0b0f19" stroke-width="4.5" pointer-events="none" />
  <!-- Semicircular arch bridge over vertical wire -->
  <path d="M {cr.x - 6} {cr.y} A 6 6 0 0 1 {cr.x + 6} {cr.y}" fill="none" stroke={cr.color} stroke-width="2.5" pointer-events="none" />
{/each}

<!-- Junction dots -->
{#each junctions as j}
  <circle cx={j.x} cy={j.y} r="5" fill={j.color} pointer-events="none" opacity="0.9"/>
{/each}

<style>
  .wire-grp { cursor:pointer; }
  .wire-grp:hover path:nth-child(2) { stroke-width:4.5; }

  :global(.flow-active) {
    stroke-dasharray: 8, 5;
    animation: wire-flow 0.85s linear infinite;
  }
  @keyframes wire-flow {
    from { stroke-dashoffset: 26; }
    to { stroke-dashoffset: 0; }
  }

  .waypoint-handle {
    fill: #38bdf8;
    stroke: #ffffff;
    stroke-width: 2;
    cursor: grab;
    transition: transform 0.15s ease;
  }
  .waypoint-handle:hover {
    r: 8.5;
    fill: #0ea5e9;
  }
  .waypoint-handle:active {
    cursor: grabbing;
  }
</style>

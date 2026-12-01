<script>
  import Minimap from '../Minimap.svelte'
  import ContextMenu from '../ContextMenu.svelte'
  import { showPowerFlow } from '$lib/store/diagram.js'

  export let statusX = 0
  export let statusY = 0
  export let compCount = 0
  export let wireCount = 0
  export let selInfo = ''
  export let statusFlash = ''
  export let statusFlashColor = '#4ade80'
  export let zoomPct = 100
  export let probeHover = null
  export let pinHoverHud = null
  export let showMinimap = false
  export let vx = 0
  export let vy = 0
  export let vscale = 1
  export let canvasW = 800
  export let canvasH = 600
  export let ctxMenu = null
  export let onMinipan = () => {}
  export let onCtxAction = () => {}
</script>

  <div class="status-bar">
    <span class="s-coords">X: {statusX},  Y: {statusY}</span>
    <span>Components: {compCount} | Wires: {wireCount}</span>
    {#if selInfo}
      <span class="s-hint">{selInfo}</span>
    {/if}
    {#if statusFlash}
      <span class="s-flash" style="color:{statusFlashColor}">{statusFlash}</span>
    {/if}
  </div>

  <!-- Zoom badge -->
  <div class="zoom-badge">{zoomPct}%</div>

  <!-- Multimeter / Logic Voltage Probe Floating HUD -->
  {#if $showPowerFlow && probeHover}
    <div class="probe-hud" style="left: {probeHover.screenX + 18}px; top: {probeHover.screenY - 14}px;">
      <div class="probe-hud-head">
        <span class="probe-hud-dot"></span>
        <span class="probe-hud-title">{probeHover.title}</span>
      </div>
      <div class="probe-hud-meter">
        <span class="probe-voltage">{probeHover.voltage}</span>
        <span class="probe-state">{probeHover.state}</span>
      </div>
      <div class="probe-hud-sub">{probeHover.type}</div>
    </div>
  {/if}

  <!-- Interactive Pin Hover Tooltip HUD (Live Pin Inspector) -->
  {#if pinHoverHud}
    <div class="pin-hover-hud" style="left: {pinHoverHud.screenX + 16}px; top: {pinHoverHud.screenY + 16}px;">
      <div class="hud-top">
        <span class="hud-comp">{pinHoverHud.compName}</span>
        <span class="hud-type-badge type-{pinHoverHud.pinType}">{pinHoverHud.pinType.toUpperCase()}</span>
      </div>
      <div class="hud-pin-row">
        <span class="hud-pin-name">{pinHoverHud.pinLabel}</span>
        {#if pinHoverHud.pinNum}
          <span class="hud-pin-num font-mono">{pinHoverHud.pinNum}</span>
        {/if}
      </div>
      <div class="hud-sub-info">
        <span class="hud-volt">{pinHoverHud.tolerance}</span>
      </div>
      <div class="hud-conn-row">
        {#if pinHoverHud.isConnected}
          <span class="hud-conn-dot dot-active"></span>
          <span class="hud-conn-text">Terhubung: <strong>{pinHoverHud.netLabel}</strong></span>
        {:else}
          <span class="hud-conn-dot dot-float"></span>
          <span class="hud-conn-text text-float">Floating (Belum terhubung)</span>
        {/if}
      </div>
    </div>
  {/if}

  <!-- Feature 7: Minimap -->
  {#if showMinimap}
    <Minimap {vx} {vy} {vscale} cw={canvasW} ch={canvasH} on:minipan={onMinipan}/>
  {/if}

  <!-- Feature 8: Context menu -->
  {#if ctxMenu}
    <ContextMenu
      x={ctxMenu.x} y={ctxMenu.y} type={ctxMenu.type}
      on:action={onCtxAction}
      on:close={() => ctxMenu = null}
    />
  {/if}


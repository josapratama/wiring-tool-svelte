<script>
  export let autoRouteFeedback = ''
  export let drcResults = { ok: true, unroutedCount: 0 }
  export let zoom = 4.5
  export let activeTool = 'select'
  export let routingDrcConflict = false
  export let routingStart = null
  export let showRatsnest = true
  export let showSilkscreen = true
  export let showTopCopper = true
  export let showBottomCopper = true
  export let fitToBoard = () => {}
  export let resetView = () => {}
</script>

{#if autoRouteFeedback}
  <div class="pcb-feedback-toast">
    <span>{autoRouteFeedback}</span>
  </div>
{/if}

<div class="pcb-hud pcb-hud-bottom-left">
  <div class="pcb-drc-status">
    <span class="pcb-status-dot" class:pcb-dot-ok={drcResults.ok} class:pcb-dot-warn={!drcResults.ok}></span>
    <span class="pcb-status-text">
      {drcResults.ok ? 'DRC: 100% Terhubung' : `Belum Terhubung: ${drcResults.unroutedCount} jalur`}
    </span>
  </div>
  <span class="pcb-hud-sep">•</span>
  <span class="pcb-hud-zoom font-mono">Zoom: {Math.round(zoom * 30)}%</span>
  <span class="pcb-hud-sep">•</span>
  <button on:click={fitToBoard} class="pcb-link-btn">Fit Board</button>
  <span class="pcb-hud-sep">•</span>
  <button on:click={resetView} class="pcb-link-btn">Reset</button>
</div>

{#if activeTool === 'route'}
  <div class="pcb-hud pcb-hud-center">
    <span class="pcb-route-tip" class:pcb-route-warn={routingDrcConflict}>
      {#if routingDrcConflict}
        ⚠️ <strong>Pelanggaran Clearance DRC (&lt;0.25mm)</strong>: Posisi kursor terlalu dekat dengan pad/net lain!
      {:else if !routingStart}
        ⚡ Klik pad komponen untuk mulai menarik jalur tembaga
      {:else}
        📍 Klik titik belokan (45°) atau klik pad target untuk menyelesaikan (Halo DRC Aman ✓)
      {/if}
    </span>
  </div>
{/if}

<div class="pcb-hud pcb-hud-top-right">
  <label class="pcb-toggle-row">
    <input type="checkbox" bind:checked={showRatsnest} class="pcb-chk" />
    <span class="pcb-toggle-lbl">Garis Pandu (Ratsnest)</span>
  </label>
  <label class="pcb-toggle-row">
    <input type="checkbox" bind:checked={showSilkscreen} class="pcb-chk" />
    <span class="pcb-toggle-lbl">Silkscreen Putih</span>
  </label>
  <label class="pcb-toggle-row pcb-toggle-top">
    <input type="checkbox" bind:checked={showTopCopper} class="pcb-chk" />
    <span class="pcb-toggle-lbl">Top Copper (F.Cu)</span>
  </label>
  <label class="pcb-toggle-row pcb-toggle-bottom">
    <input type="checkbox" bind:checked={showBottomCopper} class="pcb-chk" />
    <span class="pcb-toggle-lbl">Bottom Copper (B.Cu)</span>
  </label>
</div>

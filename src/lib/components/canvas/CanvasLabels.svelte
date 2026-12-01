<script>
  import {
    labels, selection, activeTool,
    removeLabel, updateLabel, pushHistory
  } from '$lib/store/diagram.js'

  export let vscale = 1
  export let snap = (v) => Math.round(v / 20) * 20

  function onLabelMouseDown(e, lbl) {
    if ($activeTool === 'delete') {
      removeLabel(lbl.id)
      return
    }
    selection.set({ id: lbl.id, type: 'label' })
    e.stopPropagation()

    if ($activeTool === 'select') {
      const startX = e.clientX
      const startY = e.clientY
      const origX = lbl.x
      const origY = lbl.y
      let moved = false

      function onLblMove(me) {
        const dx = (me.clientX - startX) / vscale
        const dy = (me.clientY - startY) / vscale
        if (!moved && Math.hypot(dx, dy) > 3) {
          pushHistory()
          moved = true
        }
        if (moved) {
          updateLabel(lbl.id, { x: snap(origX + dx), y: snap(origY + dy) })
        }
      }

      function onLblUp() {
        window.removeEventListener('mousemove', onLblMove)
        window.removeEventListener('mouseup', onLblUp)
      }

      window.addEventListener('mousemove', onLblMove)
      window.addEventListener('mouseup', onLblUp)
    }
  }
</script>

{#each $labels as lbl (lbl.id)}
  {@const sel = $selection?.id === lbl.id}
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <text
    x={lbl.x}
    y={lbl.y}
    font-size={lbl.fontSize ?? 14}
    fill={lbl.color ?? '#facc15'}
    font-weight="600"
    font-family="-apple-system, sans-serif"
    class="lbl-node"
    class:lbl-sel={sel}
    on:mousedown={(e) => onLabelMouseDown(e, lbl)}
    role="button"
    tabindex="0"
  >{lbl.text}</text>
{/each}

<style>
  .lbl-node { cursor: pointer; user-select: none; }
  .lbl-sel { filter: drop-shadow(0 0 4px #38bdf8); }
</style>

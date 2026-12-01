import { showPrompt } from '$lib/store/dialog.js'
import { addComponent, selection, multiSelection, pushHistory, updateSheetConfig } from '$lib/store/diagram.js'
import { snap } from '$lib/engine/geometry.js'

export function quickPlaceCanvasComp(compId, center, flashStatus) {
  const c = addComponent({ id: compId, x: snap(center.x - 35), y: snap(center.y - 30) })
  selection.set({ id: c.instanceId, type: 'component' })
  multiSelection.set([{ id: c.instanceId, type: 'component' }])
  pushHistory()
  flashStatus(`Part ${c.name || c.id} placed ✓`)
  return c
}

export function panToCanvasComp(comp, cw, ch, vscale, setViewport) {
  if (!comp) return
  selection.set({ id: comp.instanceId, type: 'component' })
  multiSelection.set([{ id: comp.instanceId, type: 'component' }])
  setViewport(cw / 2 - (comp.x + comp.width / 2) * vscale, ch / 2 - (comp.y + comp.height / 2) * vscale, vscale)
}

export function computeBoundsViewport(cs, cw, ch, { pad = 80, maxScale = 2, minScale = 0.15 } = {}) {
  if (!cs.length || !cw || !ch) return null
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  cs.forEach(c => {
    minX = Math.min(minX, c.x); minY = Math.min(minY, c.y)
    maxX = Math.max(maxX, c.x + c.width); maxY = Math.max(maxY, c.y + c.height)
  })
  const sw = maxX - minX + 1, sh = maxY - minY + 1
  if (sw <= 0 || sh <= 0) return null
  const s = Math.min(maxScale, Math.max(minScale, Math.min((cw - pad * 2) / sw, (ch - pad * 2) / sh)))
  return {
    vx: (cw - (maxX + minX) * s) / 2,
    vy: (ch - (maxY + minY) * s) / 2,
    vscale: s
  }
}

export async function editSheetTitlePrompt(sheetCfg, projectName) {
  const cur = sheetCfg?.title || projectName || 'Schematic Design'
  const newTitle = await showPrompt({
    title: 'Edit Judul Skematik',
    message: 'Masukkan judul skematik untuk Title Block:',
    defaultValue: cur,
    placeholder: 'Judul Skematik...'
  })
  if (newTitle !== null && newTitle.trim()) {
    updateSheetConfig({ title: newTitle.trim() })
  }
}

export function createTouchHandlers(ctx) {
  let touchPanStart = null
  let touchStartDist = 0
  let touchStartScale = 1
  let touchStartCenter = { x: 0, y: 0 }

  function onTouchStart(e) {
    const { vx, vy, vscale, containerEl } = ctx.getView()
    if (e.touches.length === 1) {
      const t = e.touches[0]
      touchPanStart = { x: t.clientX - vx, y: t.clientY - vy }
    } else if (e.touches.length === 2) {
      touchPanStart = null
      const t1 = e.touches[0], t2 = e.touches[1]
      touchStartDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)
      touchStartScale = vscale
      const rect = containerEl?.getBoundingClientRect() ?? { left: 0, top: 0 }
      touchStartCenter = {
        x: (t1.clientX + t2.clientX) / 2 - rect.left,
        y: (t1.clientY + t2.clientY) / 2 - rect.top
      }
    }
  }

  function onTouchMove(e) {
    const { vx, vy, vscale } = ctx.getView()
    if (e.touches.length === 1 && touchPanStart) {
      const t = e.touches[0]
      const nx = t.clientX - touchPanStart.x
      const ny = t.clientY - touchPanStart.y
      if (isFinite(nx) && isFinite(ny)) ctx.setPos(nx, ny)
    } else if (e.touches.length === 2 && touchStartDist > 0) {
      e.preventDefault()
      const t1 = e.touches[0], t2 = e.touches[1]
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)
      const ns = Math.min(4, Math.max(0.12, touchStartScale * (dist / touchStartDist)))
      if (isFinite(ns) && ns > 0) {
        ctx.setViewport(
          touchStartCenter.x - (touchStartCenter.x - vx) * (ns / vscale),
          touchStartCenter.y - (touchStartCenter.y - vy) * (ns / vscale),
          ns
        )
      }
    }
  }

  function onTouchEnd() {
    touchPanStart = null
    touchStartDist = 0
  }

  return { onTouchStart, onTouchMove, onTouchEnd }
}

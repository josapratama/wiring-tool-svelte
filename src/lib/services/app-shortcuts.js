import { get } from 'svelte/store'
import {
  undo, redo, selection, multiSelection,
  duplicateComponent, duplicateComponents
} from '$lib/store/diagram.js'

export function createAppKeyHandler(ctx) {
  return function onKeyDown(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) return

    if ((e.ctrlKey && (e.key === 'k' || e.key === 'K')) || e.key === '/') {
      e.preventDefault()
      ctx.openQuickPalette()
      return
    }

    if (e.key === '?') { ctx.toggleShortcuts(); return }
    if (e.key === 'Escape') { ctx.closeAllModals() }

    if (e.ctrlKey && (e.key === 'z' || e.key === 'Z')) { undo(); return }
    if (e.ctrlKey && (e.key === 'y' || e.key === 'Y')) { redo(); return }

    if (e.ctrlKey && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault()
      ctx.selectAll()
      return
    }

    const canvasRef = ctx.getCanvasRef()
    if ((e.key === 'F' || e.key === 'f') && e.shiftKey) {
      canvasRef.zoomToSelection?.()
      return
    }
    if ((e.key === 'x' || e.key === 'X') && !e.ctrlKey && !e.altKey) { e.preventDefault(); ctx.doFlipX(); return }
    if ((e.key === 'y' || e.key === 'Y') && !e.ctrlKey && !e.altKey) { e.preventDefault(); ctx.doFlipY(); return }
    if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.altKey) { e.preventDefault(); ctx.placeVCC(); return }
    if ((e.key === 'g' || e.key === 'G') && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      if (e.shiftKey) ctx.placeGND()
      else canvasRef.toggleGrid?.()
      return
    }
    if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      ctx.doRotate(e.shiftKey ? -90 : 90)
      return
    }
    if (e.ctrlKey && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault()
      const ms = get(multiSelection)
      const sel = get(selection)
      if (ms.length > 1) {
        duplicateComponents(ms.filter(s => s.type === 'component').map(s => s.id))
      } else if (sel?.type === 'component') {
        duplicateComponent(sel.id)
      }
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') { ctx.doDelete(); return }

    const MAP = { v: 'select', V: 'select', w: 'wire', W: 'wire', l: 'label', L: 'label', t: 'label', T: 'label' }
    if (MAP[e.key]) { ctx.setTool(MAP[e.key]); return }
    if (e.key === 'Escape') { ctx.setTool('select'); return }
    if ((e.key === 'f' || e.key === 'F') && !e.shiftKey) canvasRef.fitView?.()
    if (e.key === 'm' || e.key === 'M') canvasRef.toggleMinimap?.()
  }
}

import { get } from 'svelte/store'
import {
  components, wires, selection, multiSelection, activeTool,
  removeWire, removeComponent, updateLabel, updateComponent, updateWire,
  duplicateComponent, rotateComponent, flipComponents, autoConnectBus
} from '$lib/store/diagram.js'
import { showAlert, showPrompt } from '$lib/store/dialog.js'

export function executeCanvasCtxAction(action, saved, helpers) {
  if (!saved) return
  const t = saved.target
  if (action === 'rotate' && t?.instanceId) rotateComponent(t.instanceId, 90)
  if (action === 'flipX' && t?.instanceId) flipComponents([t.instanceId], 'x')
  if (action === 'flipY' && t?.instanceId) flipComponents([t.instanceId], 'y')
  if (action === 'placeGnd') helpers.quickPlaceComponent('gnd-flag')
  if (action === 'placeVcc') helpers.quickPlaceComponent('vcc-flag')
  if (action === 'delete') {
    if (t?.instanceId) removeComponent(t.instanceId)
    else if (t?.id) removeWire(t.id)
  }
  if (action === 'duplicate' && t?.instanceId) duplicateComponent(t.instanceId)
  if (action === 'rename' && t?.instanceId) {
    showPrompt({
      title: 'Ubah Nama Komponen', message: 'Masukkan nama atau label baru untuk komponen ini:',
      defaultValue: t.label || '', placeholder: 'Nama komponen...', icon: '🏷️'
    }).then(newLabel => {
      if (newLabel !== null && newLabel.trim()) updateComponent(t.instanceId, { label: newLabel.trim() })
    })
  }
  if (action === 'editLabel' && t?.id) {
    showPrompt({
      title: 'Label Kabel', message: 'Masukkan teks label penjelas pada kabel ini:',
      defaultValue: t.label ?? '', placeholder: 'Contoh: I2C_SDA, 5V_MAIN...', icon: '🏷️'
    }).then(newLabel => {
      if (newLabel !== null) updateWire(t.id, { label: newLabel.trim() })
    })
  }
  if (action === 'fitView') helpers.fitView()
  if (action === 'toggleGrid') helpers.toggleGrid()
  if (action === 'addLabel') activeTool.set('label')
  if (action === 'clearSel') { selection.set(null); multiSelection.set([]) }
  if (action === 'connections' && t?.instanceId) {
    const ws = get(wires)
    const cs = get(components)
    const conns = ws.filter(w => w.fromComp === t.instanceId || w.toComp === t.instanceId)
    if (conns.length === 0) {
      showAlert({ title: 'Daftar Koneksi', message: 'Komponen ini belum memiliki kabel atau koneksi terhubung.', icon: '🔌' })
    } else {
      const lines = conns.map(w => {
        const fromName = cs.find(c => c.instanceId === w.fromComp)?.label ?? w.fromComp
        const toName = cs.find(c => c.instanceId === w.toComp)?.label ?? w.toComp
        return `• ${fromName}:${w.fromPin} ──▶ ${toName}:${w.toPin} [${w.label || w.color}]`
      }).join('\n')
      showAlert({ title: `Daftar Koneksi (${conns.length})`, message: lines, icon: '🔌' })
    }
  }
  if (action === 'autoConnect' && t?.instanceId) {
    const res = autoConnectBus(t.instanceId)
    if (res.success) {
      showAlert({ title: 'Auto-Connect Berhasil', message: `Berhasil menghubungkan ${res.count} jalur kabel antara ${res.targetName} dan ${res.mcuName}.`, icon: '⚡' })
    } else {
      showAlert({ title: 'Auto-Connect Gagal', message: res.message, icon: '⚠️' })
    }
  }
  if (action === 'wireColor' && t?.id) selection.set({ id: t.id, type: 'wire' })
}
export function handleCanvasKeyDown(e, helpers) {
    if (e.target.tagName === 'INPUT' || e.target.contentEditable === 'true') return
    if (e.key === 'Escape') { wireStart = null; snapTarget = null; selection.set(null); multiSelection.set([]) }

    // Feature 9: arrow nudge
    const NUDGE = e.shiftKey ? 5 : 20
    const dirs  = { ArrowLeft:[-NUDGE,0], ArrowRight:[NUDGE,0], ArrowUp:[0,-NUDGE], ArrowDown:[0,NUDGE] }
    if (dirs[e.key]) {
      e.preventDefault()
      const [dx, dy] = dirs[e.key]
      // BUG FIX: build a unified set to avoid double-moving a component
      // that is both in get(selection) and get(multiSelection)
      const toMove = new Set()
      if ($selection?.type === 'component') toMove.add($selection.id)
      get(multiSelection).forEach(s => { if (s.type === 'component') toMove.add(s.id) })
      toMove.forEach(id => {
        const c = get(components).find(c => c.instanceId === id)
        if (c) updateComponent(c.instanceId, { x: c.x+dx, y: c.y+dy })
      })
    }
  }

  onMount(() => {
    // bind:this is guaranteed set before onMount in Svelte 5 legacy mode.
    // We still guard with a check just in case.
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

    // Svelte calls the returned function on component destroy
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
  // ── Touch Gestures (Mobile/Tablet Pan & Pinch-Zoom) ─────────
  let touchPanStart = null
  let touchStartDist = 0
  let touchStartScale = 1
  let touchStartCenter = { x: 0, y: 0 }


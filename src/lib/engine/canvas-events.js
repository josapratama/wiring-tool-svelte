import { get } from 'svelte/store'
import {
  components, wires, selection, multiSelection, activeTool,
  addWire, addLabel, removeWire, removeComponent, pushHistory, updateComponent
} from '$lib/store/diagram.js'
import { snap, nearestPin } from '$lib/engine/geometry.js'
import { showPrompt } from '$lib/store/dialog.js'

export function createCanvasEventHandlers(ctx) {
  function onMouseDown(e) {
    const s = ctx.getState()
    if (e.button === 1 || (e.button === 0 && e.altKey) || (e.button === 0 && get(activeTool) === 'pan')) {
      ctx.setState({ panning: true, panStart: { x: e.clientX - s.vx, y: e.clientY - s.vy } })
      e.preventDefault()
      return
    }
    if (e.button !== 0) return

    const w = ctx.s2w(e.clientX, e.clientY)
    const tool = get(activeTool)

    if (tool === 'wire') {
      if (s.wireStart) {
        const target = s.snapTarget ?? nearestPin(get(components), w.x, w.y, 26, s.wireStart.comp.instanceId, s.wireStart.pinId)
        if (target && target.comp.instanceId !== s.wireStart.comp.instanceId) {
          addWire({
            fromComp: s.wireStart.comp.instanceId, fromPin: s.wireStart.pinId,
            toComp: target.comp.instanceId, toPin: target.pinId,
            color: s.wireColor, label: ctx.autoLabel(s.wireStart.pinId, target.pinId)
          })
        }
        ctx.setState({ wireStart: null, snapTarget: null })
      } else {
        const hit = nearestPin(get(components), w.x, w.y, 26)
        if (hit) ctx.setState({ wireStart: hit })
      }
      return
    }

    if (tool === 'label') {
      showPrompt({ title: 'Tambah Label Teks', message: 'Masukkan teks label pada kanvas skematik:', placeholder: 'Contoh: Catatan, VCC_3V3...', icon: '📝' })
        .then(text => { if (text && text.trim()) addLabel({ x: snap(w.x), y: snap(w.y), text: text.trim() }) })
      return
    }

    if (tool === 'select') {
      if (e.target === s.svgEl || e.target.classList?.contains('grid-bg')) {
        selection.set(null); multiSelection.set([])
        ctx.setState({ selBox: { active: true, sx: w.x, sy: w.y, ex: w.x, ey: w.y } })
      }
    }
  }

  function onPinClick({ detail: { comp, pinId } }) {
    const tool = get(activeTool)
    if (tool === 'delete') return
    const s = ctx.getState()
    if (!s.wireStart) {
      activeTool.set('wire')
      ctx.setState({ wireStart: { comp, pinId } })
    } else if (s.wireStart.comp.instanceId === comp.instanceId && s.wireStart.pinId === pinId) {
      ctx.setState({ wireStart: null, snapTarget: null })
    } else {
      addWire({
        fromComp: s.wireStart.comp.instanceId, fromPin: s.wireStart.pinId,
        toComp: comp.instanceId, toPin: pinId,
        color: s.wireColor, label: ctx.autoLabel(s.wireStart.pinId, pinId)
      })
      ctx.setState({ wireStart: null, snapTarget: null })
    }
  }

  function onSelectNode({ detail: { comp, shift } }) {
    const tool = get(activeTool)
    if (tool === 'delete') { removeComponent(comp.instanceId); return }
    if (shift) {
      const cur = get(multiSelection)
      const exists = cur.some(s => s.id === comp.instanceId)
      const next = exists ? cur.filter(s => s.id !== comp.instanceId) : [...cur, { id: comp.instanceId, type: 'component' }]
      multiSelection.set(next)
      selection.set(next.length === 1 ? next[0] : null)
    } else {
      const cur = get(multiSelection)
      if (!cur.some(s => s.id === comp.instanceId)) {
        selection.set({ id: comp.instanceId, type: 'component' })
        multiSelection.set([{ id: comp.instanceId, type: 'component' }])
      }
    }
  }

  let dragStartMap = {}
  function onNodeDragStart({ detail: { instanceId } }) {
    pushHistory()
    const cs = get(components)
    const ids = get(multiSelection).filter(s => s.type === 'component').map(s => s.id)
    if (!ids.includes(instanceId)) ids.push(instanceId)
    dragStartMap = {}
    ids.forEach(id => {
      const c = cs.find(x => x.instanceId === id)
      if (c) dragStartMap[id] = { x: c.x, y: c.y }
    })
  }

  function onNodeDragged({ detail: { instanceId, nx, ny } }) {
    const orig = dragStartMap[instanceId]
    if (!orig) { updateComponent(instanceId, { x: nx, y: ny }); return }
    const dx = nx - orig.x, dy = ny - orig.y
    const ids = Object.keys(dragStartMap)
    if (ids.length <= 1) {
      updateComponent(instanceId, { x: nx, y: ny })
    } else {
      ids.forEach(id => {
        const o = dragStartMap[id]
        if (o) updateComponent(id, { x: snap(o.x + dx), y: snap(o.y + dy) })
      })
    }
  }

  return { onMouseDown, onPinClick, onSelectNode, onNodeDragStart, onNodeDragged }
}

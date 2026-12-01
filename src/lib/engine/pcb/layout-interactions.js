import { snapToPcbGrid } from '$lib/engine/pcb-engine.js'
import {
  activeHighlightedNet, addCopperTrace, removeCopperTrace,
  clearCopperTraces, addPcbVia, removePcbVia, clearPcbVias
} from '$lib/store/diagram.js'

export function createPcbInteractionHandlers(ctx) {
  function handlePadClick(e, comp, pad, padXmm, padYmm, padIndex = 0) {
    if (e && e.stopPropagation) e.stopPropagation()
    const s = ctx.getState()
    if (s.activeTool === 'route') {
      const padNet = ctx.getPadNetId(comp, pad, padIndex)
      if (!s.routingStart) {
        ctx.setState({
          routingStart: { compId: comp.instanceId, padNum: pad.num, xMm: padXmm, yMm: padYmm, netId: padNet },
          routingCurrent: { xMm: padXmm, yMm: padYmm }
        })
        if (padNet) activeHighlightedNet.set(padNet)
      } else {
        if (s.routingStart.xMm !== padXmm || s.routingStart.yMm !== padYmm) {
          addCopperTrace({
            layer: s.activeLayer, x1: s.routingStart.xMm, y1: s.routingStart.yMm,
            x2: padXmm, y2: padYmm, widthMm: s.activeTraceWidth,
            netId: s.routingStart.netId || padNet
          })
        }
        ctx.setState({ routingStart: null, routingCurrent: null, snappedPad: null })
        ctx.updateRatsnest()
      }
    } else if (s.activeTool === 'select') {
      ctx.setState({ selectedCompId: comp.instanceId, selectedTraceId: null })
      const padNet = ctx.getPadNetId(comp, pad, padIndex)
      if (padNet) activeHighlightedNet.set(padNet)
    }
  }

  function handleCanvasClick(e) {
    const s = ctx.getState()
    if (s.activeTool === 'ruler') {
      const rect = e.currentTarget.getBoundingClientRect()
      const mmX = Number(snapToPcbGrid((e.clientX - rect.left - s.panX) / s.zoom, s.gridStepMm).toFixed(2))
      const mmY = Number(snapToPcbGrid((e.clientY - rect.top - s.panY) / s.zoom, s.gridStepMm).toFixed(2))
      if (!s.rulerStart) {
        ctx.setState({ rulerStart: { xMm: mmX, yMm: mmY }, rulerCurrent: { xMm: mmX, yMm: mmY } })
      } else {
        const dist = Math.hypot(mmX - s.rulerStart.xMm, mmY - s.rulerStart.yMm)
        if (dist >= 0.5) {
          ctx.addDimension({
            id: 'dim-' + Date.now(), x1: s.rulerStart.xMm, y1: s.rulerStart.yMm,
            x2: mmX, y2: mmY, distMm: Number(dist.toFixed(2)),
            dx: Number(Math.abs(mmX - s.rulerStart.xMm).toFixed(2)),
            dy: Number(Math.abs(mmY - s.rulerStart.yMm).toFixed(2))
          })
        }
        ctx.setState({ rulerStart: null, rulerCurrent: null })
      }
      return
    }

    if (s.activeTool === 'text') {
      const rect = e.currentTarget.getBoundingClientRect()
      const mmX = Number(snapToPcbGrid((e.clientX - rect.left - s.panX) / s.zoom, s.gridStepMm).toFixed(2))
      const mmY = Number(snapToPcbGrid((e.clientY - rect.top - s.panY) / s.zoom, s.gridStepMm).toFixed(2))
      const defaultText = prompt('Masukkan teks silkscreen untuk PCB:', 'GND / TX / RX')
      if (defaultText && defaultText.trim()) {
        ctx.addSilkscreenText({
          id: 'txt-' + Date.now(), text: defaultText.trim(),
          xMm: mmX, yMm: mmY, layer: s.activeLayer, sizeMm: 2.0, rotation: 0
        })
      }
      return
    }

    if (s.activeTool === 'via') {
      const rect = e.currentTarget.getBoundingClientRect()
      const mmX = snapToPcbGrid((e.clientX - rect.left - s.panX) / s.zoom, s.gridStepMm)
      const mmY = snapToPcbGrid((e.clientY - rect.top - s.panY) / s.zoom, s.gridStepMm)
      if (mmX >= 0 && mmX <= s.boardWidthMm && mmY >= 0 && mmY <= s.boardHeightMm) {
        addPcbVia({ xMm: mmX, yMm: mmY, outerMm: 0.8, drillMm: 0.45 })
        if (s.routingStart) {
          addCopperTrace({
            layer: s.activeLayer, x1: s.routingStart.xMm, y1: s.routingStart.yMm,
            x2: mmX, y2: mmY, widthMm: s.activeTraceWidth
          })
          ctx.setState({
            activeLayer: s.activeLayer === 'top' ? 'bottom' : 'top',
            routingStart: { xMm: mmX, yMm: mmY },
            routingCurrent: { xMm: mmX, yMm: mmY }
          })
        }
      }
      return
    }

    if (s.activeTool === 'route') {
      if (s.snappedPad) {
        handlePadClick(e, s.snappedPad.comp, s.snappedPad.pad, s.snappedPad.xMm, s.snappedPad.yMm, s.snappedPad.padIndex)
        return
      }
      if (s.routingStart && s.routingCurrent) {
        addCopperTrace({
          layer: s.activeLayer, x1: s.routingStart.xMm, y1: s.routingStart.yMm,
          x2: s.routingCurrent.xMm, y2: s.routingCurrent.yMm,
          widthMm: s.activeTraceWidth, netId: s.routingStart.netId
        })
        ctx.setState({ routingStart: { ...s.routingCurrent, netId: s.routingStart.netId } })
        ctx.updateRatsnest()
        return
      }
    } else {
      ctx.setState({ selectedCompId: null, selectedTraceId: null, routingStart: null, routingCurrent: null })
      activeHighlightedNet.set(null)
    }
  }

  function handleCanvasContextMenu(e) {
    if (ctx.getState().routingStart) {
      e.preventDefault()
      ctx.setState({ routingStart: null, routingCurrent: null })
    }
  }

  function deleteSelectedTrace() {
    const { selectedTraceId } = ctx.getState()
    if (selectedTraceId) {
      removeCopperTrace(selectedTraceId)
      removePcbVia(selectedTraceId)
      ctx.setState({ selectedTraceId: null })
    }
  }

  function clearAllTraces() {
    clearCopperTraces()
    clearPcbVias()
    ctx.setState({ selectedTraceId: null, routingStart: null })
    ctx.updateRatsnest()
  }

  function onKeyDown(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
    const s = ctx.getState()
    if (e.key === 'Escape') {
      ctx.setState({ routingStart: null, routingCurrent: null, rulerStart: null, rulerCurrent: null, selectedCompId: null, selectedTraceId: null })
    } else if (e.key === 'r' || e.key === 'R') {
      if (s.selectedCompId) ctx.rotateSelectedComponent(90)
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (s.selectedTraceId) deleteSelectedTrace()
    } else if (e.key === 'v' || e.key === 'V') {
      ctx.setState({ activeTool: 'via' })
    } else if (e.key === 'l' || e.key === 'L') {
      ctx.setState({ activeLayer: s.activeLayer === 'top' ? 'bottom' : 'top' })
    }
  }

  return { handlePadClick, handleCanvasClick, handleCanvasContextMenu, deleteSelectedTrace, clearAllTraces, onKeyDown }
}

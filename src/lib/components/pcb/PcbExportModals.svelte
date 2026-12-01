<script>
  import PcbExportModal from './PcbExportModal.svelte'
  import GerberInspectorModal from './GerberInspectorModal.svelte'
  import PcbEtchModal from './PcbEtchModal.svelte'

  export let showExportModal = false
  export let showGerberInspector = false
  export let showEtchModal = false
  export let inspectedGerbers = {}
  export let boardWidthMm = 100
  export let boardHeightMm = 80
  export let onExport = () => {}
  export let onDownloadZip = () => {}
  export let onFlash = () => {}
</script>

<PcbExportModal bind:show={showExportModal} on:export={onExport} />

<GerberInspectorModal
  bind:show={showGerberInspector}
  gerbers={inspectedGerbers}
  {boardWidthMm}
  {boardHeightMm}
  on:download-zip={onDownloadZip}
  on:flash={e => onFlash(e.detail)}
/>

<PcbEtchModal bind:show={showEtchModal} projectName="PCB_Etching" />

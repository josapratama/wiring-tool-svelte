<script>
  import ERCModal from '$lib/components/ERCModal.svelte'
  import CodeGenModal from '$lib/components/CodeGenModal.svelte'
  import WokwiModal from '$lib/components/WokwiModal.svelte'
  import QuickPaletteModal from '$lib/components/QuickPaletteModal.svelte'
  import DialogModal from '$lib/components/DialogModal.svelte'
  import StatsModal from '$lib/components/modals/StatsModal.svelte'
  import HelpModal from '$lib/components/modals/HelpModal.svelte'
  import VersionHistoryModal from '$lib/components/modals/VersionHistoryModal.svelte'
  import OscilloscopeModal from '$lib/components/modals/OscilloscopeModal.svelte'
  import CustomComponentModal from '$lib/components/CustomComponentModal.svelte'
  import EngineeringCalcModal from '$lib/components/modals/EngineeringCalcModal.svelte'
  import CircuitSnippetsModal from '$lib/components/modals/CircuitSnippetsModal.svelte'
  import PinoutCheatSheetModal from '$lib/components/modals/PinoutCheatSheetModal.svelte'
  import SchematicDiffModal from '$lib/components/modals/SchematicDiffModal.svelte'
  import {
    selection,
    components as compsStore,
    wires as wiresStore,
    sheets,
    getAllSheetsMerged,
    is3dViewerOpen,
    isSerialMonitorOpen
  } from '$lib/store/diagram.js'

  $: mergedData = ($compsStore, $wiresStore, $sheets.length > 1)
    ? getAllSheetsMerged()
    : { components: $compsStore, wires: $wiresStore }

  export let showStats = false
  export let statsData = {}
  export let showShortcuts = false
  export let showERCModal = false
  export let ercResult = {}
  export let showCodeGenModal = false
  export let showWokwiModal = false
  export let showQuickPalette = false
  export let showBomModal = false
  export let showSnapshotModal = false
  export let showDiffModal = false
  export let diffInitialSnapshotId = ''
  export let showCustomCompModal = false
  export let showScopeModal = false
  export let showCalcModal = false
  export let showSnippetsModal = false
  export let showPinoutModal = false
  export let projectName = ''
  export let canvasRef = {}
  export let flash = () => {}
  export let handleQuickAction = () => {}
  export let insertCircuitSnippet = () => {}
</script>

<StatsModal bind:show={showStats} {statsData} on:close={() => showStats = false} />
<HelpModal bind:show={showShortcuts} on:close={() => showShortcuts = false} />

<ERCModal
  bind:show={showERCModal}
  {ercResult}
  on:selectwire={e => {
    selection.set({ id: e.detail, type: 'wire' })
    showERCModal = false
  }}
  on:selectcomp={e => {
    selection.set({ id: e.detail, type: 'component' })
    showERCModal = false
  }}
/>

<CodeGenModal bind:show={showCodeGenModal} components={mergedData.components} wires={mergedData.wires} {projectName} />
<WokwiModal bind:show={showWokwiModal} components={mergedData.components} wires={mergedData.wires} {projectName} />

<QuickPaletteModal
  bind:show={showQuickPalette}
  canvasCenter={canvasRef.getViewCenter?.() || { x: 400, y: 300 }}
  on:added={() => flash('Komponen ditambahkan ke kanvas ✓')}
  on:action={handleQuickAction}
/>

<DialogModal />

{#if $is3dViewerOpen}
  {#await import('$lib/components/Pcb3dViewerModal.svelte') then { default: Pcb3dViewerModal }}
    <Pcb3dViewerModal onClose={() => is3dViewerOpen.set(false)} />
  {/await}
{/if}

{#if $isSerialMonitorOpen}
  {#await import('$lib/components/SerialMonitorModal.svelte') then { default: SerialMonitorModal }}
    <SerialMonitorModal onClose={() => isSerialMonitorOpen.set(false)} />
  {/await}
{/if}

{#if showBomModal}
  {#await import('$lib/components/BomCostEstimatorModal.svelte') then { default: BomCostEstimatorModal }}
    <BomCostEstimatorModal bind:show={showBomModal} {projectName} />
  {/await}
{/if}

<VersionHistoryModal
  bind:show={showSnapshotModal}
  {projectName}
  on:restored={e => flash(`Proyek berhasil dipulihkan ke: ${e.detail} ✓`)}
  on:open-diff={e => { diffInitialSnapshotId = e.detail; showDiffModal = true }}
/>

<SchematicDiffModal
  bind:show={showDiffModal}
  {projectName}
  initialSnapshotId={diffInitialSnapshotId}
  on:restored={e => flash(`Proyek berhasil dipulihkan ke: ${e.detail} ✓`)}
/>

<CustomComponentModal
  bind:show={showCustomCompModal}
  on:created={() => flash('Komponen kustom baru berhasil disimpan ke EELib ✓')}
/>

<OscilloscopeModal bind:show={showScopeModal} />
<EngineeringCalcModal bind:show={showCalcModal} />

<CircuitSnippetsModal
  bind:show={showSnippetsModal}
  on:insert-snippet={e => insertCircuitSnippet(e.detail)}
/>

<PinoutCheatSheetModal bind:show={showPinoutModal} />

<script>
  import { createEventDispatcher } from 'svelte'
  import { historyMeta, jumpToHistorySteps } from '$lib/store/diagram.js'
  import WireColorPicker from './WireColorPicker.svelte'

  export let curTool = 'select'
  export let routingMode = 'orthogonal' // 'orthogonal' | 'curved' | 'direct'
  export let activeColor = '#22c55e'
  export let edaGridType = 'dots'
  export let showDrawingSheet = true
  export let showPowerFlow = false
  export let isLightMode = false

  const dispatch = createEventDispatcher()

  let showMoreMenu = false
  let showHistoryMenu = false

  const TOOLS = [
    { id: 'select', label: 'Select', icon: '⬚', title: 'Pilih & Geser Komponen (V / Esc)' },
    { id: 'wire',   label: 'Wire',   icon: '⚡', title: 'Tarik Kabel / Jalur Sirkuit (W)' },
    { id: 'label',  label: 'Label',  icon: 'T',  title: 'Pasang Teks / Label Net (T)' }
  ]

  function toggleMore(e) {
    e.stopPropagation()
    showMoreMenu = !showMoreMenu
    showHistoryMenu = false
  }

  function toggleHistory(e) {
    e.stopPropagation()
    showHistoryMenu = !showHistoryMenu
    showMoreMenu = false
  }

  function runMore(eventName) {
    showMoreMenu = false
    dispatch(eventName)
  }
</script>

<svelte:window on:click={() => { showMoreMenu = false; showHistoryMenu = false }} />

<div class="toolbar cad-action-strip" class:light-toolbar={isLightMode}>
  <div class="toolbar-scroll">
    <!-- Tool Segment -->
    <div class="tg tool-group">
      {#each TOOLS as t}
        <button
          class="tbtn"
          class:active={curTool === t.id}
          title={t.title}
          on:click={() => dispatch('set-tool', t.id)}
        >
          <span class="tbtn-icon">{t.icon}</span>
          <span class="tbtn-txt">{t.label}</span>
        </button>
      {/each}
      <div class="tg-sep"></div>

      <!-- Quick Net Ports -->
      <button class="tbtn flag-btn" on:click={() => dispatch('place-gnd')} title="Pasang Ground Port (⏚ GND) [Shift+G]">
        <span class="tbtn-icon">⏚</span>
        <span class="tbtn-txt">GND</span>
      </button>
      <button class="tbtn flag-btn" on:click={() => dispatch('place-vcc', 'vcc-flag')} title="Pasang Power Port (▲ +5V) [P]">
        <span class="tbtn-icon">▲</span>
        <span class="tbtn-txt">VCC</span>
      </button>
    </div>

    <!-- Routing Mode -->
    <div class="tg routing-tg">
      <button
        class="tbtn mode-btn"
        class:active={routingMode === 'orthogonal'}
        on:click={() => dispatch('set-routing-mode', 'orthogonal')}
        title="Siku 90° (Orthogonal)"
      >
        <span>⎶</span> <span class="tbtn-txt">Siku</span>
      </button>
      <button
        class="tbtn mode-btn"
        class:active={routingMode === 'curved'}
        on:click={() => dispatch('set-routing-mode', 'curved')}
        title="Lengkung (Smooth Bezier)"
      >
        <span>〰</span> <span class="tbtn-txt">Lengkung</span>
      </button>
      <button
        class="tbtn mode-btn"
        class:active={routingMode === 'direct'}
        on:click={() => dispatch('set-routing-mode', 'direct')}
        title="Lurus (Direct)"
      >
        <span>╱</span> <span class="tbtn-txt">Lurus</span>
      </button>
    </div>

    <!-- Wire Color, Rotate & Live Probe -->
    <div class="tg quick-actions-tg">
      <WireColorPicker
        {activeColor}
        on:change={e => dispatch('change-color', e.detail)}
      />
      <button class="tbtn" on:click={() => dispatch('rotate', 90)} title="Putar Komponen 90° (R)">
        <span>↻</span> <span class="tbtn-txt">Putar</span>
      </button>
      <button class="tbtn probe-btn" class:probe-active={showPowerFlow} on:click={() => dispatch('toggle-probe')} title="Simulasi Aliran Arus / Voltage Probe">
        <span>⚡</span> <span class="tbtn-txt">Probe</span>
      </button>
    </div>

    <!-- History & Zoom Controls -->
    <div class="tg zoom-group">
      <button class="tbtn" on:click={() => dispatch('undo')} title="Undo (Ctrl+Z)">↩</button>
      <button class="tbtn" on:click={() => dispatch('redo')} title="Redo (Ctrl+Y)">↪</button>
      <div class="tg-sep"></div>
      <button class="tbtn" on:click={() => dispatch('fit-view')} title="Fit View (F)">Fit</button>
      <button class="tbtn" on:click={() => dispatch('zoom-in')} title="Zoom In (+)">+</button>
      <button class="tbtn" on:click={() => dispatch('zoom-out')} title="Zoom Out (−)">−</button>
    </div>
  </div>

  <!-- Secondary / Rarely-Used Tools Menu & History Jump (Always Unclipped) -->
  <div class="more-wrap">
    <button
      class="tbtn"
      class:active={showHistoryMenu}
      on:click={toggleHistory}
      title="Riwayat Undo Cepat ({$historyMeta.undoCount} langkah)"
      disabled={$historyMeta.undoCount === 0}
    >
      <span>🕒</span>
    </button>

    {#if showHistoryMenu}
      <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
      <div class="more-dropdown" style="right: 88px;" on:click|stopPropagation>
        <div class="md-section">Lompat Riwayat Undo ({$historyMeta.undoCount})</div>
        {#if $historyMeta.items.length === 0}
          <div class="md-section" style="text-transform:none;font-weight:400;">Belum ada riwayat perubahan.</div>
        {:else}
          {#each $historyMeta.items as item}
            <button class="md-item" on:click={() => { jumpToHistorySteps(item.stepsBack); showHistoryMenu = false }}>
              <span>↩ {item.label}</span>
              <kbd>-{item.stepsBack}</kbd>
            </button>
          {/each}
        {/if}
      </div>
    {/if}

    <button
      class="tbtn more-btn"
      class:active={showMoreMenu}
      on:click={toggleMore}
      title="Opsi Tampilan, Transformasi & Utilitas Lainnya"
    >
      <span>⋯</span>
      <span class="tbtn-txt">Lainnya</span>
      <span class="caret">▾</span>
    </button>

    {#if showMoreMenu}
      <!-- svelte-ignore a11y-click-events-have-key-events -->
      <!-- svelte-ignore a11y-no-static-element-interactions -->
      <div class="more-dropdown" on:click|stopPropagation>
        <div class="md-section">Transformasi &amp; Warna</div>
        <button class="md-item" on:click={() => runMore('flip-x')}>
          <span>⇆ Flip Horizontal</span><kbd>X</kbd>
        </button>
        <button class="md-item" on:click={() => runMore('flip-y')}>
          <span>⇅ Flip Vertical</span><kbd>Y</kbd>
        </button>
        <button class="md-item" on:click={() => runMore('auto-color-rails')}>
          <span>🎨 Warnai Otomatis Power Rails</span>
        </button>

        <div class="md-sep"></div>
        <div class="md-section">Tampilan Kanvas</div>
        <button class="md-item" on:click={() => runMore('toggle-grid')}>
          <span>∷ Mode Grid: <b>{edaGridType.toUpperCase()}</b></span><kbd>G</kbd>
        </button>
        <button class="md-item" class:md-on={showDrawingSheet} on:click={() => runMore('toggle-sheet')}>
          <span>📄 Bingkai Drawing Sheet</span>
          <span class="md-badge">{showDrawingSheet ? 'ON' : 'OFF'}</span>
        </button>
        <button class="md-item" on:click={() => runMore('toggle-minimap')}>
          <span>🗺 Minimap Navigasi</span><kbd>M</kbd>
        </button>
        <button class="md-item" on:click={() => runMore('toggle-theme')}>
          <span>{isLightMode ? '🌙 Beralih ke Mode Gelap' : '☀️ Beralih ke Mode Terang'}</span>
        </button>
      </div>
    {/if}
  </div>
</div>

<style>
  .toolbar {
    height: 44px;
    background: #0f172a;
    border-bottom: 1px solid #1e293b;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 10px;
    gap: 6px;
    flex-shrink: 0;
    position: relative;
    z-index: 400;
    overflow: visible;
  }
  .toolbar-scroll {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
  }
  .toolbar-scroll::-webkit-scrollbar { display: none; }

  .tg {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 5px;
    border-right: 1px solid #1e293b;
    flex-shrink: 0;
  }
  .tg:last-child { border-right: none; }
  .tbtn {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 6px;
    color: #94a3b8;
    padding: 4px 6px;
    cursor: pointer;
    font-size: 12px;
    min-width: 26px;
    height: 29px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    white-space: nowrap;
    transition: all 0.14s ease;
  }
  .tbtn:hover {
    background: #1e293b;
    color: #f8fafc;
    border-color: #334155;
  }
  .tbtn.active {
    background: #0284c7;
    color: #fff;
    border-color: #38bdf8;
    box-shadow: 0 1px 6px rgba(2, 132, 199, 0.35);
  }

  .flag-btn {
    background: rgba(56, 189, 248, 0.08);
    border-color: rgba(56, 189, 248, 0.25);
    color: #38bdf8;
  }
  .flag-btn:hover {
    background: #0284c7;
    color: #fff;
    border-color: #0284c7;
  }

  .routing-tg { gap: 2px; }
  .quick-actions-tg { gap: 4px; }
  .mode-btn { font-size: 11px; font-weight: 600; padding: 3px 7px; }
  .tg-sep { width: 1px; height: 16px; background: #334155; margin: 0 3px; }
  .tbtn-icon { font-size: 13px; line-height: 1; }
  .tbtn-txt { font-size: 11.5px; font-weight: 600; }
  .caret { font-size: 10px; opacity: 0.7; }

  .probe-btn.probe-active {
    background: rgba(34, 197, 94, 0.25) !important;
    color: #4ade80 !important;
    border-color: #22c55e !important;
    box-shadow: 0 0 8px rgba(34, 197, 94, 0.4);
  }

  .more-wrap {
    position: relative;
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
    padding-left: 6px;
    border-left: 1px solid #1e293b;
  }
  .more-btn {
    background: #1e293b;
    border-color: #334155;
    color: #e2e8f0;
  }
  .more-dropdown {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    width: 248px;
    background: #0f172a;
    border: 1px solid #334155;
    border-radius: 10px;
    padding: 6px;
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
    z-index: 950;
  }
  .md-section {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #64748b;
    padding: 4px 8px 3px;
  }
  .md-sep { height: 1px; background: #1e293b; margin: 5px 4px; }
  .md-item {
    width: 100%;
    background: transparent;
    border: none;
    border-radius: 6px;
    color: #e2e8f0;
    padding: 7px 9px;
    font-size: 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    cursor: pointer;
    text-align: left;
    transition: background 0.12s;
  }
  .md-item:hover { background: #1e293b; color: #ffffff; }
  .md-item kbd {
    font-size: 10px;
    color: #94a3b8;
    background: #1e293b;
    border: 1px solid #334155;
    border-radius: 4px;
    padding: 1px 5px;
    font-family: inherit;
  }
  .md-badge {
    font-size: 10px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 999px;
    background: #1e293b;
    color: #94a3b8;
  }
  .md-item.md-on .md-badge {
    background: rgba(14, 165, 233, 0.2);
    color: #38bdf8;
  }

  /* Light Theme */
  .toolbar.light-toolbar {
    background: #ffffff;
    border-bottom-color: #e2e8f0;
  }
  .light-toolbar .tg { border-right-color: #e2e8f0; }
  .light-toolbar .more-wrap { border-left-color: #e2e8f0; }
  .light-toolbar .tbtn { color: #64748b; }
  .light-toolbar .tbtn:hover {
    background: #f1f5f9;
    color: #0f172a;
    border-color: #cbd5e1;
  }
  .light-toolbar .tbtn.active {
    background: #0284c7;
    color: #fff;
    border-color: #0284c7;
  }
  .light-toolbar .flag-btn {
    background: #e0f2fe;
    border-color: #bae6fd;
    color: #0284c7;
  }
  .light-toolbar .more-btn {
    background: #f8fafc;
    border-color: #cbd5e1;
    color: #334155;
  }
  .light-toolbar .more-dropdown {
    background: #ffffff;
    border-color: #cbd5e1;
    box-shadow: 0 14px 36px rgba(15, 23, 42, 0.15);
  }
  .light-toolbar .md-sep { background: #e2e8f0; }
  .light-toolbar .md-item { color: #1e293b; }
  .light-toolbar .md-item:hover { background: #f1f5f9; }
  .light-toolbar .md-item kbd { background: #f1f5f9; border-color: #cbd5e1; color: #475569; }

  @media (max-width: 900px) {
    .tbtn-txt { display: none; }
    .tbtn { padding: 4px 7px; }
    .tg { padding: 0 4px; gap: 2px; }
  }
</style>

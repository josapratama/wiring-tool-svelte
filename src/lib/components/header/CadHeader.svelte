<script>
  import { createEventDispatcher } from 'svelte'
  import { autoSaveStatus } from '$lib/store/diagram.js'
  import RibbonDropdown from './RibbonDropdown.svelte'
  import ExportDropdown from './ExportDropdown.svelte'

  export let projectName = 'CircuitCraft_Diagram'
  export let activeEditorView = 'wiring' // 'wiring' | 'pcb'
  export let renderMode = 'realistic' // 'realistic' | 'symbol'
  export let ercResult = { errors: [], warnings: [], totalCount: 0 }
  export let showLeftSidebar = true
  export let showRightSidebar = true
  export let isLightMode = false
  export let flashMsg = ''

  const dispatch = createEventDispatcher()

  let activeRibbon = null
  let showExportMenu = false
  let showToolsMenu = false

  const TOOL_ITEMS = [
    { event: 'open-codegen', icon: '💻', label: 'Code Generator', sub: 'Arduino C++ & PlatformIO' },
    { event: 'open-simulator', icon: '⚡', label: 'Simulator Lab', sub: 'Virtual MCU & Circuit Runner' },
    { event: 'open-serial', icon: '📟', label: 'Serial & MicroPython', sub: 'Web Serial & 4-CH Logic Analyzer' },
    { event: 'open-snippets', icon: '🧩', label: 'Sub-Sirkuit Snippets', sub: 'Blok rangkaian siap pakai' },
    { event: 'open-calc', icon: '🧮', label: 'Kalkulator Teknik', sub: 'Ohm, LED, Divider & IPC-2152' },
    { event: 'open-pinout', icon: '📌', label: 'Pinout Cheat Sheet', sub: 'Referensi GPIO ESP32 / Arduino' },
    { menuAction: 'open-oscilloscope', icon: '📈', label: 'Virtual Oscilloscope', sub: '2-Channel Waveform Monitor' },
    { menuAction: 'open-stats', icon: '📊', label: 'Statistik Rangkaian', sub: 'Ringkasan komponen & koneksi' },
    { menuAction: 'open-snapshots', icon: '🕒', label: 'Riwayat Versi', sub: 'Snapshot & Diff Skematik' },
    { menuAction: 'open-custom-comp', icon: '🛠️', label: 'EELib Studio', sub: 'Buat komponen kustom baru' },
    { menuAction: 'open-help', icon: '⌨️', label: 'Pintasan Keyboard', sub: 'Daftar shortcut & bantuan' },
    { menuAction: 'about', icon: '✨', label: 'Tentang Aplikasi', sub: 'Info versi & fitur' },
  ]

  function toggleRibbon(menu, event) {
    if (event) event.stopPropagation()
    activeRibbon = activeRibbon === menu ? null : menu
    showExportMenu = false
    showToolsMenu = false
  }

  function toggleExport(event) {
    if (event) event.stopPropagation()
    showExportMenu = !showExportMenu
    activeRibbon = null
    showToolsMenu = false
  }

  function toggleTools(event) {
    if (event) event.stopPropagation()
    showToolsMenu = !showToolsMenu
    activeRibbon = null
    showExportMenu = false
  }

  export function closeAllDropdowns() {
    activeRibbon = null
    showExportMenu = false
    showToolsMenu = false
  }

  function selectToolItem(item) {
    showToolsMenu = false
    if (item.menuAction) dispatch('menu-action', item.menuAction)
    else if (item.event) dispatch(item.event)
  }

  function handleMenuAction(e) {
    dispatch('menu-action', e.detail)
    activeRibbon = null
  }

  function handleExportAction(e) {
    dispatch('export-action', e.detail)
    showExportMenu = false
  }
</script>

<svelte:window on:click={closeAllDropdowns} />

<header class="cad-header" class:light-cad-header={isLightMode}>
  <!-- Left Side: Brand Logo & Title & CAD Switcher -->
  <div class="cad-ribbon-left">
    <!-- Toggle Left Sidebar (Schematic Mode Only) -->
    {#if activeEditorView === 'wiring'}
      <button
        class="nav-toggle-btn"
        class:btn-active={showLeftSidebar}
        on:click={() => dispatch('toggle-left-sidebar')}
        title="Buka/Tutup EELib & Design Manager"
      >
        📦 <span class="nav-toggle-lbl">EELib</span>
      </button>
    {/if}

    <div class="logo">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <rect x="2" y="5" width="7" height="14" rx="2" fill="#38bdf8" stroke="#0284c7" stroke-width="1.5"/>
        <rect x="15" y="5" width="7" height="14" rx="2" fill="#f97316" stroke="#ea580c" stroke-width="1.5"/>
        <path d="M9 8.5h6M9 12h6M9 15.5h6" stroke="#4ade80" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <span class="logo-text">EasyEDA</span>
    </div>
    <span class="cad-tag">{activeEditorView === 'pcb' ? 'PCB' : 'SCH'}</span>

    <!-- Project Title Input -->
    <div class="proj-name-wrap">
      <input
        class="proj-name"
        bind:value={projectName}
        title="Klik untuk mengubah nama proyek"
        aria-label="Nama Proyek"
      />
    </div>
    <span class="save-pill" class:saving={$autoSaveStatus === 'saving'} title={$autoSaveStatus === 'saving' ? 'Menyimpan perubahan otomatis...' : 'Semua perubahan tersimpan di browser'}>
      {$autoSaveStatus === 'saving' ? '⏳' : '✓'}
    </span>

    <!-- CAD Mode Switcher -->
    <div class="cad-mode-switch">
      <button
        class="cad-mode-btn"
        class:cad-mode-active={activeEditorView === 'wiring'}
        on:click={() => dispatch('switch-view', 'wiring')}
        title="Beralih ke Kanvas Skematik Kabel"
      >
        <span>📍 Skematik</span>
      </button>

      <button
        class="cad-mode-btn"
        class:cad-mode-active={activeEditorView === 'pcb'}
        on:click={() => dispatch('switch-view', 'pcb')}
        title="Beralih ke Studio Desain PCB Layout & Fabrikasi"
      >
        <span>🟩 PCB Layout</span>
      </button>
    </div>

    <!-- Realistic Wokwi vs Schematic Symbol Toggle (in Schematic mode) -->
    {#if activeEditorView === 'wiring'}
      <button
        class="cad-render-btn"
        class:cad-render-realistic={renderMode === 'realistic'}
        on:click={() => dispatch('toggle-render-mode')}
        title="Ubah tampilan komponen fisik realistis Wokwi atau simbol skematik"
      >
        <span>{renderMode === 'realistic' ? '🎨 Fisik' : '📐 Simbol'}</span>
      </button>
    {/if}

    <!-- Project Menu (Single source for New, Open, Save, Snapshots, Print, Share, Clear) -->
    <nav class="ribbon-menus">
      <div class="menu-item-wrap">
        <button
          class="menu-tab-btn"
          class:menu-open={activeRibbon === 'file'}
          on:click={(e) => toggleRibbon('file', e)}
          title="Menu Proyek: Baru, Buka, Simpan, Snapshot, Share, Cetak"
        >
          📁 <span class="btn-text">Proyek</span> ▾
        </button>
        {#if activeRibbon === 'file'}
          <RibbonDropdown activeMenu="file" on:action={handleMenuAction} />
        {/if}
      </div>
    </nav>
  </div>

  <!-- Right Side: Clean Primary Controls -->
  <div class="cad-ribbon-right">
    <button class="btn btn-search" on:click={() => dispatch('open-quick-palette')} title="Cari Komponen & Aksi Cepat (Ctrl+K)">
      🔍 <span class="btn-text">Cari</span> <span class="shortcut-tag">Ctrl+K</span>
    </button>

    {#if activeEditorView === 'wiring'}
      <button class="btn btn-erc" on:click={() => dispatch('open-erc')} title="Electrical Rules Check (ERC)">
        🛡️ <span class="btn-text">ERC</span>
        <span
          class="badge-erc"
          class:badge-erc-err={ercResult.errors.length > 0}
          class:badge-erc-warn={ercResult.warnings.length > 0 && !ercResult.errors.length}
          class:badge-erc-ok={ercResult.totalCount === 0}
        >
          {ercResult.totalCount === 0 ? '✓ OK' : ercResult.totalCount}
        </span>
      </button>
    {:else}
      <button class="btn btn-erc" on:click={() => dispatch('open-pcb-inspector')} title="Buka DRC & Inspector Desain PCB">
        🛡️ <span class="btn-text">DRC</span>
        <span class="badge-erc badge-erc-ok">✓ CAD</span>
      </button>
    {/if}

    <div class="dropdown-wrap">
      <button class="btn btn-tools" class:btn-tools-open={showToolsMenu} on:click={toggleTools} title="Alat Tambahan: CodeGen, Simulator, Serial, Kalkulator, Snippets, Pinout">
        🧰 <span class="btn-text">Alat &amp; Lab</span> <span class="arrow-down">▾</span>
      </button>
      {#if showToolsMenu}
        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
        <div class="tools-dropdown" on:click|stopPropagation>
          <div class="tools-dd-head">Alat Rekayasa &amp; Simulasi</div>
          {#each TOOL_ITEMS as item}
            <button type="button" class="tools-dd-item" on:click={() => selectToolItem(item)}>
              <span class="tools-dd-icon">{item.icon}</span>
              <span class="tools-dd-meta">
                <span class="tools-dd-title">{item.label}</span>
                <span class="tools-dd-sub">{item.sub}</span>
              </span>
            </button>
          {/each}
        </div>
      {/if}
    </div>

    <div class="dropdown-wrap">
      <button class="btn btn-pri" on:click={toggleExport} title="Ekspor Skematik, Netlist, BOM & Fabrikasi">
        📦 <span class="btn-text">Ekspor</span> <span class="arrow-down">▾</span>
      </button>
      <ExportDropdown show={showExportMenu} on:action={handleExportAction} />
    </div>

    {#if activeEditorView === 'wiring'}
      <button
        class="nav-toggle-btn"
        on:click={() => dispatch('toggle-right-sidebar')}
        title="Buka/Tutup Panel Properties"
        class:btn-active={showRightSidebar}
      >
        ⚙️ <span class="nav-toggle-lbl">Panel</span>
      </button>
    {/if}

    {#if flashMsg}
      <span class="flash">{flashMsg}</span>
    {/if}
  </div>
</header>

<style>
  .cad-header {
    height: 46px;
    background: #0f172a;
    border-bottom: 1px solid #1e293b;
    display: flex;
    align-items: center;
    padding: 0 10px;
    gap: 6px;
    flex-shrink: 0;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
    z-index: 500;
    justify-content: space-between;
    position: relative;
    overflow: visible !important;
  }
  .cad-ribbon-left {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .logo {
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 800;
    font-size: 14px;
    color: #38bdf8;
  }
  .cad-tag {
    background: #0284c7;
    color: #fff;
    font-size: 9px;
    font-weight: 800;
    padding: 2px 5px;
    border-radius: 3px;
    font-family: monospace;
    letter-spacing: 0.5px;
  }

  .proj-name-wrap {
    display: inline-flex;
    align-items: center;
    background: rgba(15, 23, 42, 0.7);
    border: 1px solid #1e293b;
    border-radius: 6px;
    padding: 2px 7px;
    max-width: 130px;
    min-width: 70px;
  }
  .proj-name {
    font-size: 12px;
    font-weight: 600;
    color: #e2e8f0;
    outline: none;
    border: none;
    background: transparent;
    cursor: text;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    width: 100%;
  }
  .proj-name:hover { color: #38bdf8; }
  .proj-name:focus { color: #ffffff; }

  /* Mode Switcher */
  .cad-mode-switch {
    display: inline-flex;
    align-items: center;
    background: #020617;
    border: 1px solid #1e293b;
    border-radius: 7px;
    padding: 2px;
    gap: 2px;
    margin-left: 4px;
  }
  .cad-mode-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border-radius: 5px;
    border: 1px solid transparent;
    background: transparent;
    color: #94a3b8;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.12s;
    white-space: nowrap;
  }
  .cad-mode-btn:hover { color: #f8fafc; }
  .cad-mode-btn.cad-mode-active {
    background: #0284c7;
    color: #ffffff;
    box-shadow: 0 0 10px rgba(2, 132, 199, 0.5);
  }

  .cad-render-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border-radius: 6px;
    border: 1px solid #334155;
    background: #1e293b;
    color: #cbd5e1;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
    margin-left: 2px;
    transition: all 0.12s;
    white-space: nowrap;
  }
  .cad-render-btn:hover { background: #334155; color: #fff; }
  .cad-render-btn.cad-render-realistic {
    border-color: #f59e0b;
    color: #fbbf24;
    background: rgba(245, 158, 11, 0.12);
  }

  /* Ribbon Menus */
  .ribbon-menus {
    display: flex;
    align-items: center;
    gap: 1px;
    margin-left: 4px;
  }
  .menu-item-wrap { position: relative; }
  .menu-tab-btn {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 4px;
    color: #cbd5e1;
    font-size: 11px;
    font-weight: 600;
    padding: 4px 6px;
    cursor: pointer;
    transition: all 0.12s;
  }
  .menu-tab-btn:hover, .menu-tab-btn.menu-open {
    background: #1e293b;
    color: #38bdf8;
    border-color: #334155;
  }

  /* Right Action Strip */
  .cad-ribbon-right {
    display: flex;
    align-items: center;
    gap: 5px;
    justify-content: flex-end;
    flex-shrink: 0;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 8px;
    border-radius: 6px;
    border: 1px solid #334155;
    cursor: pointer;
    font-size: 11.5px;
    font-weight: 600;
    background: #1e293b;
    color: #cbd5e1;
    transition: all 0.12s;
    white-space: nowrap;
    user-select: none;
  }
  .btn:hover { background: #334155; color: #f8fafc; border-color: #475569; }
  .btn-pri { background: #0284c7; color: #fff; border-color: #0369a1; }
  .btn-pri:hover { background: #0369a1; }
  .btn-search { background: #1e1b4b; border-color: #3730a3; color: #a5b4fc; }
  .btn-search:hover { background: #312e81; color: #fff; border-color: #6366f1; }
  .shortcut-tag { font-size: 10px; background: rgba(0, 0, 0, 0.3); padding: 1px 5px; border-radius: 3px; color: #c7d2fe; }

  .badge-erc { font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: 10px; }
  .badge-erc-err { background: rgba(239, 68, 68, 0.2); color: #f87171; border: 1px solid #ef4444; }
  .badge-erc-warn { background: rgba(245, 158, 11, 0.2); color: #fbbf24; border: 1px solid #f59e0b; }
  .badge-erc-ok { background: rgba(74, 222, 128, 0.15); color: #4ade80; border: 1px solid #4ade80; }

  .flash { font-size: 11.5px; color: #4ade80; font-weight: 600; white-space: nowrap; }

  .dropdown-wrap { position: relative; }
  .arrow-down { font-size: 9px; opacity: 0.8; }

  .nav-toggle-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 8px;
    border-radius: 6px;
    border: 1px solid #334155;
    cursor: pointer;
    font-size: 11.5px;
    font-weight: 600;
    background: #1e293b;
    color: #94a3b8;
    transition: all 0.12s;
  }
  .nav-toggle-btn:hover { background: #334155; color: #f8fafc; }
  .nav-toggle-btn.btn-active { background: #0369a1; color: #fff; border-color: #38bdf8; }

  /* Light Theme */
  .cad-header.light-cad-header {
    background: #ffffff;
    border-bottom-color: #e2e8f0;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
  }
  .light-cad-header .menu-tab-btn { color: #334155; }
  .light-cad-header .menu-tab-btn:hover,
  .light-cad-header .menu-tab-btn.menu-open {
    background: #f1f5f9;
    color: #0284c7;
    border-color: #cbd5e1;
  }
  .light-cad-header .proj-name-wrap {
    background: #f8fafc;
    border-color: #cbd5e1;
  }
  .light-cad-header .proj-name { color: #0f172a; }
  .light-cad-header .btn {
    background: #f8fafc;
    border-color: #cbd5e1;
    color: #334155;
  }
  .light-cad-header .btn:hover {
    background: #f1f5f9;
    color: #0f172a;
    border-color: #94a3b8;
  }
  .light-cad-header .btn-pri {
    background: #0284c7;
    color: #fff;
    border-color: #0369a1;
  }
  .light-cad-header .nav-toggle-btn {
    background: #f8fafc;
    border-color: #cbd5e1;
    color: #475569;
  }
  .light-cad-header .nav-toggle-btn.btn-active {
    background: #0284c7;
    color: #fff;
  }

  .btn-tools { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; }
  .btn-tools:hover, .btn-tools.btn-tools-open { background: #334155; color: #38bdf8; border-color: #38bdf8; }
  .tools-dropdown {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    width: 280px;
    max-height: 75vh;
    overflow-y: auto;
    background: #0f172a;
    border: 1px solid #334155;
    border-radius: 10px;
    padding: 6px;
    box-shadow: 0 16px 36px rgba(0, 0, 0, 0.6);
    z-index: 900;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .tools-dd-head {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.7px;
    color: #64748b;
    padding: 4px 8px 6px;
    border-bottom: 1px solid #1e293b;
    margin-bottom: 4px;
  }
  .tools-dd-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 7px 9px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: #e2e8f0;
    text-align: left;
    cursor: pointer;
    transition: background 0.12s;
  }
  .tools-dd-item:hover { background: #1e293b; color: #38bdf8; }
  .tools-dd-icon { font-size: 16px; width: 22px; text-align: center; flex-shrink: 0; }
  .tools-dd-meta { display: flex; flex-direction: column; min-width: 0; }
  .tools-dd-title { font-size: 12px; font-weight: 600; line-height: 1.25; }
  .tools-dd-sub { font-size: 10px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .light-cad-header .tools-dropdown { background: #ffffff; border-color: #cbd5e1; box-shadow: 0 12px 28px rgba(0,0,0,0.12); }
  .light-cad-header .tools-dd-item { color: #0f172a; }
  .light-cad-header .tools-dd-item:hover { background: #f1f5f9; color: #0284c7; }
  .light-cad-header .tools-dd-sub { color: #64748b; }

  .save-pill { font-size: 10px; font-weight: 700; color: #4ade80; padding: 2px 6px; border-radius: 999px; background: rgba(74, 222, 128, 0.12); border: 1px solid rgba(74, 222, 128, 0.28); flex-shrink: 0; }
  .save-pill.saving { color: #fbbf24; background: rgba(251, 191, 36, 0.12); border-color: rgba(251, 191, 36, 0.28); }
  /* Responsive Rules */
  @media (max-width: 1280px) {
    .shortcut-tag, .save-pill { display: none; }
    .proj-name-wrap { max-width: 105px; }
  }
  @media (max-width: 960px) {
    .btn-text { display: none; }
    .nav-toggle-lbl { display: none; }
    .cad-tag { display: none; }
    .proj-name-wrap { display: none; }
  }
  @media (max-width: 640px) {
    .cad-header { padding: 0 6px; gap: 4px; }
    .cad-ribbon-left, .cad-ribbon-right { gap: 4px; }
    .cad-render-btn span { font-size: 11px; }
    .logo-text { display: none; }
    .cad-mode-btn { padding: 3px 6px; font-size: 11px; }
  }
</style>

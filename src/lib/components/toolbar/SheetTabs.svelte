<script>
  import {
    sheets, activeSheetId,
    addSheet, switchSheet, renameSheet, deleteSheet
  } from '$lib/store/diagram.js'

  export let isLightMode = false

  let editingId = null
  let editValue = ''

  function startRename(sheet) {
    editingId = sheet.id
    editValue = sheet.name
  }

  function commitRename() {
    if (editingId) {
      renameSheet(editingId, editValue)
      editingId = null
    }
  }
</script>

<div class="sheet-tabs" class:light-sheets={isLightMode}>
  <div class="sheet-tabs-list">
    {#each $sheets as s (s.id)}
      <div
        class="sheet-tab"
        class:sheet-active={$activeSheetId === s.id}
        on:click={() => switchSheet(s.id)}
        on:dblclick={() => startRename(s)}
        role="button"
        tabindex="0"
        on:keydown={(e) => e.key === 'Enter' && switchSheet(s.id)}
        title="Klik untuk pindah sheet · Double-klik untuk ubah nama"
      >
        {#if editingId === s.id}
          <!-- svelte-ignore a11y-autofocus -->
          <input
            class="sheet-rename-inp"
            bind:value={editValue}
            autofocus
            on:blur={commitRename}
            on:keydown={(e) => {
              if (e.key === 'Enter') commitRename()
              if (e.key === 'Escape') editingId = null
              e.stopPropagation()
            }}
            on:click|stopPropagation
          />
        {:else}
          <span class="sheet-name">📄 {s.name}</span>
          {#if $activeSheetId !== s.id && (s.components?.length || 0) > 0}
            <span class="sheet-count">{s.components.length}</span>
          {/if}
        {/if}

        {#if $sheets.length > 1}
          <button
            class="sheet-del-btn"
            on:click|stopPropagation={() => deleteSheet(s.id)}
            title="Hapus Sheet"
          >×</button>
        {/if}
      </div>
    {/each}
  </div>

  <button class="sheet-add-btn" on:click={() => addSheet()} title="Tambah Halaman Skematik Baru">
    + Sheet
  </button>
  {#if $sheets.length > 1}
    <button class="sheet-add-btn" on:click={() => window.print()} title="Cetak Sheet Aktif (Ctrl+P)">
      🖨️ Cetak
    </button>
  {/if}
</div>

<style>
  .sheet-tabs {
    height: 28px;
    background: #0b0f19;
    border-top: 1px solid #1e293b;
    display: flex;
    align-items: center;
    padding: 0 8px;
    gap: 6px;
    flex-shrink: 0;
  }
  .sheet-tabs-list {
    display: flex;
    align-items: center;
    gap: 4px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .sheet-tabs-list::-webkit-scrollbar { display: none; }
  .sheet-tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 22px;
    padding: 0 10px;
    border-radius: 5px;
    background: #0f172a;
    border: 1px solid #1e293b;
    color: #94a3b8;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    transition: all 0.12s;
  }
  .sheet-tab:hover { color: #f1f5f9; border-color: #334155; }
  .sheet-tab.sheet-active {
    background: rgba(2, 132, 199, 0.2);
    border-color: #0284c7;
    color: #38bdf8;
  }
  .sheet-rename-inp {
    width: 96px;
    background: #020617;
    border: 1px solid #38bdf8;
    border-radius: 3px;
    color: #f8fafc;
    font-size: 11px;
    padding: 0 4px;
    outline: none;
  }
  .sheet-del-btn {
    background: transparent;
    border: none;
    color: #64748b;
    font-size: 13px;
    line-height: 1;
    cursor: pointer;
    padding: 0 2px;
  }
  .sheet-del-btn:hover { color: #f87171; }
  .sheet-count {
    font-size: 9.5px;
    padding: 0 5px;
    border-radius: 999px;
    background: #1e293b;
    color: #94a3b8;
  }
  .sheet-add-btn {
    background: transparent;
    border: 1px dashed #334155;
    border-radius: 5px;
    color: #94a3b8;
    font-size: 11px;
    font-weight: 600;
    height: 22px;
    padding: 0 8px;
    cursor: pointer;
    white-space: nowrap;
  }
  .sheet-add-btn:hover { border-color: #38bdf8; color: #38bdf8; }

  .sheet-tabs.light-sheets { background: #f8fafc; border-top-color: #e2e8f0; }
  .light-sheets .sheet-tab { background: #ffffff; border-color: #cbd5e1; color: #64748b; }
  .light-sheets .sheet-tab.sheet-active { background: #e0f2fe; border-color: #0284c7; color: #0284c7; }
  .light-sheets .sheet-add-btn { border-color: #cbd5e1; color: #475569; }
</style>

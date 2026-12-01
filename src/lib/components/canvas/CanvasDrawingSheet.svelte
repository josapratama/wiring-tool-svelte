<script>
  import { showDrawingSheet, sheetConfig } from '$lib/store/diagram.js'

  export let sheetW = 1200
  export let sheetH = 800
  export let innerW = 1160
  export let innerH = 760
  export let tbX = 720
  export let tbY = 590
  export let isLightMode = false
  export let projectName = ''
  export let editSheetTitle = () => {}
</script>

{#if $showDrawingSheet}
  <g class="cad-sheet-frame">
    <rect x="-40" y="-40" width={sheetW} height={sheetH} fill="none" pointer-events="none"
      stroke={isLightMode ? "#ef4444" : "#dc2626"} stroke-width="2" opacity="0.8"/>
    <rect x="-20" y="-20" width={innerW} height={innerH} fill="none" pointer-events="none"
      stroke={isLightMode ? "#ef4444" : "#dc2626"} stroke-width="1" opacity="0.6"/>

    {#each ['1','2','3','4','5','6','7','8'] as num, i}
      {@const zx = -20 + (i + 0.5) * (innerW / 8)}
      <text x={zx} y="-27" fill={isLightMode ? "#ef4444" : "#dc2626"} font-size="11" font-weight="700" text-anchor="middle" pointer-events="none">{num}</text>
      <text x={zx} y={innerH - 6} fill={isLightMode ? "#ef4444" : "#dc2626"} font-size="11" font-weight="700" text-anchor="middle" pointer-events="none">{num}</text>
    {/each}
    {#each ['A','B','C','D','E','F'] as char, i}
      {@const zy = -20 + (i + 0.5) * (innerH / 6)}
      <text x="-31" y={zy} fill={isLightMode ? "#ef4444" : "#dc2626"} font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="middle" pointer-events="none">{char}</text>
      <text x={innerW - 10} y={zy} fill={isLightMode ? "#ef4444" : "#dc2626"} font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="middle" pointer-events="none">{char}</text>
    {/each}

    <!-- svelte-ignore a11y-click-events-have-key-events a11y-interactive-supports-focus -->
    <g transform="translate({tbX}, {tbY})" pointer-events="all" style="cursor: pointer;"
      role="button" tabindex="0" on:click={editSheetTitle} on:keydown={(e) => (e.key === 'Enter' || e.key === ' ') && editSheetTitle()}>
      <title>Klik untuk edit Title Block skematik</title>
      <rect width="420" height="150" fill={isLightMode ? "#ffffff" : "#0f172a"}
        stroke={isLightMode ? "#ef4444" : "#dc2626"} stroke-width="1.8"/>
      <line x1="0" y1="36" x2="420" y2="36" stroke={isLightMode ? "#ef4444" : "#dc2626"} stroke-width="1"/>
      <line x1="0" y1="84" x2="420" y2="84" stroke={isLightMode ? "#ef4444" : "#dc2626"} stroke-width="1"/>
      <line x1="230" y1="36" x2="230" y2="150" stroke={isLightMode ? "#ef4444" : "#dc2626"} stroke-width="1"/>
      <line x1="330" y1="84" x2="330" y2="150" stroke={isLightMode ? "#ef4444" : "#dc2626"} stroke-width="1"/>

      <text x="14" y="24" font-size="14" font-weight="800" fill={isLightMode ? "#1e293b" : "#f8fafc"}>{$sheetConfig.company || 'EASYEDA SCHEMATIC'}</text>
      <text x="406" y="24" text-anchor="end" font-size="11" font-weight="600" fill={isLightMode ? "#64748b" : "#94a3b8"}>WireTool v2.2 [{$sheetConfig.size}]</text>

      <text x="14" y="52" font-size="9" font-weight="600" fill={isLightMode ? "#64748b" : "#94a3b8"}>TITLE (KLIK UNTUK EDIT):</text>
      <text x="14" y="70" font-size="13" font-weight="700" fill={isLightMode ? "#0f172a" : "#38bdf8"}>{$sheetConfig.title || projectName || 'Schematic Design'}</text>

      <text x="240" y="52" font-size="9" font-weight="600" fill={isLightMode ? "#64748b" : "#94a3b8"}>DESIGNER:</text>
      <text x="240" y="70" font-size="12" font-weight="600" fill={isLightMode ? "#0f172a" : "#f1f5f9"}>{$sheetConfig.engineer || 'Electronics Eng'}</text>

      <text x="14" y="104" font-size="9" font-weight="600" fill={isLightMode ? "#64748b" : "#94a3b8"}>DATE:</text>
      <text x="14" y="126" font-size="11" font-weight="600" fill={isLightMode ? "#0f172a" : "#f1f5f9"}>{$sheetConfig.date || new Date().toISOString().slice(0, 10)}</text>

      <text x="240" y="104" font-size="9" font-weight="600" fill={isLightMode ? "#64748b" : "#94a3b8"}>REV:</text>
      <text x="240" y="126" font-size="12" font-weight="700" fill={isLightMode ? "#0f172a" : "#f1f5f9"}>{$sheetConfig.rev || '1.0'}</text>

      <text x="340" y="104" font-size="9" font-weight="600" fill={isLightMode ? "#64748b" : "#94a3b8"}>SHEET:</text>
      <text x="340" y="126" font-size="12" font-weight="700" fill={isLightMode ? "#0f172a" : "#f1f5f9"}>{$sheetConfig.sheet || '1 / 1'}</text>
    </g>
  </g>
{/if}

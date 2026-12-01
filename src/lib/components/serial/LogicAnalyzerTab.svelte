<script>
  export let isAnalyzerRunning = true
  export let analyzerTimebaseMs = 20
  export let triggerMode = 'auto'
  export let ch1Waveform = []
  export let ch2Waveform = []
  export let ch3Waveform = []
  export let ch4Waveform = []
</script>

        <!-- ── TAB 2: 4-CHANNEL LOGIC ANALYZER ── -->
        <div class="sm-analyzer-wrap">
          <!-- Analyzer Controls Bar -->
          <div class="sm-analyzer-controls">
            <div class="sm-tool-group">
              <button
                class="sm-btn"
                class:sm-btn-active={isAnalyzerRunning}
                on:click={() => isAnalyzerRunning = !isAnalyzerRunning}
              >
                <span>{isAnalyzerRunning ? '⏸ Jeda Akuisisi' : '▶ Lanjutkan'}</span>
              </button>
            </div>

            <div class="sm-tool-group">
              <span class="sm-tool-lbl">Timebase:</span>
              <select bind:value={analyzerTimebaseMs} class="sm-select">
                <option value={5}>5 ms / div (Fast)</option>
                <option value={20}>20 ms / div (Normal)</option>
                <option value={50}>50 ms / div (Slow)</option>
                <option value={100}>100 ms / div (Long Window)</option>
              </select>
            </div>

            <div class="sm-tool-group">
              <span class="sm-tool-lbl">Trigger:</span>
              <select bind:value={triggerMode} class="sm-select">
                <option value="auto">Auto Run</option>
                <option value="rising">Rising Edge (↑)</option>
                <option value="falling">Falling Edge (↓)</option>
              </select>
            </div>

            <div class="sm-analyzer-status">
              <span class="sm-status-dot" class:live={isAnalyzerRunning}></span>
              <span>{isAnalyzerRunning ? 'LIVE CAPTURE: 1 MS/s' : 'PAUSED'}</span>
            </div>
          </div>

          <!-- Waveform Display Canvas SVG -->
          <div class="sm-waveforms-box">
            <svg class="sm-waveform-svg" viewBox="0 0 800 400" preserveAspectRatio="none">
              <!-- Grid Background Lines -->
              {#each [0, 50, 100, 150, 200, 250, 300, 350, 400] as gy}
                <line x1="0" y1={gy} x2="800" y2={gy} stroke="#1e293b" stroke-width="1" stroke-dasharray="2 2" />
              {/each}
              {#each [0, 100, 200, 300, 400, 500, 600, 700, 800] as gx}
                <line x1={gx} y1="0" x2={gx} y2="400" stroke="#1e293b" stroke-width="1" stroke-dasharray="2 2" />
              {/each}

              <!-- Channel 1: TX (Yellow) -->
              <g class="ch1-group">
                <text x="14" y="30" fill="#facc15" font-size="12" font-weight="700">CH1: UART_TX (GPIO1)</text>
                {#each ch1Waveform as val, idx}
                  {@const x1 = (idx / ch1Waveform.length) * 800}
                  {@const x2 = ((idx + 1) / ch1Waveform.length) * 800}
                  {@const y = val === 1 ? 40 : 80}
                  <line x1={x1} y1={y} x2={x2} y2={y} stroke="#facc15" stroke-width="2.5" />
                  {#if idx > 0 && ch1Waveform[idx - 1] !== val}
                    <line x1={x1} y1={ch1Waveform[idx - 1] === 1 ? 40 : 80} x2={x1} y2={y} stroke="#facc15" stroke-width="2" />
                  {/if}
                {/each}
              </g>

              <!-- Channel 2: RX (Cyan) -->
              <g class="ch2-group">
                <text x="14" y="125" fill="#38bdf8" font-size="12" font-weight="700">CH2: UART_RX (GPIO3)</text>
                {#each ch2Waveform as val, idx}
                  {@const x1 = (idx / ch2Waveform.length) * 800}
                  {@const x2 = ((idx + 1) / ch2Waveform.length) * 800}
                  {@const y = val === 1 ? 135 : 175}
                  <line x1={x1} y1={y} x2={x2} y2={y} stroke="#38bdf8" stroke-width="2.5" />
                  {#if idx > 0 && ch2Waveform[idx - 1] !== val}
                    <line x1={x1} y1={ch2Waveform[idx - 1] === 1 ? 135 : 175} x2={x1} y2={y} stroke="#38bdf8" stroke-width="2" />
                  {/if}
                {/each}
              </g>

              <!-- Channel 3: PWM (Green) -->
              <g class="ch3-group">
                <text x="14" y="220" fill="#4ade80" font-size="12" font-weight="700">CH3: PWM_OUT (GPIO18 - 60% Duty)</text>
                {#each ch3Waveform as val, idx}
                  {@const x1 = (idx / ch3Waveform.length) * 800}
                  {@const x2 = ((idx + 1) / ch3Waveform.length) * 800}
                  {@const y = val === 1 ? 230 : 270}
                  <line x1={x1} y1={y} x2={x2} y2={y} stroke="#4ade80" stroke-width="2.5" />
                  {#if idx > 0 && ch3Waveform[idx - 1] !== val}
                    <line x1={x1} y1={ch3Waveform[idx - 1] === 1 ? 230 : 270} x2={x1} y2={y} stroke="#4ade80" stroke-width="2" />
                  {/if}
                {/each}
              </g>

              <!-- Channel 4: SCL Clock (Magenta) -->
              <g class="ch4-group">
                <text x="14" y="315" fill="#e879f9" font-size="12" font-weight="700">CH4: I2C_SCL (GPIO22 Clock 100kHz)</text>
                {#each ch4Waveform as val, idx}
                  {@const x1 = (idx / ch4Waveform.length) * 800}
                  {@const x2 = ((idx + 1) / ch4Waveform.length) * 800}
                  {@const y = val === 1 ? 325 : 365}
                  <line x1={x1} y1={y} x2={x2} y2={y} stroke="#e879f9" stroke-width="2.5" />
                  {#if idx > 0 && ch4Waveform[idx - 1] !== val}
                    <line x1={x1} y1={ch4Waveform[idx - 1] === 1 ? 325 : 365} x2={x1} y2={y} stroke="#e879f9" stroke-width="2" />
                  {/if}
                {/each}
              </g>
            </svg>
          </div>
        </div>

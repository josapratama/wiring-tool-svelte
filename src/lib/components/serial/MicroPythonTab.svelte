<script>
  export let pythonScript = ''
  export let serialLogs
  export let terminalLogsContainer
  export let sendRawByte = () => {}
  export let sendCommand = () => {}
  export let runPythonScript = () => {}
  export let clearSerialLogs = () => {}
</script>

<div class="sm-mpy-wrap">
  <div class="sm-mpy-toolbar">
    <div class="sm-mpy-btn-group">
      <span class="sm-mpy-lbl">Kontrol REPL:</span>
      <button class="sm-ctrl-btn" on:click={() => sendRawByte(3, 'Ctrl+C (Interrupt)')} title="Hentikan script (KeyboardInterrupt)">
        Ctrl+C ⏹
      </button>
      <button class="sm-ctrl-btn" on:click={() => sendRawByte(4, 'Ctrl+D (Soft Reboot)')} title="Soft reboot MicroPython">
        Ctrl+D 🔄
      </button>
      <button class="sm-ctrl-btn" on:click={() => sendRawByte(5, 'Ctrl+E (Paste Mode)')} title="Masuk ke mode Paste">
        Ctrl+E 📋
      </button>
    </div>

    <div class="sm-mpy-btn-group">
      <span class="sm-mpy-lbl">Makro Cepat:</span>
      <button class="sm-macro-btn" on:click={() => sendCommand('import machine; machine.reset()')}>
        Reset Chip
      </button>
      <button class="sm-macro-btn" on:click={() => sendCommand("help('modules')")}>
        List Modul
      </button>
      <button class="sm-macro-btn" on:click={() => sendCommand('import gc; gc.collect(); print("RAM Free:", gc.mem_free())')}>
        Cek RAM
      </button>
    </div>

    <button class="sm-btn sm-btn-run" on:click={runPythonScript}>
      <span>▶</span>
      <span>Jalankan Script ke Board</span>
    </button>
  </div>

  <div class="sm-mpy-split">
    <div class="sm-mpy-editor-pane">
      <div class="sm-pane-header">
        <span class="sm-pane-title">📝 Editor Script MicroPython (main.py)</span>
        <span class="sm-pane-tip">💡 Dikirim langsung via Raw Paste Mode</span>
      </div>
      <textarea
        class="sm-python-editor font-mono"
        bind:value={pythonScript}
        placeholder="Tulis kode MicroPython di sini..."
        spellcheck="false"
      ></textarea>
    </div>

    <div class="sm-mpy-term-pane">
      <div class="sm-pane-header">
        <span class="sm-pane-title">📟 Live REPL Output Stream</span>
        <button on:click={clearSerialLogs} class="sm-btn-mini">Bersihkan</button>
      </div>
      <div class="sm-logs-area font-mono" bind:this={terminalLogsContainer}>
        {#each $serialLogs as log}
          <div class="sm-log-line sm-log-{log.type}">
            <span class="sm-log-type">{log.type.toUpperCase()}</span>
            <span class="sm-log-text">{log.text}</span>
          </div>
        {/each}
      </div>
    </div>
  </div>
</div>

<script>
  import '$lib/styles/modals/serial-modal.css'
  /**
   * ─────────────────────────────────────────────────────────────────────────────
   * SerialMonitorModal.svelte — Virtual Serial Monitor & 4-CH Logic Analyzer
   * ─────────────────────────────────────────────────────────────────────────────
   * Embedded firmware hardware debugging suite for MCU simulations.
   * 
   * Features:
   *  • Full-Duplex Serial Terminal with ANSI color formatting
   *  • Multi-baud rate support (9600 to 921600 baud)
   *  • Line ending selection (None, LF, CR, CRLF)
   *  • Command history buffer with Up/Down arrow keyboard navigation
   *  • One-click hardware diagnostic commands (I2C Bus Scanner, WiFi Scan, AT Ping)
   *  • Real-Time 4-Channel Digital Waveform Logic Analyzer:
   *      - CH1: TX / UART Serial Stream
   *      - CH2: RX / Input Pulse
   *      - CH3: PWM Output Waveform with live Duty Cycle %
   *      - CH4: I2C SCL Clock Pulses
   *  • Timebase division adjustments and Trigger modes (Auto / Edge)
   *  • Export terminal session logs to text file
   * ─────────────────────────────────────────────────────────────────────────────
   */
  import { onMount, onDestroy } from 'svelte'
  import LogicAnalyzerTab from './serial/LogicAnalyzerTab.svelte'
  import MicroPythonTab from './serial/MicroPythonTab.svelte'
  import { PRESET_COMMANDS, exportSerialLogFile, runSimulatedMcuCommand } from '$lib/services/serial-helpers.js'
  import {
    serialLogs,
    isSerialMonitorOpen,
    appendSerialLog,
    clearSerialLogs
  } from '$lib/store/diagram.js'

  export let onClose = () => { isSerialMonitorOpen.set(false) }

  // ── Active Tab Selection ──────────────────────────────────────────────────
  let activeTab = 'terminal' // 'terminal' | 'logic-analyzer' | 'micropython'

  // ── MicroPython Script State ──────────────────────────────────────────────
  let pythonScript = `# MicroPython Hardware Test
import machine, time

# Inisialisasi LED internal atau GPIO2
led = machine.Pin(2, machine.Pin.OUT)
for i in range(5):
    led.value(1)
    time.sleep(0.2)
    led.value(0)
    time.sleep(0.2)
print("Blink test complete! System OK.")
`

  // ── Web Serial API (Physical Hardware Connection) ─────────────────────────
  let connectionMode = 'virtual' // 'virtual' | 'hardware'
  let isHardwareConnected = false
  let serialPort = null
  let serialReader = null
  let readableStreamClosed = null
  let dtrState = false
  let rtsState = false
  let isWebSerialSupported = typeof navigator !== 'undefined' && 'serial' in navigator

  // ── Serial Terminal State ─────────────────────────────────────────────────
  let txCommand = ''
  let baudRate = 115200
  let lineEnding = 'crlf' // 'none' | 'lf' | 'cr' | 'crlf'
  let autoScroll = true
  let showTimestamp = true
  let terminalLogsContainer
  let commandHistory = []
  let historyIdx = -1

  // ── Logic Analyzer Oscilloscope State ─────────────────────────────────────
  let isAnalyzerRunning = true
  let analyzerTimebaseMs = 20 // ms per screen division
  let triggerMode = 'auto' // 'auto' | 'rising' | 'falling'
  let analyzerAnimId = null
  let timeCursorMs = 0

  // 4 Channel Waveform Buffers
  let ch1Waveform = [] // TX
  let ch2Waveform = [] // RX
  let ch3Waveform = [] // PWM
  let ch4Waveform = [] // SCL

  // ── Web Serial Hardware Engine ───────────────────────────────────────────
  async function connectHardware() {
    if (!isWebSerialSupported) {
      appendSerialLog('err', 'Browser ini belum mendukung Web Serial API. Gunakan Chrome, Edge, atau Opera.')
      return
    }
    try {
      serialPort = await navigator.serial.requestPort()
      await serialPort.open({ baudRate: Number(baudRate) })
      isHardwareConnected = true
      connectionMode = 'hardware'
      appendSerialLog('sys', `[WEB SERIAL] Terhubung ke port USB Hardware pada ${baudRate} baud.`)

      // Start reader stream loop
      readLoop()
    } catch (err) {
      console.error(err)
      if (err.name !== 'NotFoundError') {
        appendSerialLog('err', `[WEB SERIAL] Gagal terhubung: ${err.message}`)
      }
      isHardwareConnected = false
    }
  }

  async function disconnectHardware() {
    if (!serialPort) return
    try {
      if (serialReader) {
        await serialReader.cancel()
        if (readableStreamClosed) await readableStreamClosed.catch(() => {})
      }
      await serialPort.close()
    } catch (e) {
      console.warn('Error closing port', e)
    } finally {
      serialPort = null
      serialReader = null
      readableStreamClosed = null
      isHardwareConnected = false
      appendSerialLog('sys', '[WEB SERIAL] Port USB Hardware telah diputus.')
    }
  }

  async function readLoop() {
    if (!serialPort || !serialPort.readable) return
    const textDecoder = new TextDecoderStream()
    readableStreamClosed = serialPort.readable.pipeTo(textDecoder.writable)
    serialReader = textDecoder.readable.getReader()

    let lineBuffer = ''
    try {
      while (true) {
        const { value, done } = await serialReader.read()
        if (done) break
        if (value) {
          lineBuffer += value
          const lines = lineBuffer.split(/\r?\n/)
          lineBuffer = lines.pop() || ''
          for (const l of lines) {
            if (l.trim().length > 0) appendSerialLog('rx', l)
          }
          if (autoScroll && terminalLogsContainer) {
            setTimeout(() => {
              terminalLogsContainer.scrollTop = terminalLogsContainer.scrollHeight
            }, 30)
          }
        }
      }
    } catch (err) {
      if (isHardwareConnected) {
        appendSerialLog('err', `[WEB SERIAL] Sambungan terhenti: ${err.message}`)
      }
    } finally {
      try { serialReader.releaseLock() } catch {}
    }
  }

  // ── MicroPython REPL Execution Control ───────────────────────────────────
  async function sendRawByte(byteCode, label = '') {
    if (label) appendSerialLog('tx', `[CTRL] ${label}`)
    if (isHardwareConnected && serialPort && serialPort.writable) {
      try {
        const writer = serialPort.writable.getWriter()
        await writer.write(new Uint8Array([byteCode]))
        writer.releaseLock()
      } catch (err) {
        appendSerialLog('err', `[REPL] Gagal: ${err.message}`)
      }
    } else {
      // Simulate MicroPython response in virtual mode
      if (byteCode === 3) {
        appendSerialLog('rx', 'Traceback (most recent call last):\r\nKeyboardInterrupt')
        appendSerialLog('rx', '>>> ')
      } else if (byteCode === 4) {
        appendSerialLog('sys', 'MPY: soft reboot')
        appendSerialLog('rx', 'MicroPython v1.22.0 on 2026-11-10; ESP32-S3 module with ESP32-S3\r\nType "help()" for more information.\r\n>>> ')
      } else if (byteCode === 5) {
        appendSerialLog('rx', 'paste mode; Ctrl-C to cancel, Ctrl-D to finish\r\n=== ')
      }
    }
  }

  async function runPythonScript() {
    if (!pythonScript.trim()) return
    appendSerialLog('sys', '[PYTHON] Mengirim script ke MicroPython REPL...')

    if (isHardwareConnected && serialPort && serialPort.writable) {
      try {
        const encoder = new TextEncoder()
        const writer = serialPort.writable.getWriter()
        // Enter paste mode Ctrl+E
        await writer.write(new Uint8Array([5]))
        await new Promise(r => setTimeout(r, 120))
        // Write script
        await writer.write(encoder.encode(pythonScript + '\r\n'))
        await new Promise(r => setTimeout(r, 120))
        // Finish paste mode Ctrl+D
        await writer.write(new Uint8Array([4]))
        writer.releaseLock()
        appendSerialLog('sys', '[PYTHON] Script selesai dikirim.')
      } catch (err) {
        appendSerialLog('err', `[PYTHON] Gagal mengirim script: ${err.message}`)
      }
    } else {
      // Simulate running Python in virtual mode
      setTimeout(() => {
        appendSerialLog('rx', '=== paste mode: running script...')
        appendSerialLog('rx', 'Blink test complete! System OK.')
        appendSerialLog('rx', '>>> ')
      }, 350)
    }
  }

  async function toggleSignal(signal) {
    if (!serialPort || !isHardwareConnected) return
    try {
      if (signal === 'dtr') {
        dtrState = !dtrState
        await serialPort.setSignals({ dataTerminalReady: dtrState })
        appendSerialLog('sys', `[WEB SERIAL] DTR diset: ${dtrState ? 'HIGH (1)' : 'LOW (0)'}`)
      } else if (signal === 'rts') {
        rtsState = !rtsState
        await serialPort.setSignals({ requestToSend: rtsState })
        appendSerialLog('sys', `[WEB SERIAL] RTS diset: ${rtsState ? 'HIGH (1)' : 'LOW (0)'}`)
      } else if (signal === 'reset') {
        appendSerialLog('sys', '[WEB SERIAL] Mengirim pulsa Hard Reset MCU (DTR/RTS)...')
        await serialPort.setSignals({ dataTerminalReady: false, requestToSend: true })
        setTimeout(async () => {
          try {
            await serialPort.setSignals({ dataTerminalReady: true, requestToSend: false })
            setTimeout(async () => {
              try {
                await serialPort.setSignals({ dataTerminalReady: false, requestToSend: false })
                appendSerialLog('sys', '[WEB SERIAL] Reset selesai. MCU booting...')
              } catch {}
            }, 100)
          } catch {}
        }, 100)
      }
    } catch (err) {
      appendSerialLog('err', `[WEB SERIAL] Gagal set pin sinyal: ${err.message}`)
    }
  }

  // ── Send Serial Command ───────────────────────────────────────────────────
  async function sendCommand(cmdToSend = null) {
    const text = (cmdToSend !== null ? cmdToSend : txCommand).trim()
    if (!text) return

    // Append to command history
    if (commandHistory[commandHistory.length - 1] !== text) {
      commandHistory.push(text)
    }
    historyIdx = commandHistory.length

    let suffix = ''
    if (lineEnding === 'lf') suffix = '\n'
    else if (lineEnding === 'cr') suffix = '\r'
    else if (lineEnding === 'crlf') suffix = '\r\n'

    // Log TX output
    appendSerialLog('tx', `> ${text}`)
    if (cmdToSend === null) txCommand = ''

    if (isHardwareConnected && serialPort && serialPort.writable) {
      // Send directly to Physical USB Hardware
      try {
        const textWithEnding = text + suffix
        const encoder = new TextEncoder()
        const writer = serialPort.writable.getWriter()
        await writer.write(encoder.encode(textWithEnding))
        writer.releaseLock()
      } catch (err) {
        appendSerialLog('err', `[WEB SERIAL] Gagal mengirim: ${err.message}`)
      }
    } else {
      // Simulate Realistic MCU Response
      simulateMcuResponse(text)
    }

    // Scroll to bottom
    if (autoScroll && terminalLogsContainer) {
      setTimeout(() => {
        terminalLogsContainer.scrollTop = terminalLogsContainer.scrollHeight
      }, 50)
    }
  }

  // ── Simulated Embedded Hardware Response Engine ───────────────────────────
  function simulateMcuResponse(cmd) {
    runSimulatedMcuCommand(cmd, appendSerialLog, () => {
      if (autoScroll && terminalLogsContainer) setTimeout(() => { terminalLogsContainer.scrollTop = terminalLogsContainer.scrollHeight }, 50)
    })
  }

  // ── History Key Navigation ────────────────────────────────────────────────
  function onInputKeyDown(e) {
    if (e.key === 'Enter') {
      sendCommand()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (historyIdx > 0) {
        historyIdx--
        txCommand = commandHistory[historyIdx] || ''
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (historyIdx < commandHistory.length - 1) {
        historyIdx++
        txCommand = commandHistory[historyIdx] || ''
      } else {
        historyIdx = commandHistory.length
        txCommand = ''
      }
    }
  }

  // ── Export Session Log to File ────────────────────────────────────────────
  function exportLogFile() { exportSerialLogFile($serialLogs, baudRate) }

  // ── Real-Time Logic Analyzer Waveform Generator Loop ──────────────────────
  function initLogicAnalyzer() {
    // Fill initial 120 samples per channel
    ch1Waveform = Array(120).fill(1)
    ch2Waveform = Array(120).fill(0)
    ch3Waveform = Array(120).fill(0)
    ch4Waveform = Array(120).fill(1)

    let tick = 0

    function updateWaveforms() {
      if (isAnalyzerRunning) {
        tick++
        // CH1: Serial TX burst simulation
        const ch1Val = (tick % 40 < 8) ? ((tick % 2 === 0) ? 0 : 1) : 1
        ch1Waveform = [...ch1Waveform.slice(1), ch1Val]

        // CH2: RX pulses
        const ch2Val = (tick % 60 < 6) ? 1 : 0
        ch2Waveform = [...ch2Waveform.slice(1), ch2Val]

        // CH3: PWM Waveform (60% duty cycle)
        const ch3Val = (tick % 10 < 6) ? 1 : 0
        ch3Waveform = [...ch3Waveform.slice(1), ch3Val]

        // CH4: I2C Clock Burst (Square pulses)
        const ch4Val = (tick % 50 < 16) ? ((tick % 2 === 0) ? 0 : 1) : 1
        ch4Waveform = [...ch4Waveform.slice(1), ch4Val]
      }

      analyzerAnimId = requestAnimationFrame(updateWaveforms)
    }

    updateWaveforms()
  }

  onMount(() => {
    initLogicAnalyzer()
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('keydown', handleKey)
    }
  })

  onDestroy(() => {
    if (analyzerAnimId) cancelAnimationFrame(analyzerAnimId)
    if (isHardwareConnected) disconnectHardware()
  })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="sm-backdrop" on:click|self={onClose}>
  <div class="sm-modal">
    <!-- Top Header Bar -->
    <header class="sm-header">
      <div class="sm-title-group">
        <span class="sm-icon">📟</span>
        <div>
          <h2 class="sm-title">Virtual Serial Terminal & Logic Analyzer</h2>
          <p class="sm-subtitle">Antarmuka komunikasi UART 2-arah dan visualisasi pulsa logika digital</p>
        </div>
      </div>

      <!-- Navigation Tabs -->
      <div class="sm-tabs">
        <button
          class="sm-tab-btn"
          class:active={activeTab === 'terminal'}
          on:click={() => activeTab = 'terminal'}
        >
          <span>🖥️</span>
          <span>Serial Monitor</span>
        </button>
        <button
          class="sm-tab-btn"
          class:active={activeTab === 'logic-analyzer'}
          on:click={() => activeTab = 'logic-analyzer'}
        >
          <span>📈</span>
          <span>Logic Analyzer (4-CH)</span>
        </button>
        <button
          class="sm-tab-btn"
          class:active={activeTab === 'micropython'}
          on:click={() => activeTab = 'micropython'}
        >
          <span>🐍</span>
          <span>MicroPython REPL</span>
        </button>
      </div>

      <div class="sm-header-actions">
        <button on:click={exportLogFile} class="sm-btn sm-btn-ghost" title="Ekspor Log Sesi">
          <span>💾</span>
          <span>Simpan Log</span>
        </button>
        <button on:click={onClose} class="sm-btn-close" aria-label="Tutup">✕</button>
      </div>
    </header>

    <!-- Main Viewport Area -->
    <div class="sm-body">
      {#if activeTab === 'terminal'}
        <!-- ── TAB 1: SERIAL TERMINAL ── -->
        <div class="sm-terminal-wrap">
          <!-- Connection Mode Switcher (Virtual vs Real USB Hardware) -->
          <div class="sm-conn-bar">
            <div class="sm-mode-pills">
              <button
                class="sm-mode-pill"
                class:active={connectionMode === 'virtual'}
                on:click={() => { if (isHardwareConnected) disconnectHardware(); connectionMode = 'virtual' }}
              >
                💻 Simulasi Virtual MCU
              </button>
              <button
                class="sm-mode-pill"
                class:active={connectionMode === 'hardware'}
                on:click={() => connectionMode = 'hardware'}
              >
                🔌 Real USB Hardware (Web Serial)
              </button>
            </div>

            {#if connectionMode === 'hardware'}
              <div class="sm-hardware-controls">
                {#if !isHardwareConnected}
                  <button class="sm-btn sm-btn-connect" on:click={connectHardware}>
                    <span>⚡</span>
                    <span>Hubungkan Port USB/COM</span>
                  </button>
                  <span class="sm-status-chip chip-disconnected">● Belum Terkoneksi</span>
                {:else}
                  <span class="sm-status-chip chip-connected">● USB Online ({baudRate} baud)</span>
                  <button class="sm-btn sm-btn-reset" on:click={() => toggleSignal('reset')} title="Kirim sinyal Hardware Reset ke MCU">
                    <span>🔄</span>
                    <span>Reset MCU</span>
                  </button>
                  <button class="sm-btn sm-btn-signal" class:sig-active={dtrState} on:click={() => toggleSignal('dtr')} title="Toggle DTR signal pin">
                    DTR {dtrState ? '1' : '0'}
                  </button>
                  <button class="sm-btn sm-btn-signal" class:sig-active={rtsState} on:click={() => toggleSignal('rts')} title="Toggle RTS signal pin">
                    RTS {rtsState ? '1' : '0'}
                  </button>
                  <button class="sm-btn sm-btn-disconnect" on:click={disconnectHardware}>
                    <span>✕</span>
                    <span>Putus</span>
                  </button>
                {/if}
              </div>
            {/if}
          </div>

          <!-- Terminal Toolbar Controls -->
          <div class="sm-toolbar">
            <div class="sm-tool-group">
              <span class="sm-tool-lbl">Baud:</span>
              <select bind:value={baudRate} class="sm-select font-mono">
                <option value={9600}>9600 baud</option>
                <option value={19200}>19200 baud</option>
                <option value={38400}>38400 baud</option>
                <option value={57600}>57600 baud</option>
                <option value={115200}>115200 baud (ESP/Arduino)</option>
                <option value={230400}>230400 baud</option>
                <option value={921600}>921600 baud (High-Speed)</option>
              </select>
            </div>

            <div class="sm-tool-group">
              <span class="sm-tool-lbl">Akhiran:</span>
              <select bind:value={lineEnding} class="sm-select">
                <option value="none">Tanpa Karakter Baris</option>
                <option value="lf">NL (Baris Baru \n)</option>
                <option value="cr">CR (Kembali \r)</option>
                <option value="crlf">NL & CR (\r\n Standar)</option>
              </select>
            </div>

            <div class="sm-tool-group">
              <label class="sm-chk-label">
                <input type="checkbox" bind:checked={autoScroll} class="sm-chk" />
                <span>Auto-Scroll</span>
              </label>
              <label class="sm-chk-label">
                <input type="checkbox" bind:checked={showTimestamp} class="sm-chk" />
                <span>Waktu</span>
              </label>
            </div>

            <button on:click={clearSerialLogs} class="sm-btn sm-btn-danger">
              <span>🧹</span>
              <span>Bersihkan Layar</span>
            </button>
          </div>

          <!-- Quick Preset Commands Ribbon -->
          <div class="sm-presets-ribbon">
            <span class="sm-preset-hint">Perintah Cepat:</span>
            {#each PRESET_COMMANDS as p}
              <button class="sm-preset-btn" on:click={() => sendCommand(p.cmd)}>
                {p.label}
              </button>
            {/each}
          </div>

          <!-- Log Messages Stream Viewport -->
          <div class="sm-logs-area font-mono" bind:this={terminalLogsContainer}>
            {#if $serialLogs.length === 0}
              <div class="sm-empty-logs">
                Menunggu aliran data serial dari mikroprosesor...
              </div>
            {:else}
              {#each $serialLogs as log}
                <div class="sm-log-line sm-log-{log.type}">
                  {#if showTimestamp}
                    <span class="sm-log-time">[{log.time}]</span>
                  {/if}
                  <span class="sm-log-tag">
                    {log.type === 'tx' ? 'TX ▶' : log.type === 'rx' ? '◀ RX' : 'SYS •'}
                  </span>
                  <span class="sm-log-text">{log.text}</span>
                </div>
              {/each}
            {/if}
          </div>

          <!-- Bottom Command Input Row -->
          <div class="sm-input-row">
            <span class="sm-prompt-icon font-mono">&gt;</span>
            <input
              type="text"
              bind:value={txCommand}
              on:keydown={onInputKeyDown}
              placeholder="Ketik perintah serial (misal: AT, help, read_sensors)..."
              class="sm-input font-mono"
            />
            <button on:click={() => sendCommand()} class="sm-btn sm-btn-send">
              <span>Kirim</span>
              <span>↵</span>
            </button>
          </div>
        </div>

      {:else}
        <LogicAnalyzerTab bind:isAnalyzerRunning bind:analyzerTimebaseMs bind:triggerMode {ch1Waveform} {ch2Waveform} {ch3Waveform} {ch4Waveform} />
      {:else if activeTab === 'micropython'}
        <!-- ── TAB 3: MICROPYTHON REPL & SCRIPT RUNNER ── -->
        <MicroPythonTab
          bind:pythonScript
          bind:terminalLogsContainer
          {serialLogs}
          {sendRawByte}
          {sendCommand}
          {runPythonScript}
          {clearSerialLogs}
        />
      {/if}
    </div>
  </div>
</div>


export const DEFAULT_MPY_SCRIPT = `# MicroPython Hardware Test
import machine, time

# Inisialisasi LED internal atau GPIO2
led = machine.Pin(2, machine.Pin.OUT)
for i in range(5):
    led.value(1)
    time.sleep(0.2)
    led.value(0)
    time.sleep(0.2)
print("Blink test complete! System OK.")
`;

export const PRESET_COMMANDS = [
  { label: 'AT Ping', cmd: 'AT' },
  { label: 'Firmware Info', cmd: 'AT+GMR' },
  { label: 'I2C Bus Scan', cmd: 'i2c_scan' },
  { label: 'WiFi Scan', cmd: 'wifi_scan' },
  { label: 'GPIO Status', cmd: 'gpio_read_all' },
  { label: 'Sensor Dump', cmd: 'read_sensors' }
];

export function exportSerialLogFile(logs, baudRate) {
  const raw = (logs || [])
    .map(l => `[${l.time}] [${l.type.toUpperCase()}] ${l.text}`)
    .join('\n');
  const blob = new Blob([raw], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `serial_session_${baudRate}_${Date.now()}.log`;
  a.click();
  URL.revokeObjectURL(url);
}

export function runSimulatedMcuCommand(cmd, appendSerialLog, onAfterLog) {
  const lower = cmd.toLowerCase();
  setTimeout(() => {
    if (lower === 'at') {
      appendSerialLog('rx', 'OK');
    } else if (lower === 'at+gmr') {
      appendSerialLog('rx', 'ESP-IDF v5.1.2-46-g3cb6e17\r\nCompile Date: Nov 10 2026\r\nChip: ESP32-S3 (revision v0.2)');
      appendSerialLog('rx', 'OK');
    } else if (lower === 'i2c_scan') {
      appendSerialLog('sys', 'Scanning I2C bus on GPIO21 (SDA), GPIO22 (SCL)...');
      setTimeout(() => {
        appendSerialLog('rx', ' - Found device at 0x3C (SSD1306 OLED Display)');
        appendSerialLog('rx', ' - Found device at 0x68 (MPU6050 Gyro/Accel)');
        appendSerialLog('rx', 'I2C scan done. 2 devices discovered.');
      }, 300);
    } else if (lower === 'wifi_scan') {
      appendSerialLog('sys', 'Starting 2.4GHz WiFi station scan...');
      setTimeout(() => {
        appendSerialLog('rx', 'SSID: "Lab_Electronics_5G" | RSSI: -54 dBm | Ch: 6 | Auth: WPA2-PSK');
        appendSerialLog('rx', 'SSID: "MakerSpace_IoT"      | RSSI: -68 dBm | Ch: 1 | Auth: WPA2-PSK');
        appendSerialLog('rx', 'Scan complete. 2 APs found.');
      }, 400);
    } else if (lower === 'gpio_read_all') {
      appendSerialLog('rx', 'GPIO[4]: HIGH (LED_BUILTIN) | GPIO[18]: LOW (BTN) | GPIO[23]: PWM 64% (25kHz)');
    } else if (lower === 'read_sensors') {
      appendSerialLog('rx', `[SENSOR] Temp: ${(24 + Math.random() * 2).toFixed(1)}°C | Humidity: ${(58 + Math.random() * 5).toFixed(1)}% | VBUS: 5.04V | IBUS: 142mA`);
    } else if (lower === 'help') {
      appendSerialLog('sys', 'Available commands: AT, AT+GMR, i2c_scan, wifi_scan, gpio_read_all, read_sensors, reset');
    } else if (lower === 'reset') {
      appendSerialLog('sys', 'ETS: Restarting software via RTC_WDT...');
      setTimeout(() => {
        appendSerialLog('rx', 'rst:0x1 (POWERON_RESET),boot:0x13 (SPI_FAST_FLASH_BOOT)');
        appendSerialLog('rx', 'configsip: 0, SPIWP:0xee, clk_drv:0x00,q_drv:0x00,d_drv:0x00,cs0_drv:0x00');
        appendSerialLog('sys', '[BOOT] System ready. CAD Virtual Serial link active.');
      }, 500);
    } else {
      appendSerialLog('rx', `E (cmd): Unknown command "${cmd}". Type "help" for list.`);
    }
    onAfterLog?.();
  }, 150);
}

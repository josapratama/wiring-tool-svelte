/**
 * PCB Layout Engine & CAD Exporter Suite
 * 
 * Features:
 * - Real Millimeter / Mil / Pixel coordinate space conversions (1mm = 3.7795 px @ 96 DPI)
 * - Standard Electronic Footprint Models (DIP, SMD 0805/1206, SOT-23, Headers 2.54mm, Screw Terminals)
 * - Netlist & Air-Wire (Ratsnest) Minimum Spanning Tree (MST) Resolver with Disjoint-Set Union (DSU)
 * - Interactive Copper Trace Router (Top F.Cu & Bottom B.Cu with 45-degree angle snap)
 * - DRC (Design Rule Checker): Clearance verification, short circuit check, unrouted net audit
 * - Standard Gerber RS-274X & Excellon NC Drill Exporter (compatible with JLCPCB / PCBWay)
 * - EasyEDA Standard JSON Format Serializer
 * - 1:1 High-Resolution DIY Etching & Toner Transfer SVG Mask Exporter
 */

import { MCU_PINS } from "$lib/data/mcu-pins.js";

// ── Unit Conversions & Coordinate Math ─────────────────────────────────────────
export const MM_TO_PX = 3.7795275591; // 1mm in standard web SVG pixels (96 DPI)
export const PX_TO_MM = 1 / MM_TO_PX;
export const MIL_TO_MM = 0.0254;
export const MM_TO_MIL = 1 / MIL_TO_MM;

export function mm2px(mm) {
  return Number((mm * MM_TO_PX).toFixed(3));
}

export function px2mm(px) {
  return Number((px * PX_TO_MM).toFixed(3));
}

export function mil2px(mil) {
  return mm2px(mil * MIL_TO_MM);
}

/**
 * Snap a point to a defined grid in millimeters
 */
export function snapToPcbGrid(valMm, gridStepMm = 1.27) {
  if (!gridStepMm || gridStepMm <= 0) return valMm;
  return Number((Math.round(valMm / gridStepMm) * gridStepMm).toFixed(3));
}

/**
 * Constrains a segment to 0, 45, or 90 degrees relative to start point
 */
export function snapTo45Degrees(startX, startY, currX, currY) {
  const dx = currX - startX;
  const dy = currY - startY;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);

  // If very close to horizontal
  if (absDy < absDx * 0.414) {
    return { x: currX, y: startY };
  }
  // If very close to vertical
  if (absDx < absDy * 0.414) {
    return { x: startX, y: currY };
  }
  // Otherwise snap to perfect 45-degree diagonal
  const signX = dx >= 0 ? 1 : -1;
  const signY = dy >= 0 ? 1 : -1;
  const d = Math.min(absDx, absDy);
  return {
    x: startX + signX * d,
    y: startY + signY * d
  };
}

// ── Disjoint Set Union (DSU) Data Structure for Electrical Nets ───────────────
export class DisjointSet {
  constructor() {
    this.parent = new Map();
    this.rank = new Map();
  }

  find(x) {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      this.rank.set(x, 0);
      return x;
    }
    let p = this.parent.get(x);
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }

  union(x, y) {
    const rootX = this.find(x);
    const rootY = this.find(y);
    if (rootX === rootY) return rootX;

    const rankX = this.rank.get(rootX) || 0;
    const rankY = this.rank.get(rootY) || 0;

    if (rankX < rankY) {
      this.parent.set(rootX, rootY);
      return rootY;
    } else if (rankX > rankY) {
      this.parent.set(rootY, rootX);
      return rootX;
    } else {
      this.parent.set(rootY, rootX);
      this.rank.set(rootX, rankX + 1);
      return rootX;
    }
  }

  connected(x, y) {
    return this.find(x) === this.find(y);
  }
}

// ── Standard Footprint Library (EasyEDA / IPC-7351 Compliant) ─────────────────
export const STANDARD_FOOTPRINTS = {
  // DIP Microcontrollers & Modules
  "ESP32-DEVKIT-V1": {
    package: "MODULE-38P-2.54MM",
    desc: "ESP32 DevKit V1 (38-pin 2.54mm pitch)",
    widthMm: 28.0,
    heightMm: 51.5,
    pads: generateDipPads(19, 19, 25.4, 2.54, 1.8, 1.0, "round"),
    keepout: { x: -11.0, y: 15.0, w: 22.0, h: 10.5, desc: "Wi-Fi/BLE Antenna Keepout Zone" },
    silkscreen: [
      { type: "rect", x: -14.0, y: -25.75, w: 28.0, h: 51.5, r: 1.0 },
      { type: "rect", x: -7.0, y: -24.5, w: 14.0, h: 8.0, r: 0.5, desc: "USB" },
      { type: "text", text: "ESP32 DevKit", x: 0, y: 0, size: 2.2 }
    ]
  },
  "ARDUINO-UNO": {
    package: "ARDUINO-UNO-R3",
    desc: "Arduino Uno R3 Shield / Module",
    widthMm: 68.6,
    heightMm: 53.4,
    pads: [
      // Power / Analog Header (8-pin)
      { num: "RST", name: "RESET", x: -28.0, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "3V3", name: "3.3V", x: -25.46, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "5V", name: "5V", x: -22.92, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "GND1", name: "GND", x: -20.38, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "GND2", name: "GND", x: -17.84, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "VIN", name: "VIN", x: -15.3, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      // Analog In (6-pin)
      { num: "A0", name: "A0", x: -8.0, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "A1", name: "A1", x: -5.46, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "A2", name: "A2", x: -2.92, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "A3", name: "A3", x: -0.38, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "A4", name: "A4", x: 2.16, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "A5", name: "A5", x: 4.7, y: 22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      // Digital Pins 0-7 (8-pin)
      { num: "0", name: "D0", x: 28.0, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "1", name: "D1", x: 25.46, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "2", name: "D2", x: 22.92, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "3", name: "D3", x: 20.38, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "4", name: "D4", x: 17.84, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "5", name: "D5", x: 15.3, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "6", name: "D6", x: 12.76, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "7", name: "D7", x: 10.22, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      // Digital Pins 8-13 + GND + AREF (10-pin)
      { num: "8", name: "D8", x: 6.0, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "9", name: "D9", x: 3.46, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "10", name: "D10", x: 0.92, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "11", name: "D11", x: -1.62, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "12", name: "D12", x: -4.16, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "13", name: "D13", x: -6.7, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "GND3", name: "GND", x: -9.24, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "AREF", name: "AREF", x: -11.78, y: -22.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" }
    ],
    silkscreen: [
      { type: "rect", x: -34.3, y: -26.7, w: 68.6, h: 53.4, r: 2.0 },
      { type: "rect", x: -33.0, y: -18.0, w: 12.0, h: 10.0, r: 0.5, desc: "USB" },
      { type: "text", text: "ARDUINO UNO", x: 0, y: 0, size: 2.8 }
    ]
  },
  "ARDUINO-NANO": {
    package: "DIP-30-W600",
    desc: "Arduino Nano (30-pin 2.54mm pitch)",
    widthMm: 18.0,
    heightMm: 45.0,
    pads: generateDipPads(15, 15, 15.24, 2.54, 1.8, 1.0, "round"),
    silkscreen: [
      { type: "rect", x: -9.0, y: -22.5, w: 18.0, h: 45.0, r: 1.0 },
      { type: "rect", x: -4.0, y: -22.0, w: 8.0, h: 6.0, r: 0.5, desc: "USB" },
      { type: "text", text: "NANO", x: 0, y: 0, size: 2.0 }
    ]
  },
  "RPI-PICO": {
    package: "MODULE-40P-2.54MM",
    desc: "Raspberry Pi Pico (40-pin 2.54mm pitch)",
    widthMm: 21.0,
    heightMm: 51.0,
    pads: generateDipPads(20, 20, 17.78, 2.54, 1.8, 1.0, "round"),
    silkscreen: [
      { type: "rect", x: -10.5, y: -25.5, w: 21.0, h: 51.0, r: 1.0 },
      { type: "rect", x: -4.5, y: -25.0, w: 9.0, h: 6.5, r: 0.5, desc: "USB" },
      { type: "text", text: "RP2040 PICO", x: 0, y: 0, size: 2.0 }
    ]
  },
  // Passives
  "RESISTOR-TH": {
    package: "AXIAL-0.3",
    desc: "Through-Hole Resistor 1/4W (7.62mm pitch)",
    widthMm: 10.0,
    heightMm: 3.5,
    pads: [
      { num: "1", name: "1", x: -3.81, y: 0, sizeMm: 1.6, drillMm: 0.85, shape: "rect" },
      { num: "2", name: "2", x: 3.81, y: 0, sizeMm: 1.6, drillMm: 0.85, shape: "round" }
    ],
    silkscreen: [
      { type: "rect", x: -2.5, y: -1.2, w: 5.0, h: 2.4, r: 0.2 },
      { type: "line", x1: -3.81, y1: 0, x2: -2.5, y2: 0 },
      { type: "line", x1: 2.5, y1: 0, x2: 3.81, y2: 0 }
    ]
  },
  "RESISTOR-SMD-0805": {
    package: "R_0805_2012Metric",
    desc: "SMD 0805 Resistor",
    widthMm: 2.8,
    heightMm: 1.5,
    pads: [
      { num: "1", name: "1", x: -0.95, y: 0, wMm: 1.0, hMm: 1.3, shape: "smd_rect", layer: "top" },
      { num: "2", name: "2", x: 0.95, y: 0, wMm: 1.0, hMm: 1.3, shape: "smd_rect", layer: "top" }
    ],
    silkscreen: [
      { type: "rect", x: -1.2, y: -0.75, w: 2.4, h: 1.5, r: 0 }
    ]
  },
  "CAPACITOR-TH": {
    package: "C_RADIAL_D5.0_P2.54",
    desc: "Radial Electrolytic / Ceramic Cap (2.54mm pitch)",
    widthMm: 6.0,
    heightMm: 6.0,
    pads: [
      { num: "1", name: "+", x: -1.27, y: 0, sizeMm: 1.6, drillMm: 0.85, shape: "rect" },
      { num: "2", name: "-", x: 1.27, y: 0, sizeMm: 1.6, drillMm: 0.85, shape: "round" }
    ],
    silkscreen: [
      { type: "circle", cx: 0, cy: 0, r: 2.5 },
      { type: "text", text: "+", x: -1.27, y: -2.2, size: 1.5 }
    ]
  },
  "LED-5MM": {
    package: "LED_D5.0MM_P2.54",
    desc: "5mm Round LED (2.54mm pitch)",
    widthMm: 6.0,
    heightMm: 6.0,
    pads: [
      { num: "A", name: "A", x: -1.27, y: 0, sizeMm: 1.6, drillMm: 0.85, shape: "rect" },
      { num: "K", name: "K", x: 1.27, y: 0, sizeMm: 1.6, drillMm: 0.85, shape: "round" }
    ],
    silkscreen: [
      { type: "circle", cx: 0, cy: 0, r: 2.6 },
      { type: "line", x1: 2.4, y1: -1.5, x2: 2.4, y2: 1.5 } // flat edge for cathode
    ]
  },
  // Headers & Connectors
  "HEADER-1X4": {
    package: "PIN-HEADER-1X4-2.54",
    desc: "1x4 Pin Header (I2C / Sensor connector)",
    widthMm: 10.16,
    heightMm: 3.0,
    pads: [
      { num: "1", name: "1", x: -3.81, y: 0, sizeMm: 1.7, drillMm: 1.0, shape: "rect" },
      { num: "2", name: "2", x: -1.27, y: 0, sizeMm: 1.7, drillMm: 1.0, shape: "round" },
      { num: "3", name: "3", x: 1.27, y: 0, sizeMm: 1.7, drillMm: 1.0, shape: "round" },
      { num: "4", name: "4", x: 3.81, y: 0, sizeMm: 1.7, drillMm: 1.0, shape: "round" }
    ],
    silkscreen: [
      { type: "rect", x: -5.08, y: -1.27, w: 10.16, h: 2.54, r: 0.2 }
    ]
  },
  "HEADER-1X3": {
    package: "PIN-HEADER-1X3-2.54",
    desc: "1x3 Pin Header (Servo / Analog sensor)",
    widthMm: 7.62,
    heightMm: 3.0,
    pads: [
      { num: "1", name: "1", x: -2.54, y: 0, sizeMm: 1.7, drillMm: 1.0, shape: "rect" },
      { num: "2", name: "2", x: 0, y: 0, sizeMm: 1.7, drillMm: 1.0, shape: "round" },
      { num: "3", name: "3", x: 2.54, y: 0, sizeMm: 1.7, drillMm: 1.0, shape: "round" }
    ],
    silkscreen: [
      { type: "rect", x: -3.81, y: -1.27, w: 7.62, h: 2.54, r: 0.2 }
    ]
  },
  "TERMINAL-BLOCK-2P": {
    package: "SCREW-TERMINAL-2P-5.08",
    desc: "Screw Terminal Block 2-Pin 5.08mm Pitch",
    widthMm: 10.16,
    heightMm: 8.0,
    pads: [
      { num: "1", name: "1", x: -2.54, y: 0, sizeMm: 2.4, drillMm: 1.3, shape: "rect" },
      { num: "2", name: "2", x: 2.54, y: 0, sizeMm: 2.4, drillMm: 1.3, shape: "round" }
    ],
    silkscreen: [
      { type: "rect", x: -5.08, y: -4.0, w: 10.16, h: 8.0, r: 0.5 }
    ]
  },
  "OLED-128X64": {
    package: "DISPLAY-OLED-0.96-I2C",
    desc: "0.96 inch I2C OLED Module (4-pin)",
    widthMm: 27.5,
    heightMm: 27.5,
    pads: [
      { num: "1", name: "GND", x: -3.81, y: -12.0, sizeMm: 1.7, drillMm: 1.0, shape: "rect" },
      { num: "2", name: "VCC", x: -1.27, y: -12.0, sizeMm: 1.7, drillMm: 1.0, shape: "round" },
      { num: "3", name: "SCL", x: 1.27, y: -12.0, sizeMm: 1.7, drillMm: 1.0, shape: "round" },
      { num: "4", name: "SDA", x: 3.81, y: -12.0, sizeMm: 1.7, drillMm: 1.0, shape: "round" }
    ],
    silkscreen: [
      { type: "rect", x: -13.75, y: -13.75, w: 27.5, h: 27.5, r: 1.5 },
      { type: "rect", x: -11.0, y: -6.0, w: 22.0, h: 14.0, r: 0.5, desc: "Screen" },
      { type: "text", text: "SSD1306 OLED", x: 0, y: 11.0, size: 1.8 }
    ]
  },
  "POTENTIOMETER-3P": {
    package: "POT_ROTARY_D9.5_P2.54",
    desc: "Rotary Potentiometer 3-Pin (2.54mm pitch)",
    widthMm: 11.0,
    heightMm: 11.0,
    pads: [
      { num: "1", name: "1", x: -2.54, y: 3.5, sizeMm: 1.8, drillMm: 1.0, shape: "rect" },
      { num: "2", name: "2", x: 0, y: 3.5, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "3", name: "3", x: 2.54, y: 3.5, sizeMm: 1.8, drillMm: 1.0, shape: "round" }
    ],
    silkscreen: [
      { type: "circle", cx: 0, cy: -0.5, r: 4.8 },
      { type: "text", text: "POT 10K", x: 0, y: -1.0, size: 1.6 }
    ]
  },
  "NEOPIXEL-4P": {
    package: "NEOPIXEL-4P-2.54MM",
    desc: "WS2812B NeoPixel RGB Header (4-Pin)",
    widthMm: 10.16,
    heightMm: 3.0,
    pads: [
      { num: "1", name: "DIN", x: -3.81, y: 0, sizeMm: 1.7, drillMm: 1.0, shape: "rect" },
      { num: "2", name: "5V", x: -1.27, y: 0, sizeMm: 1.7, drillMm: 1.0, shape: "round" },
      { num: "3", name: "DOUT", x: 1.27, y: 0, sizeMm: 1.7, drillMm: 1.0, shape: "round" },
      { num: "4", name: "GND", x: 3.81, y: 0, sizeMm: 1.7, drillMm: 1.0, shape: "round" }
    ],
    silkscreen: [
      { type: "rect", x: -5.08, y: -1.27, w: 10.16, h: 2.54, r: 0.2 },
      { type: "text", text: "RGB", x: 0, y: 2.5, size: 1.4 }
    ]
  },
  "L298N-MODULE": {
    package: "L298N-DUAL-HBRIDGE",
    desc: "L298N Dual Motor Driver Module",
    widthMm: 43.0,
    heightMm: 43.0,
    pads: [
      { num: "1", name: "VMS", x: -18.0, y: -12.0, sizeMm: 2.2, drillMm: 1.2, shape: "rect" },
      { num: "2", name: "GND", x: -18.0, y: -7.0, sizeMm: 2.2, drillMm: 1.2, shape: "round" },
      { num: "3", name: "5V", x: -18.0, y: -2.0, sizeMm: 2.2, drillMm: 1.2, shape: "round" },
      { num: "4", name: "ENA", x: -18.0, y: 3.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "5", name: "ENB", x: -18.0, y: 8.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "6", name: "IN1", x: -7.62, y: 18.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "7", name: "IN2", x: -2.54, y: 18.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "8", name: "IN3", x: 2.54, y: 18.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "9", name: "IN4", x: 7.62, y: 18.0, sizeMm: 1.8, drillMm: 1.0, shape: "round" },
      { num: "10", name: "OUT1", x: 18.0, y: -7.5, sizeMm: 2.2, drillMm: 1.2, shape: "round" },
      { num: "11", name: "OUT2", x: 18.0, y: -2.5, sizeMm: 2.2, drillMm: 1.2, shape: "round" },
      { num: "12", name: "OUT3", x: 18.0, y: 2.5, sizeMm: 2.2, drillMm: 1.2, shape: "round" },
      { num: "13", name: "OUT4", x: 18.0, y: 7.5, sizeMm: 2.2, drillMm: 1.2, shape: "round" }
    ],
    silkscreen: [
      { type: "rect", x: -21.5, y: -21.5, w: 43.0, h: 43.0, r: 2.0 },
      { type: "rect", x: -10.0, y: -10.0, w: 20.0, h: 20.0, r: 0.5, desc: "Heatsink" },
      { type: "text", text: "L298N DRIVER", x: 0, y: 0, size: 2.4 }
    ]
  }
};

/**
 * Generate standard DIP pin layout coordinates
 */
function generateDipPads(leftCount, rightCount, rowDistanceMm, pitchMm, padSizeMm, drillMm, shape = "round") {
  const pads = [];
  const halfRow = rowDistanceMm / 2;

  // Left side pins (top to bottom: 1 to leftCount)
  const leftStartOffset = ((leftCount - 1) * pitchMm) / 2;
  for (let i = 0; i < leftCount; i++) {
    pads.push({
      num: String(i + 1),
      name: `P${i + 1}`,
      x: -halfRow,
      y: Number((-leftStartOffset + i * pitchMm).toFixed(3)),
      sizeMm: padSizeMm,
      drillMm: drillMm,
      shape: i === 0 ? "rect" : shape // Pin 1 is square
    });
  }

  // Right side pins (bottom to top for standard ICs, or top to bottom)
  const rightStartOffset = ((rightCount - 1) * pitchMm) / 2;
  for (let i = 0; i < rightCount; i++) {
    pads.push({
      num: String(leftCount + i + 1),
      name: `P${leftCount + i + 1}`,
      x: halfRow,
      y: Number((-rightStartOffset + i * pitchMm).toFixed(3)),
      sizeMm: padSizeMm,
      drillMm: drillMm,
      shape: shape
    });
  }

  return pads;
}

// ── Footprint Mapper for Schematic Components ─────────────────────────────────
export function getFootprintForComponent(comp) {
  if (!comp) return STANDARD_FOOTPRINTS["HEADER-1X4"];
  if (comp.footprintId && STANDARD_FOOTPRINTS[comp.footprintId]) {
    return STANDARD_FOOTPRINTS[comp.footprintId];
  }
  const id = (comp.id || "").toLowerCase();
  const theme = comp.theme || "";

  if (id.includes("esp32") || id.includes("s3")) {
    return STANDARD_FOOTPRINTS["ESP32-DEVKIT-V1"];
  }
  if (id.includes("arduino-uno") || id === "uno") {
    return STANDARD_FOOTPRINTS["ARDUINO-UNO"];
  }
  if (id.includes("nano")) {
    return STANDARD_FOOTPRINTS["ARDUINO-NANO"];
  }
  if (id.includes("pico")) {
    return STANDARD_FOOTPRINTS["RPI-PICO"];
  }
  if (id.includes("oled") || id.includes("ssd1306") || id.includes("i2c-display")) {
    return STANDARD_FOOTPRINTS["OLED-128X64"];
  }
  if (id.includes("resistor")) {
    return STANDARD_FOOTPRINTS["RESISTOR-TH"];
  }
  if (id.includes("led")) {
    return STANDARD_FOOTPRINTS["LED-5MM"];
  }
  if (id.includes("capacitor")) {
    return STANDARD_FOOTPRINTS["CAPACITOR-TH"];
  }
  if (id.includes("potentiometer") || id.includes("potensio")) {
    return STANDARD_FOOTPRINTS["POTENTIOMETER-3P"];
  }
  if (id.includes("l298n") || id.includes("motor-driver")) {
    return STANDARD_FOOTPRINTS["L298N-MODULE"];
  }
  if (id.includes("neopixel") || id.includes("ws2812")) {
    return STANDARD_FOOTPRINTS["NEOPIXEL-4P"];
  }
  if (theme === "sensor" || id.includes("sensor")) {
    return STANDARD_FOOTPRINTS["HEADER-1X4"];
  }
  if (theme === "output" || id.includes("servo") || id.includes("motor")) {
    return STANDARD_FOOTPRINTS["HEADER-1X3"];
  }
  if (theme === "power" || id.includes("terminal") || id.includes("power")) {
    return STANDARD_FOOTPRINTS["TERMINAL-BLOCK-2P"];
  }

  // Default fallback through-hole header
  return STANDARD_FOOTPRINTS["HEADER-1X4"];
}

// ── Normalize Wire Format between Store and Netlist ───────────────────────────

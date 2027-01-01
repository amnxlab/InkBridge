// Microprocessors and embedded systems: processors and controllers, programmable logic, boards and
// modules, sensors, communication interfaces, peripherals, and blocks for architecture diagrams.
// Names are generic on purpose: no vendor trademarks.
import { arrowLine, C, L, Lib, P, R, RR, sine } from "./dsl";

const lib = new Lib("embedded");
const CPU = "Processors & controllers", PLD = "Programmable logic", BRD = "Boards & modules", SEN = "Sensors", COM = "Communication interfaces", PER = "Peripherals & actuators", ARCH = "Architecture blocks";

// ---------- processors ----------
lib.box({ id: "mcu-8bit", name: "Microcontroller, 8-bit", group: CPU, tags: "mcu avr pic microcontroller", title: "MCU", sub: "8-bit",
  left: ["~RESET", "XTAL1", "XTAL2", "AREF", "ADC0", "ADC1", "ADC2", "ADC3"], right: ["PB0", "PB1", "PB2", "PB3", "TXD", "RXD", "SDA", "SCL"], top: ["VCC", "AVCC"], bottom: ["GND"] });
lib.box({ id: "mcu-32bit", name: "Microcontroller, 32-bit (ARM-class)", group: CPU, tags: "mcu cortex stm32 microcontroller", title: "MCU", sub: "32-bit",
  left: ["NRST", "BOOT0", "HSE_IN", "HSE_OUT", "SWDIO", "SWCLK", "PA0", "PA1", "PA2", "PA3"], right: ["USART_TX", "USART_RX", "SPI_SCK", "SPI_MISO", "SPI_MOSI", "I2C_SDA", "I2C_SCL", "CAN_TX", "CAN_RX", "USB_DP"], top: ["VDD", "VDDA", "VBAT"], bottom: ["VSS", "VSSA"] });
lib.box({ id: "mcu-generic", name: "Microcontroller (simple)", group: CPU, tags: "mcu microcontroller", title: "MCU", left: ["RESET", "CLK", "GPIO", "ADC"], right: ["TX", "RX", "SPI", "I2C"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "cpu", name: "Processor (CPU)", group: CPU, tags: "microprocessor cpu core", title: "CPU", left: [">CLK", "~RESET", "~IRQ", "~NMI"], right: ["ADDR", "DATA", "R/~W", "~MREQ"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "soc", name: "System on chip (SoC)", group: CPU, tags: "application processor soc", title: "SoC", left: ["DDR", "eMMC", "USB", "PCIe"], right: ["HDMI", "MIPI_CSI", "ETH", "GPIO"], top: ["VDD_CORE", "VDD_IO"], bottom: ["GND"] });
lib.box({ id: "dsp", name: "Digital signal processor (DSP)", group: CPU, tags: "dsp audio processor", title: "DSP", left: [">CLK", "~RESET", "I2S_IN", "ADC"], right: ["I2S_OUT", "DAC", "SPI", "GPIO"], top: ["VDD"], bottom: ["GND"] });
lib.box({ id: "mpu-module", name: "Processor module (SoM)", group: CPU, tags: "system on module compute", title: "SoM", left: ["PWR", "USB", "UART", "I2C"], right: ["ETH", "DISP", "CAM", "GPIO"] });

// ---------- programmable logic ----------
lib.box({ id: "fpga", name: "FPGA", group: PLD, tags: "field programmable gate array", title: "FPGA", left: [">CLK", "~RST", "IO_B0", "IO_B1", "IO_B2", "IO_B3"], right: ["IO_B4", "IO_B5", "IO_B6", "IO_B7", "LVDS_P", "LVDS_N"], top: ["VCCINT", "VCCIO", "VCCAUX"], bottom: ["GND", "DONE", "~PROG"] });
lib.box({ id: "cpld", name: "CPLD", group: PLD, tags: "complex programmable logic", title: "CPLD", left: [">GCLK", "IO1", "IO2", "IO3"], right: ["IO4", "IO5", "IO6", "IO7"], top: ["VCC"], bottom: ["GND", "JTAG"] });
lib.box({ id: "fpga-config-flash", name: "FPGA configuration flash", group: PLD, tags: "bitstream prom", title: "CFG", left: ["~CS", "CLK", "DI"], right: ["DO"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "logic-block", name: "Logic block (LUT + FF)", group: PLD, tags: "clb lut slice", title: "LUT", left: ["I0", "I1", "I2", "I3", ">CLK"], right: ["O", "Q"] });

// ---------- boards and modules ----------
const pcb = (x: number, y: number, w: number, h: number) => RR(x, y, w, h, 6) + C(x + 6, y + 6, 2.5) + C(x + w - 6, y + 6, 2.5) + C(x + 6, y + h - 6, 2.5) + C(x + w - 6, y + h - 6, 2.5);
lib.box({ id: "devboard-8bit", name: "Development board (8-bit, hobby form factor)", group: BRD, tags: "arduino uno style dev board", title: "DEV BOARD", sub: "8-bit", round: 6,
  left: ["VIN", "5V", "3V3", "GND", "A0", "A1", "A2", "A3"], right: ["D0/RX", "D1/TX", "D2", "D3~", "D4", "D5~", "D6~", "D7"] });
lib.box({ id: "devboard-wifi", name: "Wi-Fi/Bluetooth dev board", group: BRD, tags: "esp32 style wifi ble module dev board", title: "WIFI MCU", round: 6, left: ["3V3", "EN", "GPIO34", "GPIO35", "GPIO32", "GPIO33"], right: ["TX0", "RX0", "GPIO21", "GPIO22", "GPIO23", "GND"] });
lib.box({ id: "sbc", name: "Single-board computer", group: BRD, tags: "raspberry pi style linux board sbc", title: "SBC", round: 6, left: ["5V", "3V3", "GPIO2/SDA", "GPIO3/SCL", "GPIO14/TX", "GPIO15/RX"], right: ["USB", "ETH", "HDMI", "CSI", "DSI", "GND"] });
lib.box({ id: "breakout-board", name: "Breakout board", group: BRD, tags: "module carrier", title: "BREAKOUT", round: 6, left: ["VIN", "GND", "SDA", "SCL"], right: ["INT", "ADDR"] });
lib.icon({ id: "pcb", name: "Circuit board (block)", group: BRD, prefix: "A", tags: "pcb board assembly", w: 96, h: 64, d: pcb(0, 0, 96, 64) + R(36, 20, 24, 24) + [24, 28, 32, 36, 40].map((y) => L(30, y, 36, y) + L(60, y, 66, y)).join("") });
lib.icon({ id: "usb-module", name: "USB-to-serial adapter", group: BRD, prefix: "A", tags: "ftdi ch340 cp2102 usb uart bridge", w: 96, h: 48, d: RR(16, 4, 72, 40, 4) + R(0, 14, 16, 20) + L(4, 20, 12, 20) + L(4, 28, 12, 28) + L(88, 16, 96, 16) + L(88, 32, 96, 32), text: [{ x: 52, y: 28, t: "USB↔UART", s: 9 }], ports: [{ n: "USB", x: 0, y: 24 }, { n: "TX", x: 96, y: 16 }, { n: "RX", x: 96, y: 32 }] });

// ---------- sensors (box with a small pictogram) ----------
const sensor = (id: string, name: string, title: string, pins: string[], tags: string, icon = "") =>
  lib.box({ id, name, group: SEN, prefix: "U", tags: "sensor " + tags, title, left: ["VCC", "GND"], right: pins, icon });
sensor("temp-sensor", "Temperature sensor", "TEMP", ["SDA", "SCL", "ALERT"], "thermometer ds18b20 tmp", "");
sensor("humidity-sensor", "Temperature & humidity sensor", "T/RH", ["SDA", "SCL"], "humidity dht sht bme");
sensor("pressure-sensor", "Barometric pressure sensor", "BARO", ["SDA", "SCL", "INT"], "pressure altimeter bmp");
sensor("imu", "IMU (accelerometer + gyroscope)", "IMU", ["SDA", "SCL", "INT1", "INT2"], "accelerometer gyroscope mpu6050 motion 6-axis");
sensor("accelerometer", "Accelerometer", "ACCEL", ["X", "Y", "Z", "INT"], "acceleration tilt");
sensor("magnetometer", "Magnetometer (compass)", "MAG", ["SDA", "SCL", "DRDY"], "compass magnetic");
sensor("light-sensor", "Ambient light sensor", "LUX", ["SDA", "SCL", "INT"], "lux photometer bh1750");
sensor("ultrasonic", "Ultrasonic distance sensor", "SONAR", ["TRIG", "ECHO"], "hc-sr04 distance ranging");
sensor("tof-sensor", "Time-of-flight distance sensor", "ToF", ["SDA", "SCL", "XSHUT"], "lidar laser ranging vl53");
sensor("pir-sensor", "PIR motion sensor", "PIR", ["OUT"], "motion presence infrared");
sensor("gas-sensor", "Gas sensor", "GAS", ["AOUT", "DOUT"], "air quality mq co2 voc");
sensor("current-sensor", "Current sensor", "CURRENT", ["VOUT", "IP+", "IP-"], "hall acs712 ina current");
sensor("hall-sensor", "Hall-effect sensor", "HALL", ["OUT"], "magnet switch");
sensor("encoder", "Rotary encoder", "ENC", ["A", "B", "SW"], "quadrature knob position");
sensor("gps", "GPS/GNSS receiver", "GNSS", ["TX", "RX", "PPS"], "gps navigation position");
sensor("camera-module", "Camera module", "CAM", ["SDA", "SCL", "PCLK", "D0-D7"], "image sensor ov");
sensor("mic-module", "Digital microphone", "MIC", ["DATA", "CLK", "SEL"], "pdm i2s audio");
sensor("load-cell-amp", "Load cell amplifier", "LOAD", ["DOUT", "SCK"], "weight scale hx711 strain gauge");
sensor("soil-moisture", "Soil moisture sensor", "SOIL", ["AOUT"], "capacitive moisture");
sensor("flow-sensor", "Flow sensor", "FLOW", ["PULSE"], "water flow meter");
lib.two({ id: "strain-gauge", name: "Strain gauge", group: SEN, prefix: "R", tags: "sensor load force", body: R(16, 10, 32, 12) + P([20, 13, 24, 19, 28, 13, 32, 19, 36, 13, 40, 19, 44, 13]) });
lib.add({ id: "thermocouple", name: "Thermocouple", group: SEN, prefix: "TC", tags: "sensor temperature junction", w: 48, h: 32, labels: "side", d: L(0, 8, 24, 8) + L(0, 24, 24, 24) + "M24 8L40 16L24 24", f: C(40, 16, 2.5), ports: [{ n: "+", x: 0, y: 8 }, { n: "-", x: 0, y: 24 }] });

// ---------- communication interfaces ----------
lib.box({ id: "uart", name: "UART port", group: COM, tags: "serial rs232 ttl", title: "UART", left: ["TX", "RX", "RTS", "CTS"], right: ["GND"] });
lib.box({ id: "spi-bus", name: "SPI interface", group: COM, tags: "serial peripheral interface", title: "SPI", left: ["SCK", "MOSI", "MISO", "~CS"] });
lib.box({ id: "i2c-bus", name: "I²C interface", group: COM, tags: "i2c twi smbus", title: "I²C", left: ["SDA", "SCL"], right: ["INT"] });
lib.box({ id: "can-transceiver", name: "CAN transceiver", group: COM, tags: "can bus automotive", title: "CAN", left: ["TXD", "RXD", "S"], right: ["CANH", "CANL"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "rs485-transceiver", name: "RS-485 transceiver", group: COM, tags: "modbus differential serial", title: "RS-485", left: ["RO", "~RE", "DE", "DI"], right: ["A", "B"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "rs232-transceiver", name: "RS-232 transceiver", group: COM, tags: "serial level converter max232", title: "RS-232", left: ["T1IN", "R1OUT"], right: ["T1OUT", "R1IN"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "usb-port", name: "USB connector", group: COM, tags: "usb type-c micro", title: "USB", right: ["VBUS", "D-", "D+", "ID", "GND"] });
lib.box({ id: "usb-c", name: "USB-C connector", group: COM, tags: "type-c usb power delivery", title: "USB-C", right: ["VBUS", "CC1", "CC2", "D+", "D-", "GND"] });
lib.box({ id: "ethernet-phy", name: "Ethernet PHY", group: COM, tags: "phy rmii mii lan", title: "ETH PHY", left: ["RMII_TXD", "RMII_RXD", "MDIO", "MDC", "REF_CLK"], right: ["TX+", "TX-", "RX+", "RX-"] });
lib.box({ id: "rj45", name: "RJ45 jack (with magnetics)", group: COM, tags: "ethernet connector magjack", title: "RJ45", left: ["TX+", "TX-", "RX+", "RX-"] });
lib.box({ id: "jtag-header", name: "JTAG / SWD debug header", group: COM, tags: "debug programming swd", title: "JTAG", right: ["TCK", "TMS", "TDI", "TDO", "~TRST", "GND"] });
lib.box({ id: "level-shifter", name: "Logic level shifter", group: COM, tags: "voltage translator 3.3v 5v", title: "LVL", left: ["LV", "A1", "A2"], right: ["HV", "B1", "B2"], bottom: ["GND"] });
lib.box({ id: "wifi-module", name: "Wi-Fi module", group: COM, tags: "wireless wlan", title: "Wi-Fi", left: ["TX", "RX", "EN", "RST"], top: ["3V3"], bottom: ["GND"], icon: "" });
lib.box({ id: "ble-module", name: "Bluetooth LE module", group: COM, tags: "bluetooth ble wireless", title: "BLE", left: ["TX", "RX", "EN"], top: ["3V3"], bottom: ["GND"] });
lib.box({ id: "lora-module", name: "LoRa radio module", group: COM, tags: "lora lpwan sx127 radio", title: "LoRa", left: ["SCK", "MISO", "MOSI", "NSS", "DIO0", "RST"], right: ["ANT"], top: ["3V3"], bottom: ["GND"] });
lib.box({ id: "cellular-module", name: "Cellular modem (LTE)", group: COM, tags: "4g lte gsm modem", title: "LTE", left: ["TX", "RX", "PWRKEY", "SIM"], right: ["ANT"], top: ["VBAT"], bottom: ["GND"] });
lib.box({ id: "isolator", name: "Digital isolator", group: COM, tags: "galvanic isolation", title: "ISOLATOR", left: ["VDD1", "A1", "A2", "GND1"], right: ["VDD2", "B1", "B2", "GND2"] });

// ---------- peripherals and actuators ----------
lib.box({ id: "lcd-display", name: "Character LCD (16×2)", group: PER, prefix: "DS", tags: "lcd hd44780 display", title: "LCD 16×2", left: ["RS", "E", "D4", "D5", "D6", "D7"], top: ["VDD", "V0"], bottom: ["VSS"] });
lib.box({ id: "oled-display", name: "OLED display (I²C)", group: PER, prefix: "DS", tags: "oled ssd1306 display screen", title: "OLED", left: ["SDA", "SCL"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "tft-display", name: "TFT display (SPI)", group: PER, prefix: "DS", tags: "tft ili9341 display screen touch", title: "TFT", left: ["SCK", "MOSI", "CS", "DC", "RST", "BL"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "keypad", name: "Keypad (4×4 matrix)", group: PER, prefix: "S", tags: "keyboard matrix buttons", title: "KEYPAD", right: ["R1", "R2", "R3", "R4", "C1", "C2", "C3", "C4"] });
lib.box({ id: "relay-module", name: "Relay module", group: PER, prefix: "K", tags: "relay board switch", title: "RELAY", left: ["VCC", "GND", "IN"], right: ["COM", "NO", "NC"] });
lib.box({ id: "motor-driver", name: "Motor driver (H-bridge)", group: PER, prefix: "U", tags: "l298 drv8833 h bridge motor", title: "MOTOR DRV", left: ["IN1", "IN2", "IN3", "IN4", "ENA", "ENB"], right: ["OUT1", "OUT2", "OUT3", "OUT4"], top: ["VS", "VCC"], bottom: ["GND"] });
lib.box({ id: "stepper-driver", name: "Stepper motor driver", group: PER, prefix: "U", tags: "a4988 drv8825 stepper", title: "STEP DRV", left: ["STEP", "DIR", "~EN", "MS1", "MS2"], right: ["1A", "1B", "2A", "2B"], top: ["VMOT", "VDD"], bottom: ["GND"] });
lib.icon({ id: "servo", name: "Servo motor", group: PER, prefix: "M", tags: "rc servo pwm actuator", w: 64, h: 48, d: R(16, 8, 40, 32) + C(47, 24, 7) + L(47, 24, 53, 18) + L(0, 16, 16, 16) + L(0, 24, 16, 24) + L(0, 32, 16, 32), text: [{ x: 28, y: 27, t: "SERVO", s: 6 }], ports: [{ n: "PWM", x: 0, y: 16 }, { n: "V+", x: 0, y: 24 }, { n: "GND", x: 0, y: 32 }] });
lib.icon({ id: "stepper-motor", name: "Stepper motor", group: PER, prefix: "M", tags: "bipolar stepper actuator", w: 64, h: 64, d: C(32, 32, 20) + L(0, 16, 16, 16) + L(0, 48, 16, 48) + L(48, 16, 64, 16) + L(48, 48, 64, 48), text: [{ x: 32, y: 36, t: "M", s: 14 }, { x: 32, y: 48, t: "step", s: 7 }], ports: [{ n: "1A", x: 0, y: 16 }, { n: "1B", x: 0, y: 48 }, { n: "2A", x: 64, y: 16 }, { n: "2B", x: 64, y: 48 }] });
lib.box({ id: "sd-card", name: "SD card slot (SPI)", group: PER, prefix: "J", tags: "microsd storage", title: "SD", left: ["CS", "SCK", "MOSI", "MISO", "CD"], top: ["3V3"], bottom: ["GND"] });
lib.box({ id: "rtc", name: "Real-time clock", group: PER, prefix: "U", tags: "rtc ds3231 time calendar", title: "RTC", left: ["SDA", "SCL", "~INT"], right: ["X1", "X2", "VBAT"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "audio-codec", name: "Audio codec", group: PER, prefix: "U", tags: "i2s dac adc headphone", title: "CODEC", left: ["BCLK", "LRCLK", "DIN", "DOUT", "MCLK"], right: ["HP_L", "HP_R", "MIC_IN"] });
lib.box({ id: "led-driver", name: "LED driver", group: PER, prefix: "U", tags: "pwm led constant current ws2812", title: "LED DRV", left: ["SDA", "SCL", "~OE"], right: ["LED0", "LED1", "LED2", "LED3"] });
lib.icon({ id: "addressable-led", name: "Addressable RGB LED", group: PER, prefix: "D", tags: "neopixel ws2812 rgb", w: 64, h: 48, d: R(16, 4, 32, 40) + C(32, 24, 9) + L(0, 16, 16, 16) + L(0, 32, 16, 32) + L(48, 16, 64, 16) + L(48, 32, 64, 32), text: [{ x: 32, y: 26, t: "RGB", s: 5.5 }], ports: [{ n: "DIN", x: 0, y: 16 }, { n: "VDD", x: 0, y: 32 }, { n: "DOUT", x: 64, y: 16 }, { n: "GND", x: 64, y: 32 }] });

// ---------- architecture blocks (for block diagrams of embedded systems) ----------
const arch = (id: string, name: string, title: string, tags: string, w = 96, h = 48) =>
  lib.icon({ id, name, group: ARCH, prefix: "", tags: "block architecture " + tags, w, h, d: RR(0, 0, w, h, 6), text: [{ x: w / 2, y: h / 2 + 4, t: title, s: 11 }] });
arch("blk-cpu-core", "CPU core", "CPU core", "processor");
arch("blk-memory", "Memory", "Memory", "ram sram");
arch("blk-flash", "Flash", "Flash", "program storage nvm");
arch("blk-dma", "DMA controller", "DMA", "direct memory access");
arch("blk-interrupt", "Interrupt controller", "NVIC / IRQ", "interrupt nvic pic");
arch("blk-timer", "Timer / PWM", "Timer / PWM", "counter pwm");
arch("blk-watchdog", "Watchdog", "Watchdog", "wdt reset");
arch("blk-adc", "ADC peripheral", "ADC", "converter");
arch("blk-dac", "DAC peripheral", "DAC", "converter");
arch("blk-gpio", "GPIO", "GPIO", "pins io");
arch("blk-clock", "Clock & reset", "Clock / Reset", "rcc pll oscillator");
arch("blk-power", "Power management", "Power mgmt", "pmu regulator");
arch("blk-rtos", "RTOS / firmware", "RTOS", "firmware software scheduler");
arch("blk-bootloader", "Bootloader", "Bootloader", "firmware update");
arch("blk-app", "Application", "Application", "software firmware");
arch("blk-driver", "Driver", "Driver", "hal software");
lib.icon({ id: "blk-bus", name: "System bus (horizontal)", group: ARCH, prefix: "", tags: "bus ahb apb axi interconnect", w: 256, h: 32, d: P([0, 16, 16, 0, 16, 8, 240, 8, 240, 0, 256, 16, 240, 32, 240, 24, 16, 24, 16, 32], true), text: [{ x: 128, y: 20, t: "System bus", s: 10 }],
  ports: [{ n: "W", x: 0, y: 16 }, { n: "E", x: 256, y: 16 }, ...[32, 64, 96, 128, 160, 192, 224].flatMap((x, i) => [{ n: `T${i + 1}`, x, y: 8 }, { n: `B${i + 1}`, x, y: 24 }])] });
lib.icon({ id: "blk-bus-arrow", name: "Bus arrow (wide)", group: ARCH, prefix: "", tags: "data bus arrow", w: 96, h: 32, d: P([0, 10, 72, 10, 72, 2, 96, 16, 72, 30, 72, 22, 0, 22], true), ports: "lr" });
lib.icon({ id: "blk-firmware-stack", name: "Firmware stack", group: ARCH, prefix: "", tags: "layers software stack hal", w: 128, h: 96, d: R(0, 0, 128, 24) + R(0, 24, 128, 24) + R(0, 48, 128, 24) + R(0, 72, 128, 24),
  text: [{ x: 64, y: 16, t: "Application", s: 10 }, { x: 64, y: 40, t: "Middleware / RTOS", s: 10 }, { x: 64, y: 64, t: "HAL / drivers", s: 10 }, { x: 64, y: 88, t: "Hardware", s: 10 }] });
lib.icon({ id: "blk-sensor-node", name: "Sensor node", group: ARCH, prefix: "", tags: "iot node edge device", w: 96, h: 64, d: RR(0, 0, 96, 64, 8) + sine(24, 22, 48, 6) + arrowLine(30, 40, 66, 40), text: [{ x: 48, y: 58, t: "Sensor node", s: 9 }] });

export const EMBEDDED = lib.list;

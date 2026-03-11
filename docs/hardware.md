# Samansa 硬件与原厂固件结论

## 设备基础信息

- MCU: ESP32-S3 (QFN56), revision v0.2
- Flash: 16MB, 3.3V
- PSRAM: 8MB embedded, AP_3v3, OPI 模式
- Crystal: 40MHz
- MAC: `fc:01:2c:db:e3:78`
- USB 串口芯片: CH340
- 常用串口: `/dev/cu.usbserial-2110`

## 屏幕

- 形态: 单块 IPS 长条屏，不是多块数码管
- 逻辑画布: `960x360`
- 物理面板: `360x960`（竖屏），通过 rotation=1 旋转为 960x360 横屏
- 接口: 3-wire SPI（初始化） + RGB 并行（像素数据），RGB565
- 驱动 IC: **GC9503V**（Galaxy Core / 聚辰半导体）
  - 确认依据: 原厂 init blob 使用 `F0 55 AA 52 08 xx` 页选命令，以及 `6D/64-66/60-63/68-69/D1-D6` 等 GIP/gamma 寄存器，均为 GC9503V 特征
  - 参考: BuyDisplay 有售 "[6.2 inch 360x960 IPS TFT LCD Display](https://www.buydisplay.com/bar-type-6-2-inch-360x960-ips-tft-lcd-display-spi-rgb-interface)"，使用 GC9503V，与本设备规格完全匹配
  - Arduino_GFX 库内置 `gc9503v_type1_init_operations`，可作为对比参考
- 原厂固件使用库: Arduino_GFX
- 当前状态: 背光已可控，HTTP 推图链路正常，但屏幕仍黑，显示链路未完全打通

## 原厂固件来源

- 完整 dump: `/Users/yunfeng/ipstube_backup/firmware_full_8mb.bin`
- app0 提取后镜像: `/tmp/samansa_app0.bin`
- 编译信息:
  - ESP-IDF: `v4.4.7-dirty`
  - App version: `esp-idf: v4.4.7 38eeba213a`
  - Compile time: `2024-03-05 12:12:53`

## Flash 布局

从原始固件 dump 提取的分区表：

| 名称     | 类型 | 子类型 | 偏移     | 大小   |
|----------|------|--------|----------|--------|
| nvs      | data | nvs    | 0x009000 | 20KB   |
| otadata  | data | ota    | 0x00E000 | 8KB    |
| app0     | app  | ota_0  | 0x010000 | 3264KB |
| app1     | app  | ota_1  | 0x340000 | 3264KB |
| spiffs   | data | spiffs | 0x670000 | 9728KB |
| coredump | data | coredump | 0xFF0000 | 64KB |

说明：

- 原厂只在 `app0` 有有效固件，`app1` 基本为空。
- 文件系统实际按 LittleFS 使用，虽然分区 subtype 写的是 `spiffs`。

## 已确认的反解结果

### 显示栈

原厂固件里可以直接确认以下组件存在：

- `Arduino_ESP32RGBPanel`
- `Arduino_RGB_Display`
- `esp_lcd_new_rgb_panel`
- `esp_lcd_panel_reset`
- `esp_lcd_panel_init`

这说明原厂显示链路就是 Arduino_GFX + ESP-IDF `esp_lcd_rgb_panel`，不是完全私有驱动。

### 逻辑分辨率

- 从固件内提取出的完整 JPEG 资源至少有 3 张，尺寸都是 `960x360`
- 当前自定义固件 `/status` 也按 `960x360` 逻辑画布在运行

这基本可以确认原厂内容画布是 `960x360` 长方形，不是方屏。

### RGB 引脚与时序

以下参数通过反汇编原厂固件 `0x42008B38` 处的 display setup 函数确认（Xtensa objdump 全指令级验证），可信度 100%：

- `DE=18`
- `VSYNC=47`
- `HSYNC=21`
- `PCLK=17`
- `R0..R4 = 12,13,14,15,16`
- `G0..G5 = 6,7,8,9,10,11`
- `B0..B4 = 1,2,3,4,5`
- `HSYNC polarity/front/pulse/back = 1 / 20 / 8 / 20`
- `VSYNC polarity/front/pulse/back = 1 / 32 / 2 / 20`
- `PCLK_ACTIVE_NEG = 0`
- `prefer_speed = GFX_NOT_DEFINED`（运行时走 `_speed = 12000000`，即 12MHz pixel clock）
- `RGB_USE_BIG_ENDIAN = false`
- `de_idle_high = 0`
- `pclk_idle_high = 0`

### 面板初始化 SPI

以下参数通过反汇编确认（指令级验证），可信度 100%：

- `Arduino_SWSPI(dc=-1, cs=40, sck=39, mosi=38, miso=-1)`
- `CS=40`
- `SCK=39`
- `MOSI=38`
- `DC=-1`（3-wire 9-bit SPI 模式，DC 信号嵌入第 9 bit）
- `RST=46`（通过 Arduino_RGB_Display 构造函数传入）

当前工程已按这组参数接入自定义固件。

### 背光

通过反汇编确认（指令级验证），可信度 100%：

- `GPIO45`
- 通过 `LEDC` 驱动
- LEDC Channel = 1
- LEDC Frequency = 2000 Hz
- LEDC Resolution = 8 bits
- 初始值: duty = 0（启动时背光关闭，由应用层后续开启）
- `ledcAttachPin(45, 1)` 将 GPIO45 绑定到 LEDC channel 1

### 面板 init blob

原厂固件里存在一份自定义面板初始化命令流（通过反汇编确认）：

- init_operations 指针: `0x3C127724`（DROM 虚地址），实际文件偏移 `0x047724`
- `init_operations_len = 611` 字节（0x263，通过 MOVI 指令直接确认）
- 在完整固件中的偏移: `0x47724`
- 在 `app0` 中的偏移: `0x37724`

关键结论：

- 这不是库里现成的 `st7701_type1/type9`
- 指令风格更接近 `GC9503V` 家族，但不是库里那份原样表
- 末尾确认包含：
  - `0x11` Sleep Out
  - `delay 120ms`
  - `0x29` Display On
  - `delay 20ms`

这个 op stream 已提取到当前项目：

- `/Users/yunfeng/code/samansa/firmware/src/original_panel_init.h`

## 当前自定义固件状态

最新实验版固件已接入：

- 原厂 RGB 引脚
- 原厂 SPI init 引脚
- 原厂 timing
- 原厂自定义 panel init blob
- 背光 `GPIO45`

运行时已确认：

- WiFi 正常
- LittleFS 正常
- `/status` 正常
- `/files` 正常
- `/push` 返回 `OK`
- `display_ok = true`
- 屏幕背光有反应

但目前现象仍是：

- 屏幕黑屏
- 测试图和推送 JPEG 都不可见

这说明问题更可能还在这些方向之一：

- 面板还需要额外的电源或使能 GPIO
- 原厂除了 init blob 之外还有额外显示上电时序
- **原厂 init blob 缺少 0x3A (pixel format) 寄存器**：Arduino_GFX 的 `gc9503v_type1` 在 Sleep Out 前设置 `0x3A=0x66`（18-bit RGB666），但原厂 blob 未设置此寄存器。如果 GC9503V 默认值不是 RGB565，可能导致 RGB 数据解析错位
- **col_offset2 = 60**：原厂使用 `_fb_width = 420`（360 + 60），framebuffer 比可视区域宽 60 像素。如果自定义固件未设置此 offset，可能导致图像错位或 DMA 对齐问题

### 反汇编确认的完整 Arduino_RGB_Display 构造参数

以下为原厂 display setup 函数（虚地址 `0x42008B38`）反汇编后还原的完整构造调用：

```cpp
// SPI bus for panel init (3-wire 9-bit SPI)
Arduino_SWSPI *bus = new Arduino_SWSPI(
    -1 /* dc */, 40 /* cs */, 39 /* sck */, 38 /* mosi */, -1 /* miso */);

// RGB parallel panel
Arduino_ESP32RGBPanel *rgbpanel = new Arduino_ESP32RGBPanel(
    18 /* de */, 47 /* vsync */, 21 /* hsync */, 17 /* pclk */,
    12 /* r0 */, 13 /* r1 */, 14 /* r2 */, 15 /* r3 */, 16 /* r4 */,
    6 /* g0 */, 7 /* g1 */, 8 /* g2 */, 9 /* g3 */, 10 /* g4 */, 11 /* g5 */,
    1 /* b0 */, 2 /* b1 */, 3 /* b2 */, 4 /* b3 */, 5 /* b4 */,
    1 /* hsync_polarity */, 20 /* hsync_front_porch */, 8 /* hsync_pulse_width */, 20 /* hsync_back_porch */,
    1 /* vsync_polarity */, 32 /* vsync_front_porch */, 2 /* vsync_pulse_width */, 20 /* vsync_back_porch */,
    0 /* pclk_active_neg */, GFX_NOT_DEFINED /* prefer_speed => 12MHz */,
    false /* useBigEndian */, 0 /* de_idle_high */, 0 /* pclk_idle_high */);

// Display (360x960 portrait, rotation=1 for 960x360 landscape)
Arduino_RGB_Display *display = new Arduino_RGB_Display(
    360 /* w */, 960 /* h */, rgbpanel,
    1 /* rotation */, true /* auto_flush */,
    bus, 46 /* rst */,
    gc9503v_init_operations, 611 /* init_operations_len */,
    0 /* col_offset1 */, 0 /* row_offset1 */,
    60 /* col_offset2 */, 0 /* row_offset2 */);
```

framebuffer 实际尺寸: `420 x 960`（可视区域 360x960 + 右侧 60 列 padding）。

## 开发环境与刷机结论

### PlatformIO 环境

```ini
board = 4d_systems_esp32s3_gen4_r8n16
board_build.partitions = partitions.csv
```

原因：

- 这块 board 定义自带 16MB flash + OPI PSRAM
- 能正确初始化 8MB PSRAM

### 下载模式

- 按住 `M` 键进入下载模式
- CH340 的自动复位链路不稳定，`pio run -t upload` 常常无法自动拉进 bootloader

### PSRAM

必须使用 OPI 模式，否则会报：

```text
E (192) psram: PSRAM ID read error: 0x00ffffff, wrong PSRAM line mode
```

## 备份与参考文件

- 原始完整 dump: `/Users/yunfeng/ipstube_backup/firmware_full_8mb.bin`
- 原厂资源提取目录: `/Users/yunfeng/ipstube_backup/images`
- 当前显示配置: `/Users/yunfeng/code/samansa/firmware/src/config.h`
- 当前面板 init 表: `/Users/yunfeng/code/samansa/firmware/src/original_panel_init.h`
- 当前主程序: `/Users/yunfeng/code/samansa/firmware/src/main.cpp`

## 交接建议

下一位接手时，优先做这几件事：

1. ~~继续核实原厂是否真的是 `360x960 + rotation=1`，还是 `960x360 + rotation=0`。~~
   **已通过反汇编 100% 确认: `w=360, h=960, rotation=1, col_offset2=60`。**
2. 确保自定义固件使用 `col_offset2=60`，使 `_fb_width=420`。这可能是屏幕黑屏的原因之一。
3. 继续反查原厂启动阶段是否还有额外 `gpio_set_level()` / `ledc_channel_config()` 用于显示电源使能。
4. 必要时刷回原厂 `firmware_full_8mb.bin`，先确认硬件与屏幕本身是可工作的。
5. 不要再用 `GPIO38` 当背光脚，它已 100% 确认属于面板 SPI 初始化链路（MOSI）。

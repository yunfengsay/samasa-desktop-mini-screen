# 原厂固件反解交接记录

## 目标

从 `/Users/yunfeng/ipstube_backup/firmware_full_8mb.bin` 反推出原厂显示链路，避免继续盲猜屏参。

## 反解入口

### 固件镜像

- 完整 dump: `/Users/yunfeng/ipstube_backup/firmware_full_8mb.bin`
- app0: `/tmp/samansa_app0.bin`

### 镜像信息

`esptool image_info /tmp/samansa_app0.bin` 结果要点：

- Entry: `0x40376c74`
- DROM load: `0x3c0f0020`
- IROM load: `0x42000020`
- 原厂 app 编译于 `2024-03-05 12:12:53`

## 从 bin 里确认到的事实

### 1. 原厂在用 Arduino_GFX 的 RGB 路径

在 bin 里能直接搜到这些符号或源码路径字符串：

- `Arduino_ESP32RGBPanel.cpp`
- `uint16_t* Arduino_ESP32RGBPanel::getFrameBuffer(int16_t, int16_t)`
- `esp_lcd_new_rgb_panel`
- `esp_lcd_panel_reset`
- `esp_lcd_panel_init`

结论：

- 原厂就是 `Arduino_ESP32RGBPanel + Arduino_RGB_Display + esp_lcd_rgb_panel`

### 2. 内容画布是长方形

从固件里提取出的完整 JPEG 资源至少 3 张，尺寸都是：

- `960x360`

因此：

- 原厂 UI 内容是长方形画布
- 不是 480x480 一类方屏

### 3. 驱动 IC 确认: GC9503V

原厂 init blob 使用的命令模式与 GC9503V（Galaxy Core）完全匹配：

- 页选命令: `F0` + `55 AA 52 08 xx`（GC9503V EXTC Command Set Enable）
- GIP 寄存器: `6D`（32 字节 Gate-In-Panel 时序）
- Source 时序: `64/65/66`（各 16 字节）
- 扫描控制: `60/61/62/63`（各 8 字节）
- 电荷泵: `68/69`
- Gamma 表: `D1-D6`（各 52 字节，6 通道 gamma）

对比 Arduino_GFX 库内置的 `gc9503v_type1_init_operations`（文件路径: `.pio/libdeps/esp32s3/GFX Library for Arduino/src/display/Arduino_RGB_Display.h`），结构完全一致，仅寄存器值因面板而异。

**重要差异**: 库的 gc9503v_type1 在 Sleep Out 前包含 `0x3A=0x66`（18-bit pixel format），但原厂 blob **没有设置 0x3A**。GC9503V 的 0x3A 默认值需要查 datasheet 确认。

参考: [GC9503V Datasheet](https://www.buydisplay.com/download/ic/GC9503V.pdf)

### 4. 原厂面板 init 表已提取

提取位置：

- 完整固件偏移: `0x4771c`
- `app0` 偏移: `0x3771c`

结构：

- 整段为 Arduino_GFX `batchOperation` 格式的 op stream
- 以 `BEGIN_WRITE` (0x00) 开头
- 末尾: Sleep Out → DELAY 120ms → Display On → DELAY 20ms

说明：

- 之前一版自定义固件把这段表截断到了 `0x11`，少了 `0x29`
- 这会造成”背光亮但屏幕仍黑”
- 现在项目里的 `original_panel_init.h` 已补全

### 4. RGB 引脚组

从原厂对象参数区恢复出的高可信参数：

- `DE=18`
- `VSYNC=47`
- `HSYNC=21`
- `PCLK=17`
- `R0..R4 = 12,13,14,15,16`
- `G0..G5 = 6,7,8,9,10,11`
- `B0..B4 = 1,2,3,4,5`

### 5. RGB timing

高可信参数：

- HSync: `1 / 20 / 8 / 20`
- VSync: `1 / 32 / 2 / 20`
- `PCLK_ACTIVE_NEG = 0`
- `RGB_USE_BIG_ENDIAN = false`

### 6. SPI init 引脚

高可信参数：

- `CS=40`
- `SCK=39`
- `MOSI=38`
- `RST=46`

### 7. 背光

这是反解出的高可信推断，不是 100% 静态确认：

- 背光脚大概率是 `GPIO45`
- 用了 `LEDC`
- 大概率 active-low

实测：

- 改到 `GPIO45` 后背光可亮
- 把 `GPIO38` 当背光会误打到 SPI init 链路

## 当前工程里已经落地的内容

相关文件：

- `/Users/yunfeng/code/samansa/firmware/src/config.h`
- `/Users/yunfeng/code/samansa/firmware/src/original_panel_init.h`
- `/Users/yunfeng/code/samansa/firmware/src/main.cpp`

已落地内容：

- 原厂 RGB 引脚
- 原厂 timing
- 原厂 SPI init 引脚
- 原厂 panel init blob
- 背光切到 `GPIO45`

## 当前实际运行结果

已确认正常：

- WiFi
- LittleFS
- `/status`
- `/files`
- `/push`
- PSRAM
- 背光

仍未解决：

- 测试图不可见
- 推送 JPEG 不可见
- 屏幕持续黑屏

因此现在最可能的剩余问题是：

1. 物理分辨率/旋转仍判断错了
2. 还有一个额外显示使能脚没拉对
3. 原厂存在额外上电时序，不只是一份 SPI init blob

## 建议下一步

1. **尝试添加 0x3A 寄存器**：在 Sleep Out 前插入 `WRITE_C8_D8, 0x3A, 0x55`（RGB565）或 `0x66`（RGB666），看是否解决黑屏。
2. **尝试 Arduino_GFX 内置的 gc9503v_type1**：直接用库的 init 序列替代自定义 blob，排除 init 表差异。
3. 刷回原厂 `firmware_full_8mb.bin` 验证硬件与面板本身确实正常。
4. 继续核实 `Arduino_RGB_Display` 构造参数里的 `w/h/rotation`。
5. 检查像素时钟频率（当前 PANEL_PREFER_SPEED=-1 为自动，可能不匹配）。

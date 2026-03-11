#pragma once

// ============================================================
// WiFi Configuration
// ============================================================
#define WIFI_SSID "HOME"
#define WIFI_PASS "520826520826"
#define AP_SSID   "Samansa-Setup"
#define AP_PASS   "12345678"

// ============================================================
// Display Profile (reverse-engineered from original firmware)
// ============================================================
// Physical panel: 360x960 RGB, driven with rotation=1 → 960x360 logical canvas
// Framebuffer: 420x960 (360 + 60 col_offset2 padding on right)
#define DISPLAY_PROFILE_NAME "samansa_rect_960x360_revbin"
#define SCREEN_W 960
#define SCREEN_H 360
#define PANEL_W  360
#define PANEL_H  960
#define SCREEN_ROTATION 1

// Column/row offsets for framebuffer sizing (from original firmware disassembly)
#define PANEL_COL_OFFSET1 0
#define PANEL_ROW_OFFSET1 0
#define PANEL_COL_OFFSET2 60
#define PANEL_ROW_OFFSET2 0

// ============================================================
// RGB Panel Pin Configuration
// Based on the known working baseline used in this project
// ============================================================

// Control pins
#define PIN_DE    18
#define PIN_VSYNC 47
#define PIN_HSYNC 21
#define PIN_PCLK  17

// Red (5 bits, R3-R7 of RGB565)
#define PIN_R0    12
#define PIN_R1    13
#define PIN_R2    14
#define PIN_R3    15
#define PIN_R4    16

// Green (6 bits, G2-G7 of RGB565)
#define PIN_G0    6
#define PIN_G1    7
#define PIN_G2    8
#define PIN_G3    9
#define PIN_G4    10
#define PIN_G5    11

// Blue (5 bits, B3-B7 of RGB565)
#define PIN_B0    1
#define PIN_B1    2
#define PIN_B2    3
#define PIN_B3    4
#define PIN_B4    5

// Inferred from original startup sequence: LEDC channel 1 attached to GPIO45, duty=0.
#define PIN_BL    45

// ============================================================
// SPI for panel init (recovered from original firmware)
// ============================================================
#define PIN_SPI_CLK  39
#define PIN_SPI_MOSI 38
#define PIN_SPI_CS   40
#define PIN_RST      46

// ============================================================
// RGB Timing Parameters
// ============================================================
#define HSYNC_POLARITY    1
#define HSYNC_FRONT_PORCH 20
#define HSYNC_PULSE_WIDTH 8
#define HSYNC_BACK_PORCH  20

#define VSYNC_POLARITY    1
#define VSYNC_FRONT_PORCH 32
#define VSYNC_PULSE_WIDTH 2
#define VSYNC_BACK_PORCH  20

// Pixel clock: -1 = library default (12MHz on OPI PSRAM, 6MHz on quad)
#define PANEL_PREFER_SPEED -1
#define PCLK_ACTIVE_NEG   0
#define RGB_USE_BIG_ENDIAN false

// Panel SPI init: must be true for display to work
#define USE_PANEL_SPI_INIT true

// false = use our original firmware init blob, true = use library gc9503v_type1
#define USE_LIBRARY_GC9503V_INIT false

// ============================================================
// Web Server
// ============================================================
#define HTTP_PORT 80

// ============================================================
// JPEG decode buffer
// ============================================================
// Raw RGB565 frame = 960*360*2 = 691200 bytes; round up for safety
#define PUSH_BUF_SIZE (700 * 1024)

// ============================================================
// Slideshow defaults
// ============================================================
#define SLIDESHOW_DEFAULT_INTERVAL_MS 5000    // 5 seconds per image
#define SLIDESHOW_PUSH_TIMEOUT_MS     30000   // Return to slideshow after 30s no push
#define SLIDESHOW_MAX_IMAGES          64      // Max images in slideshow config

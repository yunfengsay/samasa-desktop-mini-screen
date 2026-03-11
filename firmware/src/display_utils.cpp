#include "display_utils.h"

#if USE_LIBRARY_GC9503V_INIT
// Use Arduino_GFX built-in gc9503v_type1 init sequence
#else
#include "original_panel_init.h"
#endif

// ============================================================
// Display hardware instances
// ============================================================
static Arduino_DataBus *spiBus = new Arduino_SWSPI(
    GFX_NOT_DEFINED /* DC */, PIN_SPI_CS,
    PIN_SPI_CLK, PIN_SPI_MOSI, GFX_NOT_DEFINED /* MISO */);

static Arduino_ESP32RGBPanel *rgbPanel = new Arduino_ESP32RGBPanel(
    PIN_DE, PIN_VSYNC, PIN_HSYNC, PIN_PCLK,
    PIN_R0, PIN_R1, PIN_R2, PIN_R3, PIN_R4,
    PIN_G0, PIN_G1, PIN_G2, PIN_G3, PIN_G4, PIN_G5,
    PIN_B0, PIN_B1, PIN_B2, PIN_B3, PIN_B4,
    HSYNC_POLARITY, HSYNC_FRONT_PORCH, HSYNC_PULSE_WIDTH, HSYNC_BACK_PORCH,
    VSYNC_POLARITY, VSYNC_FRONT_PORCH, VSYNC_PULSE_WIDTH, VSYNC_BACK_PORCH,
    PCLK_ACTIVE_NEG, PANEL_PREFER_SPEED, RGB_USE_BIG_ENDIAN
);

#if USE_PANEL_SPI_INIT
  #if USE_LIBRARY_GC9503V_INIT
    SamansaDisplay *gfx = new SamansaDisplay(
        PANEL_W, PANEL_H, rgbPanel, SCREEN_ROTATION, true,
        spiBus, PIN_RST,
        gc9503v_type1_init_operations, sizeof(gc9503v_type1_init_operations),
        PANEL_COL_OFFSET1, PANEL_ROW_OFFSET1, PANEL_COL_OFFSET2, PANEL_ROW_OFFSET2);
  #else
    SamansaDisplay *gfx = new SamansaDisplay(
        PANEL_W, PANEL_H, rgbPanel, SCREEN_ROTATION, true,
        spiBus, PIN_RST,
        samansa_panel_init_operations, sizeof(samansa_panel_init_operations),
        PANEL_COL_OFFSET1, PANEL_ROW_OFFSET1, PANEL_COL_OFFSET2, PANEL_ROW_OFFSET2);
  #endif
#else
SamansaDisplay *gfx = new SamansaDisplay(
    PANEL_W, PANEL_H, rgbPanel, SCREEN_ROTATION, true,
    NULL, GFX_NOT_DEFINED, NULL, GFX_NOT_DEFINED,
    PANEL_COL_OFFSET1, PANEL_ROW_OFFSET1, PANEL_COL_OFFSET2, PANEL_ROW_OFFSET2);
#endif

JPEGDEC jpeg;
uint8_t *jpegBuf = nullptr;
bool displayOK = false;

// ============================================================
// Backlight: LEDC PWM (channel 1, 2000Hz, 8-bit)
// ============================================================
#define BL_LEDC_CHANNEL 1
#define BL_LEDC_FREQ    2000
#define BL_LEDC_BITS    8

void setupBacklight() {
    ledcSetup(BL_LEDC_CHANNEL, BL_LEDC_FREQ, BL_LEDC_BITS);
    ledcAttachPin(PIN_BL, BL_LEDC_CHANNEL);
    ledcWrite(BL_LEDC_CHANNEL, 0);
    Serial.printf("[BL] LEDC ch%d on GPIO%d, %dHz, duty=0\n", BL_LEDC_CHANNEL, PIN_BL, BL_LEDC_FREQ);
}

void setBacklightBrightness(uint8_t percent) {
    uint32_t duty = (percent * 255) / 100;
    ledcWrite(BL_LEDC_CHANNEL, duty);
}

// ============================================================
// Framebuffer helpers
// ============================================================
void flushFramebuffer() {
    uint16_t *fb = gfx->getFramebuffer();
    if (fb) {
        int16_t fbW = gfx->getFbWidth();
        Cache_WriteBack_Addr((uint32_t)fb, fbW * PANEL_H * 2);
    }
}

void fbFillScreen(uint16_t color) {
    uint16_t *fb = gfx->getFramebuffer();
    if (!fb) return;
    int16_t fbW = gfx->getFbWidth();
    int16_t fbMaxX = gfx->getFbMaxX();
    for (int16_t y = 0; y < SCREEN_H; y++) {
        for (int16_t x = 0; x < SCREEN_W; x++) {
            fbSetPixel(fb, fbW, fbMaxX, x, y, color);
        }
    }
    flushFramebuffer();
}

void fbFillRect(int16_t rx, int16_t ry, int16_t rw, int16_t rh, uint16_t color) {
    uint16_t *fb = gfx->getFramebuffer();
    if (!fb) return;
    int16_t fbW = gfx->getFbWidth();
    int16_t fbMaxX = gfx->getFbMaxX();
    for (int16_t y = ry; y < ry + rh && y < SCREEN_H; y++) {
        for (int16_t x = rx; x < rx + rw && x < SCREEN_W; x++) {
            fbSetPixel(fb, fbW, fbMaxX, x, y, color);
        }
    }
}

void fbDrawLine(int16_t x0, int16_t y0, int16_t x1, int16_t y1, uint16_t color) {
    uint16_t *fb = gfx->getFramebuffer();
    if (!fb) return;
    int16_t fbW = gfx->getFbWidth();
    int16_t fbMaxX = gfx->getFbMaxX();
    int16_t dx = abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    int16_t dy = -abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    int16_t err = dx + dy;
    while (true) {
        if (x0 >= 0 && x0 < SCREEN_W && y0 >= 0 && y0 < SCREEN_H)
            fbSetPixel(fb, fbW, fbMaxX, x0, y0, color);
        if (x0 == x1 && y0 == y1) break;
        int16_t e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
    }
}

void drawTestPattern() {
    int w = SCREEN_W, h = SCREEN_H;
    int halfW = w / 2, halfH = h / 2;
    fbFillRect(0, 0, halfW, halfH, RED);
    fbFillRect(halfW, 0, w - halfW, halfH, GREEN);
    fbFillRect(0, halfH, halfW, h - halfH, BLUE);
    fbFillRect(halfW, halfH, w - halfW, h - halfH, WHITE);
    fbFillRect(0, 0, w, 1, YELLOW);
    fbFillRect(0, h - 1, w, 1, YELLOW);
    fbFillRect(0, 0, 1, h, YELLOW);
    fbFillRect(w - 1, 0, 1, h, YELLOW);
    fbDrawLine(0, 0, w - 1, h - 1, BLACK);
    fbDrawLine(w - 1, 0, 0, h - 1, BLACK);
    flushFramebuffer();
}

// ============================================================
// JPEG decode + display
// ============================================================
int jpegDrawCallback(JPEGDRAW *pDraw) {
    if (!displayOK) return 0;
    uint16_t *fb = gfx->getFramebuffer();
    if (!fb) return 0;
    int16_t fbW = gfx->getFbWidth();
    int16_t fbMaxX = gfx->getFbMaxX();
    uint16_t *pixels = pDraw->pPixels;
    int16_t sx = pDraw->x, sy = pDraw->y;
    int16_t bw = pDraw->iWidth, bh = pDraw->iHeight;
    for (int16_t j = 0; j < bh; j++) {
        int16_t py = sy + j;
        if (py < 0 || py >= SCREEN_H) { pixels += bw; continue; }
        for (int16_t i = 0; i < bw; i++) {
            int16_t px = sx + i;
            if (px >= 0 && px < SCREEN_W) {
                fb[(int32_t)px * fbW + (fbMaxX - py)] = *pixels;
            }
            pixels++;
        }
    }
    return 1;
}

bool decodeAndDisplay(uint8_t *data, size_t len) {
    if (!displayOK) return false;
    if (jpeg.openRAM(data, len, jpegDrawCallback)) {
        Serial.printf("[JPEG] %dx%d decode...\n", jpeg.getWidth(), jpeg.getHeight());
        int result = jpeg.decode(0, 0, 0);
        jpeg.close();
        if (result == 1) {
            flushFramebuffer();
            return true;
        }
    }
    Serial.println("[JPEG] Failed to open");
    return false;
}

bool blitRawRGB565(uint8_t *data, size_t len) {
    if (!displayOK) return false;
    size_t expected = (size_t)SCREEN_W * SCREEN_H * 2;
    if (len != expected) {
        Serial.printf("[RAW] size mismatch: %u != %u\n", (unsigned)len, (unsigned)expected);
        return false;
    }
    uint16_t *fb = gfx->getFramebuffer();
    if (!fb) return false;
    int16_t fbW = gfx->getFbWidth();
    int16_t fbMaxX = gfx->getFbMaxX();
    uint16_t *src = (uint16_t *)data;
    for (int16_t y = 0; y < SCREEN_H; y++) {
        for (int16_t x = 0; x < SCREEN_W; x++) {
            fb[(int32_t)x * fbW + (fbMaxX - y)] = *src++;
        }
    }
    flushFramebuffer();
    return true;
}

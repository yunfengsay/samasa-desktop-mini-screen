#pragma once

#include <Arduino.h>
#include <Arduino_GFX_Library.h>
#include <JPEGDEC.h>
#include "config.h"

// ============================================================
// SamansaDisplay — Subclass to expose framebuffer pointer
// ============================================================
// Arduino_GFX's gfx_draw_bitmap_to_framebuffer_rotate_1 has a bug
// (uses wrong stride for non-square framebuffers), so we bypass it.
class SamansaDisplay : public Arduino_RGB_Display {
public:
    using Arduino_RGB_Display::Arduino_RGB_Display;
    uint16_t *getFramebuffer() { return _framebuffer; }
    int16_t getFbWidth() { return _fb_width; }
    int16_t getFbMaxX() { return _fb_max_x; }
};

// ============================================================
// Global display state (defined in display_utils.cpp)
// ============================================================
extern SamansaDisplay *gfx;
extern JPEGDEC jpeg;
extern uint8_t *jpegBuf;
extern bool displayOK;

// ============================================================
// Backlight
// ============================================================
void setupBacklight();
void setBacklightBrightness(uint8_t percent);

// ============================================================
// Direct framebuffer helpers (bypass Arduino_GFX rotation/offset bugs)
// Rotation=1: logical (x,y) -> fb[x * fbW + (fbMaxX - y)]
// ============================================================
inline void fbSetPixel(uint16_t *fb, int16_t fbW, int16_t fbMaxX,
                       int16_t x, int16_t y, uint16_t color) {
    fb[(int32_t)x * fbW + (fbMaxX - y)] = color;
}

void flushFramebuffer();
void fbFillScreen(uint16_t color);
void fbFillRect(int16_t rx, int16_t ry, int16_t rw, int16_t rh, uint16_t color);
void fbDrawLine(int16_t x0, int16_t y0, int16_t x1, int16_t y1, uint16_t color);
void drawTestPattern();

// ============================================================
// JPEG / Raw display
// ============================================================
int jpegDrawCallback(JPEGDRAW *pDraw);
bool decodeAndDisplay(uint8_t *data, size_t len);
bool blitRawRGB565(uint8_t *data, size_t len);

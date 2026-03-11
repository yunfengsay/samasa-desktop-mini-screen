/*
 * Samansa M2 — Slideshow + Admin Web UI
 *
 * Display, JPEG decode, framebuffer helpers → display_utils.h/.cpp
 * HTTP API handlers, CORS                  → api_handlers.h/.cpp
 * Slideshow engine, config, state machine  → slideshow.h/.cpp
 */

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <LittleFS.h>

#include "config.h"
#include "display_utils.h"
#include "api_handlers.h"
#include "slideshow.h"

WebServer server(HTTP_PORT);

// ============================================================
// Setup
// ============================================================
void setup() {
    Serial.begin(115200);
    delay(1000);
    Serial.println("\n\n=== Samansa M2 (Slideshow + Admin) ===");

    // ---- Backlight ----
    setupBacklight();

    // ---- Display ----
    Serial.println("[GFX] Init RGB panel...");
    if (!gfx->begin()) {
        Serial.println("[GFX] FAILED!");
        displayOK = false;
    } else {
        displayOK = true;
        Serial.printf("[GFX] OK profile=%s logical=%dx%d panel=%dx%d rotation=%d\n",
                      DISPLAY_PROFILE_NAME, gfx->width(), gfx->height(), PANEL_W, PANEL_H, SCREEN_ROTATION);
        drawTestPattern();
        setBacklightBrightness(100);
        Serial.println("[BL] Backlight ON");
    }

    // ---- JPEG buffer ----
    jpegBuf = (uint8_t *)ps_malloc(PUSH_BUF_SIZE);
    if (!jpegBuf) {
        jpegBuf = (uint8_t *)malloc(PUSH_BUF_SIZE);
    }
    Serial.printf("[MEM] Heap=%u PSRAM=%u/%u jpegBuf=%s\n",
                  ESP.getFreeHeap(), ESP.getFreePsram(), ESP.getPsramSize(),
                  jpegBuf ? "OK" : "FAIL");

    // ---- LittleFS ----
    if (!LittleFS.begin(true)) {
        Serial.println("[FS] FAILED!");
    } else {
        Serial.printf("[FS] Total=%u Used=%u Free=%u\n",
                      LittleFS.totalBytes(), LittleFS.usedBytes(),
                      LittleFS.totalBytes() - LittleFS.usedBytes());
    }

    // ---- WiFi ----
    Serial.printf("[WiFi] Connecting to %s...\n", WIFI_SSID);
    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASS);
    int tries = 0;
    while (WiFi.status() != WL_CONNECTED && tries < 20) {
        delay(500);
        Serial.print(".");
        tries++;
    }
    if (WiFi.status() == WL_CONNECTED) {
        Serial.printf("\n[WiFi] IP: %s\n", WiFi.localIP().toString().c_str());
    } else {
        Serial.println("\n[WiFi] STA failed -> AP mode");
        WiFi.mode(WIFI_AP);
        WiFi.softAP(AP_SSID, AP_PASS);
        Serial.printf("[WiFi] AP: %s IP: %s\n", AP_SSID, WiFi.softAPIP().toString().c_str());
    }

    // ---- Web Server ----
    setupApiRoutes(server);
    server.begin();
    Serial.printf("[HTTP] Port %d\n", HTTP_PORT);

    // ---- Slideshow ----
    if (displayOK && jpegBuf) {
        slideshow.begin();
    }

    Serial.println("\n=== Ready! ===\n");
}

// ============================================================
// Loop
// ============================================================
void loop() {
    server.handleClient();
    slideshow.tick();

    static unsigned long lastPrint = 0;
    if (millis() - lastPrint > 5000) {
        lastPrint = millis();
        Serial.printf("[ALIVE] %lus heap=%u ip=%s mode=%s\n",
                      millis() / 1000, ESP.getFreeHeap(),
                      WiFi.localIP().toString().c_str(),
                      deviceModeStr(slideshow.getMode()));
    }
}

#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <LittleFS.h>
#include "config.h"

// ============================================================
// Device mode state machine
// ============================================================
enum DeviceMode {
    MODE_IDLE,       // No images, waiting
    MODE_SLIDESHOW,  // Auto-cycling through images
    MODE_PUSH,       // Receiving push stream from PC
    MODE_STOPPED     // Slideshow paused, showing current image
};

const char* deviceModeStr(DeviceMode m);

// ============================================================
// Slideshow image entry
// ============================================================
struct SlideshowImage {
    String filename;
    uint32_t interval_ms;
    int order;
};

// ============================================================
// Slideshow engine
// ============================================================
class SlideshowEngine {
public:
    void begin();

    // Mode management
    DeviceMode getMode() const { return _mode; }
    void setMode(DeviceMode m) { _mode = m; }

    // Push mode: called when /push receives data
    void onPushReceived();

    // Slideshow control
    void start(int index = -1);  // -1 = resume from current
    void stop();
    void next();
    void prev();

    // Tick — call from loop()
    void tick();

    // Config
    bool loadConfig();
    bool saveConfig();
    void scanAndBuildConfig();  // Scan LittleFS for images, build default config

    // Accessors
    int getCurrentIndex() const { return _currentIndex; }
    const String& getCurrentFilename() const;
    int getImageCount() const { return _imageCount; }
    uint32_t getDefaultInterval() const { return _defaultInterval; }
    uint32_t getPushTimeout() const { return _pushTimeout; }
    const SlideshowImage* getImages() const { return _images; }

    // Config update from API
    void setDefaultInterval(uint32_t ms) { _defaultInterval = ms; }
    void setPushTimeout(uint32_t ms) { _pushTimeout = ms; }
    void setImages(SlideshowImage *imgs, int count);
    void setImageInterval(int index, uint32_t ms);
    void removeImage(const String &filename);  // Remove image by name + save config

    // Populate JSON status
    void toJson(JsonDocument &doc);

private:
    bool displayFile(const String &filename);

    DeviceMode _mode = MODE_IDLE;
    SlideshowImage _images[SLIDESHOW_MAX_IMAGES];
    int _imageCount = 0;
    int _currentIndex = 0;
    uint32_t _defaultInterval = SLIDESHOW_DEFAULT_INTERVAL_MS;
    uint32_t _pushTimeout = SLIDESHOW_PUSH_TIMEOUT_MS;

    unsigned long _lastSwitch = 0;
    unsigned long _lastPush = 0;
};

extern SlideshowEngine slideshow;

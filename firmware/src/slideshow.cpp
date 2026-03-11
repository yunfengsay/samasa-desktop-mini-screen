#include "slideshow.h"
#include "display_utils.h"

SlideshowEngine slideshow;

const char* deviceModeStr(DeviceMode m) {
    switch (m) {
        case MODE_IDLE:      return "idle";
        case MODE_SLIDESHOW: return "slideshow";
        case MODE_PUSH:      return "push";
        case MODE_STOPPED:   return "stopped";
        default:             return "unknown";
    }
}

// ============================================================
// Begin — load config or scan for images
// ============================================================
void SlideshowEngine::begin() {
    if (!loadConfig()) {
        Serial.println("[SS] No config, scanning for images...");
        scanAndBuildConfig();
        if (_imageCount > 0) {
            saveConfig();
        }
    }
    if (_imageCount > 0) {
        Serial.printf("[SS] %d images loaded, starting slideshow\n", _imageCount);
        start(0);
    } else {
        Serial.println("[SS] No images found, idle mode");
        _mode = MODE_IDLE;
    }
}

// ============================================================
// Push mode management
// ============================================================
void SlideshowEngine::onPushReceived() {
    _mode = MODE_PUSH;
    _lastPush = millis();
}

// ============================================================
// Slideshow control
// ============================================================
void SlideshowEngine::start(int index) {
    if (_imageCount == 0) {
        _mode = MODE_IDLE;
        return;
    }
    if (index >= 0 && index < _imageCount) {
        _currentIndex = index;
    }
    _mode = MODE_SLIDESHOW;
    _lastSwitch = millis();
    displayFile(_images[_currentIndex].filename);
    Serial.printf("[SS] Start at index %d: %s\n", _currentIndex, _images[_currentIndex].filename.c_str());
}

void SlideshowEngine::stop() {
    if (_mode == MODE_SLIDESHOW) {
        _mode = MODE_STOPPED;
        Serial.println("[SS] Stopped");
    }
}

void SlideshowEngine::next() {
    if (_imageCount == 0) return;
    _currentIndex = (_currentIndex + 1) % _imageCount;
    displayFile(_images[_currentIndex].filename);
    _lastSwitch = millis();
    if (_mode != MODE_SLIDESHOW) _mode = MODE_STOPPED;
    Serial.printf("[SS] Next -> %d: %s\n", _currentIndex, _images[_currentIndex].filename.c_str());
}

void SlideshowEngine::prev() {
    if (_imageCount == 0) return;
    _currentIndex = (_currentIndex - 1 + _imageCount) % _imageCount;
    displayFile(_images[_currentIndex].filename);
    _lastSwitch = millis();
    if (_mode != MODE_SLIDESHOW) _mode = MODE_STOPPED;
    Serial.printf("[SS] Prev -> %d: %s\n", _currentIndex, _images[_currentIndex].filename.c_str());
}

// ============================================================
// Tick — call from loop()
// ============================================================
void SlideshowEngine::tick() {
    unsigned long now = millis();

    // Push timeout: return to slideshow if no push for a while
    if (_mode == MODE_PUSH) {
        if (now - _lastPush > _pushTimeout && _imageCount > 0) {
            Serial.println("[SS] Push timeout, resuming slideshow");
            start(_currentIndex);
        }
        return;
    }

    // Auto-advance in slideshow mode
    if (_mode == MODE_SLIDESHOW && _imageCount > 0) {
        uint32_t interval = _images[_currentIndex].interval_ms;
        if (interval == 0) interval = _defaultInterval;
        if (now - _lastSwitch >= interval) {
            _currentIndex = (_currentIndex + 1) % _imageCount;
            displayFile(_images[_currentIndex].filename);
            _lastSwitch = now;
        }
    }
}

// ============================================================
// Display a file from LittleFS
// ============================================================
bool SlideshowEngine::displayFile(const String &filename) {
    String path = filename.startsWith("/") ? filename : "/" + filename;
    File f = LittleFS.open(path, "r");
    if (!f) {
        Serial.printf("[SS] File not found: %s\n", path.c_str());
        return false;
    }
    size_t len = f.size();
    if (len > PUSH_BUF_SIZE) {
        Serial.printf("[SS] File too large: %u > %u\n", (unsigned)len, (unsigned)PUSH_BUF_SIZE);
        f.close();
        return false;
    }
    size_t rd = f.read(jpegBuf, len);
    f.close();
    if (rd != len) {
        Serial.printf("[SS] Read error: %u != %u\n", (unsigned)rd, (unsigned)len);
        return false;
    }
    return decodeAndDisplay(jpegBuf, len);
}

// ============================================================
// Config persistence — /slideshow.json
// ============================================================
bool SlideshowEngine::loadConfig() {
    File f = LittleFS.open("/slideshow.json", "r");
    if (!f) return false;

    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, f);
    f.close();
    if (err) {
        Serial.printf("[SS] JSON parse error: %s\n", err.c_str());
        return false;
    }

    _defaultInterval = doc["default_interval_ms"] | SLIDESHOW_DEFAULT_INTERVAL_MS;
    _pushTimeout = doc["push_timeout_ms"] | SLIDESHOW_PUSH_TIMEOUT_MS;

    JsonArray arr = doc["images"].as<JsonArray>();
    _imageCount = 0;
    for (JsonObject img : arr) {
        if (_imageCount >= SLIDESHOW_MAX_IMAGES) break;
        _images[_imageCount].filename = img["filename"].as<String>();
        _images[_imageCount].interval_ms = img["interval_ms"] | 0;
        _images[_imageCount].order = img["order"] | _imageCount;
        _imageCount++;
    }

    // Sort by order
    for (int i = 0; i < _imageCount - 1; i++) {
        for (int j = i + 1; j < _imageCount; j++) {
            if (_images[j].order < _images[i].order) {
                SlideshowImage tmp = _images[i];
                _images[i] = _images[j];
                _images[j] = tmp;
            }
        }
    }

    // Verify files exist, remove missing
    int valid = 0;
    for (int i = 0; i < _imageCount; i++) {
        String path = _images[i].filename.startsWith("/") ? _images[i].filename : "/" + _images[i].filename;
        if (LittleFS.exists(path)) {
            if (valid != i) _images[valid] = _images[i];
            _images[valid].order = valid;
            valid++;
        } else {
            Serial.printf("[SS] Missing file, removing: %s\n", _images[i].filename.c_str());
        }
    }
    _imageCount = valid;

    Serial.printf("[SS] Config loaded: %d images, interval=%ums, push_timeout=%ums\n",
                  _imageCount, _defaultInterval, _pushTimeout);
    return true;
}

bool SlideshowEngine::saveConfig() {
    JsonDocument doc;
    doc["default_interval_ms"] = _defaultInterval;
    doc["push_timeout_ms"] = _pushTimeout;
    JsonArray arr = doc["images"].to<JsonArray>();
    for (int i = 0; i < _imageCount; i++) {
        JsonObject img = arr.add<JsonObject>();
        img["filename"] = _images[i].filename;
        img["interval_ms"] = _images[i].interval_ms;
        img["order"] = i;
    }

    File f = LittleFS.open("/slideshow.json", "w");
    if (!f) {
        Serial.println("[SS] Failed to write config");
        return false;
    }
    serializeJson(doc, f);
    f.close();
    Serial.printf("[SS] Config saved: %d images\n", _imageCount);
    return true;
}

// ============================================================
// Scan LittleFS for JPEG files
// ============================================================
void SlideshowEngine::scanAndBuildConfig() {
    _imageCount = 0;
    File root = LittleFS.open("/");
    File f = root.openNextFile();
    while (f && _imageCount < SLIDESHOW_MAX_IMAGES) {
        String name = f.name();
        String lower = name;
        lower.toLowerCase();
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
            _images[_imageCount].filename = name;
            _images[_imageCount].interval_ms = 0;  // Use default
            _images[_imageCount].order = _imageCount;
            _imageCount++;
            Serial.printf("[SS] Found: %s (%u bytes)\n", name.c_str(), f.size());
        }
        f = root.openNextFile();
    }
    Serial.printf("[SS] Scan complete: %d images\n", _imageCount);
}

// ============================================================
// Config update helpers
// ============================================================
void SlideshowEngine::setImages(SlideshowImage *imgs, int count) {
    _imageCount = min(count, (int)SLIDESHOW_MAX_IMAGES);
    for (int i = 0; i < _imageCount; i++) {
        _images[i] = imgs[i];
        _images[i].order = i;
    }
}

void SlideshowEngine::removeImage(const String &filename) {
    String target = filename;
    if (target.startsWith("/")) target = target.substring(1);
    int found = -1;
    for (int i = 0; i < _imageCount; i++) {
        String img = _images[i].filename;
        if (img.startsWith("/")) img = img.substring(1);
        if (img == target) { found = i; break; }
    }
    if (found < 0) return;
    // Shift remaining images
    for (int i = found; i < _imageCount - 1; i++) {
        _images[i] = _images[i + 1];
        _images[i].order = i;
    }
    _imageCount--;
    // Fix current index
    if (_currentIndex >= _imageCount) _currentIndex = _imageCount > 0 ? 0 : 0;
    if (_imageCount == 0) _mode = MODE_IDLE;
    saveConfig();
    Serial.printf("[SS] Removed '%s', %d images remain\n", filename.c_str(), _imageCount);
}

void SlideshowEngine::setImageInterval(int index, uint32_t ms) {
    if (index >= 0 && index < _imageCount) {
        _images[index].interval_ms = ms;
    }
}

const String& SlideshowEngine::getCurrentFilename() const {
    static String empty = "";
    if (_imageCount == 0 || _currentIndex < 0 || _currentIndex >= _imageCount)
        return empty;
    return _images[_currentIndex].filename;
}

// ============================================================
// JSON status
// ============================================================
void SlideshowEngine::toJson(JsonDocument &doc) {
    doc["mode"] = deviceModeStr(_mode);
    doc["current_index"] = _currentIndex;
    doc["current_file"] = getCurrentFilename();
    doc["image_count"] = _imageCount;
    doc["default_interval_ms"] = _defaultInterval;
    doc["push_timeout_ms"] = _pushTimeout;

    JsonArray arr = doc["images"].to<JsonArray>();
    for (int i = 0; i < _imageCount; i++) {
        JsonObject img = arr.add<JsonObject>();
        img["filename"] = _images[i].filename;
        img["interval_ms"] = _images[i].interval_ms;
        img["order"] = i;
    }
}

#include "api_handlers.h"
#include "display_utils.h"
#include "slideshow.h"
#include "config.h"
#include <ArduinoJson.h>
#include <LittleFS.h>
#include <WiFi.h>

// ============================================================
// CORS
// ============================================================
void addCorsHeaders(WebServer &server) {
    server.sendHeader("Access-Control-Allow-Origin", "*");
    server.sendHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

static void sendCorsJson(WebServer &server, int code, const String &json) {
    addCorsHeaders(server);
    server.send(code, "application/json", json);
}

static void sendCorsText(WebServer &server, int code, const String &text) {
    addCorsHeaders(server);
    server.send(code, "text/plain", text);
}

// ============================================================
// Push upload state (shared between upload callback and completion)
// ============================================================
static size_t pushBytes = 0;
static bool pushDecodeOk = false;

// ============================================================
// GET /status
// ============================================================
static void handleStatus(WebServer &server) {
    JsonDocument doc;
    doc["heap_free"] = ESP.getFreeHeap();
    doc["psram_free"] = ESP.getFreePsram();
    doc["psram_total"] = ESP.getPsramSize();
    doc["chip_model"] = ESP.getChipModel();
    doc["flash_size"] = ESP.getFlashChipSize();
    doc["display_ok"] = displayOK;
    doc["display_profile"] = DISPLAY_PROFILE_NAME;
    doc["display_ic"] = "GC9503V";
    doc["screen_w"] = displayOK ? gfx->width() : SCREEN_W;
    doc["screen_h"] = displayOK ? gfx->height() : SCREEN_H;
    doc["screen_rotation"] = SCREEN_ROTATION;
    doc["panel_w"] = PANEL_W;
    doc["panel_h"] = PANEL_H;
    doc["pixel_format"] = "default (no 0x3A override)";
    doc["pclk_hz"] = PANEL_PREFER_SPEED;
    doc["spi_init"] = USE_PANEL_SPI_INIT;
    doc["lib_gc9503v"] = USE_LIBRARY_GC9503V_INIT;
    doc["fs_total"] = LittleFS.totalBytes();
    doc["fs_used"] = LittleFS.usedBytes();
    doc["fs_free"] = LittleFS.totalBytes() - LittleFS.usedBytes();
    doc["wifi_ip"] = WiFi.localIP().toString();
    doc["wifi_rssi"] = WiFi.RSSI();
    doc["uptime_ms"] = millis();

    // M2: add slideshow state
    doc["mode"] = deviceModeStr(slideshow.getMode());
    doc["slideshow_state"] = deviceModeStr(slideshow.getMode());
    doc["slideshow_current"] = slideshow.getCurrentFilename();
    doc["slideshow_index"] = slideshow.getCurrentIndex();
    doc["slideshow_count"] = slideshow.getImageCount();

    String json;
    serializeJsonPretty(doc, json);
    sendCorsJson(server, 200, json);
}

// ============================================================
// POST /push
// ============================================================
static void handlePushUpload(WebServer &server) {
    HTTPUpload &upload = server.upload();
    if (upload.status == UPLOAD_FILE_START) {
        pushBytes = 0;
        pushDecodeOk = false;
    } else if (upload.status == UPLOAD_FILE_WRITE) {
        if (pushBytes + upload.currentSize <= PUSH_BUF_SIZE) {
            memcpy(jpegBuf + pushBytes, upload.buf, upload.currentSize);
            pushBytes += upload.currentSize;
        }
    } else if (upload.status == UPLOAD_FILE_END) {
        Serial.printf("[PUSH] %u bytes\n", (unsigned)pushBytes);
        if (pushBytes > 0 && pushBytes <= PUSH_BUF_SIZE) {
            if (pushBytes >= 2 && jpegBuf[0] == 0xFF && jpegBuf[1] == 0xD8) {
                pushDecodeOk = decodeAndDisplay(jpegBuf, pushBytes);
            } else {
                pushDecodeOk = blitRawRGB565(jpegBuf, pushBytes);
            }
            // Enter push mode
            slideshow.onPushReceived();
        }
    }
}

static void handlePushComplete(WebServer &server) {
    if (pushBytes == 0) {
        sendCorsText(server, 400, "No image data");
        return;
    }
    sendCorsText(server, pushDecodeOk ? 200 : 500, pushDecodeOk ? "OK" : "Decode failed");
}

// ============================================================
// POST /upload
// ============================================================
static File uploadFile;
static String uploadFilename;

static void handleUpload(WebServer &server) {
    HTTPUpload &upload = server.upload();
    if (upload.status == UPLOAD_FILE_START) {
        uploadFilename = "/" + upload.filename;
        uploadFile = LittleFS.open(uploadFilename, "w");
    } else if (upload.status == UPLOAD_FILE_WRITE) {
        if (uploadFile) uploadFile.write(upload.buf, upload.currentSize);
    } else if (upload.status == UPLOAD_FILE_END) {
        if (uploadFile) {
            uploadFile.close();
            Serial.printf("[Upload] %s (%u bytes)\n", uploadFilename.c_str(), upload.totalSize);
        }
    }
}

static void handleUploadComplete(WebServer &server) {
    // Auto-add JPEG uploads to slideshow
    String lower = uploadFilename;
    lower.toLowerCase();
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
        slideshow.scanAndBuildConfig();
        slideshow.saveConfig();
        if (slideshow.getMode() == MODE_IDLE && slideshow.getImageCount() > 0) {
            slideshow.start(0);
        }
    }
    sendCorsText(server, 200, "Upload OK");
}

// ============================================================
// GET /files
// ============================================================
static void handleListFiles(WebServer &server) {
    JsonDocument doc;
    JsonArray files = doc["files"].to<JsonArray>();
    File root = LittleFS.open("/");
    File f = root.openNextFile();
    while (f) {
        JsonObject entry = files.add<JsonObject>();
        entry["name"] = String(f.name());
        entry["size"] = f.size();
        f = root.openNextFile();
    }
    doc["total"] = LittleFS.totalBytes();
    doc["used"] = LittleFS.usedBytes();
    String json;
    serializeJsonPretty(doc, json);
    sendCorsJson(server, 200, json);
}

// ============================================================
// DELETE /files?name=xxx
// ============================================================
static void handleDeleteFile(WebServer &server) {
    if (!server.hasArg("name")) {
        sendCorsText(server, 400, "Missing 'name' parameter");
        return;
    }
    String filename = server.arg("name");
    if (!filename.startsWith("/")) filename = "/" + filename;
    if (LittleFS.exists(filename)) {
        LittleFS.remove(filename);
        slideshow.removeImage(filename);
        Serial.printf("[FS] Deleted: %s\n", filename.c_str());
        sendCorsText(server, 200, "Deleted");
    } else {
        sendCorsText(server, 404, "Not found");
    }
}

// ============================================================
// GET /file?name=xxx — serve file binary from LittleFS
// ============================================================
static void handleGetFile(WebServer &server) {
    if (!server.hasArg("name")) {
        sendCorsText(server, 400, "Missing 'name' parameter");
        return;
    }
    String filename = server.arg("name");
    if (!filename.startsWith("/")) filename = "/" + filename;
    if (!LittleFS.exists(filename)) {
        sendCorsText(server, 404, "Not found");
        return;
    }
    File f = LittleFS.open(filename, "r");
    if (!f) {
        sendCorsText(server, 500, "Failed to open");
        return;
    }

    // Determine content type
    String ct = "application/octet-stream";
    String lower = filename;
    lower.toLowerCase();
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) ct = "image/jpeg";
    else if (lower.endsWith(".png")) ct = "image/png";
    else if (lower.endsWith(".json")) ct = "application/json";
    else if (lower.endsWith(".txt")) ct = "text/plain";

    addCorsHeaders(server);
    server.streamFile(f, ct);
    f.close();
}

// ============================================================
// POST /backlight?brightness=0-100
// ============================================================
static void handleBacklight(WebServer &server) {
    if (!server.hasArg("brightness")) {
        sendCorsText(server, 400, "Missing 'brightness' parameter (0-100)");
        return;
    }
    int brightness = server.arg("brightness").toInt();
    if (brightness < 0) brightness = 0;
    if (brightness > 100) brightness = 100;
    setBacklightBrightness(brightness);
    sendCorsText(server, 200, String("Brightness: ") + brightness + "%");
}

// ============================================================
// POST /display/fill?color=xxx
// ============================================================
static void handleFillScreen(WebServer &server) {
    if (!displayOK) {
        sendCorsText(server, 503, "Display not ready");
        return;
    }
    uint16_t color = RED;
    if (server.hasArg("color")) {
        String c = server.arg("color");
        if (c == "red") color = RED;
        else if (c == "green") color = GREEN;
        else if (c == "blue") color = BLUE;
        else if (c == "white") color = WHITE;
        else if (c == "black") color = BLACK;
        else if (c == "yellow") color = YELLOW;
        else if (c == "test") { drawTestPattern(); sendCorsText(server, 200, "Test pattern"); return; }
        else color = (uint16_t)strtoul(c.c_str(), NULL, 0);
    }
    fbFillScreen(color);
    sendCorsText(server, 200, "OK");
}

// ============================================================
// Slideshow API endpoints
// ============================================================

// GET /slideshow — current config + state
static void handleSlideshowStatus(WebServer &server) {
    JsonDocument doc;
    slideshow.toJson(doc);
    String json;
    serializeJsonPretty(doc, json);
    sendCorsJson(server, 200, json);
}

// POST /slideshow/start
static void handleSlideshowStart(WebServer &server) {
    int index = -1;
    if (server.hasArg("plain")) {
        JsonDocument body;
        if (!deserializeJson(body, server.arg("plain"))) {
            index = body["index"] | -1;
        }
    }
    slideshow.start(index);
    sendCorsText(server, 200, "Slideshow started");
}

// POST /slideshow/stop
static void handleSlideshowStop(WebServer &server) {
    slideshow.stop();
    sendCorsText(server, 200, "Slideshow stopped");
}

// POST /slideshow/next
static void handleSlideshowNext(WebServer &server) {
    slideshow.next();
    sendCorsText(server, 200, "Next");
}

// POST /slideshow/prev
static void handleSlideshowPrev(WebServer &server) {
    slideshow.prev();
    sendCorsText(server, 200, "Prev");
}

// POST /slideshow/config — update intervals, image order
static void handleSlideshowConfig(WebServer &server) {
    if (!server.hasArg("plain")) {
        sendCorsText(server, 400, "Missing JSON body");
        return;
    }
    JsonDocument body;
    DeserializationError err = deserializeJson(body, server.arg("plain"));
    if (err) {
        sendCorsText(server, 400, String("JSON error: ") + err.c_str());
        return;
    }

    if (body["default_interval_ms"].is<uint32_t>()) {
        slideshow.setDefaultInterval(body["default_interval_ms"]);
    }
    if (body["push_timeout_ms"].is<uint32_t>()) {
        slideshow.setPushTimeout(body["push_timeout_ms"]);
    }
    if (body["images"].is<JsonArray>()) {
        JsonArray arr = body["images"].as<JsonArray>();
        SlideshowImage imgs[SLIDESHOW_MAX_IMAGES];
        int count = 0;
        for (JsonObject img : arr) {
            if (count >= SLIDESHOW_MAX_IMAGES) break;
            imgs[count].filename = img["filename"].as<String>();
            imgs[count].interval_ms = img["interval_ms"] | 0;
            imgs[count].order = img["order"] | count;
            count++;
        }
        slideshow.setImages(imgs, count);
    }

    slideshow.saveConfig();
    sendCorsText(server, 200, "Config updated");
}

// ============================================================
// GET / — Simple web UI
// ============================================================
static void handleRoot(WebServer &server) {
    String html = R"rawliteral(
<!DOCTYPE html><html><head><title>Samansa</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{font-family:monospace;background:#111;color:#0f0;padding:20px;max-width:600px;margin:0 auto}
a{color:#0f0}button{background:#0f0;color:#111;border:none;padding:6px 16px;cursor:pointer;font-family:monospace;margin:4px}
input[type=file]{color:#0f0}input[type=range]{width:200px}
h3{margin-top:20px;border-top:1px solid #333;padding-top:10px}
.row{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}
#log{color:#ff0;white-space:pre-wrap}
</style></head>
<body>
<h2>Samansa</h2>
<p><a href="/status">/status</a> | <a href="/files">/files</a> | <a href="/slideshow">/slideshow</a></p>

<h3>Push JPEG</h3>
<form id="pushForm"><input type="file" id="img" accept="image/*">
<button type="submit">Push</button></form>

<h3>Upload to LittleFS</h3>
<form action="/upload" method="POST" enctype="multipart/form-data">
<input type="file" name="file"><button type="submit">Upload</button></form>

<h3>Slideshow</h3>
<div class="row">
<button onclick="ssCmd('start')">Start</button>
<button onclick="ssCmd('stop')">Stop</button>
<button onclick="ssCmd('prev')">Prev</button>
<button onclick="ssCmd('next')">Next</button>
</div>

<h3>Display Test</h3>
<div class="row">
<button onclick="fill('red')">Red</button>
<button onclick="fill('green')">Green</button>
<button onclick="fill('blue')">Blue</button>
<button onclick="fill('white')">White</button>
<button onclick="fill('black')">Black</button>
<button onclick="fill('test')">Test Pattern</button>
</div>

<h3>Backlight</h3>
<input type="range" id="bl" min="0" max="100" value="100"
 oninput="setBL(this.value)"><span id="blv">100%</span>

<pre id="log"></pre>
<script>
const log=s=>document.getElementById('log').textContent=s;
document.getElementById('pushForm').onsubmit=async(e)=>{
  e.preventDefault();
  let f=document.getElementById('img').files[0];
  if(!f)return;
  let fd=new FormData();fd.append('file',f,'frame.jpg');
  log('Pushing...');
  let r=await fetch('/push',{method:'POST',body:fd});
  log(await r.text());
};
async function fill(c){
  log('Fill: '+c);
  let r=await fetch('/display/fill?color='+c,{method:'POST'});
  log(await r.text());
}
async function setBL(v){
  document.getElementById('blv').textContent=v+'%';
  await fetch('/backlight?brightness='+v,{method:'POST'});
}
async function ssCmd(cmd){
  log('Slideshow: '+cmd);
  let r=await fetch('/slideshow/'+cmd,{method:'POST'});
  log(await r.text());
}
</script></body></html>
)rawliteral";
    addCorsHeaders(server);
    server.send(200, "text/html", html);
}

// ============================================================
// OPTIONS handler for CORS preflight (matches any path)
// ============================================================
static void handleOptions(WebServer &server) {
    addCorsHeaders(server);
    server.send(204);
}

// ============================================================
// Route registration
// ============================================================

// We need a pointer to the server for the upload callbacks (they use C function pointers)
static WebServer *_srv = nullptr;

// Wrapper functions for handlers that need server reference
static void _handleStatus()           { handleStatus(*_srv); }
static void _handlePushComplete()     { handlePushComplete(*_srv); }
static void _handlePushUpload()       { handlePushUpload(*_srv); }
static void _handleUploadComplete()   { handleUploadComplete(*_srv); }
static void _handleUpload()           { handleUpload(*_srv); }
static void _handleListFiles()        { handleListFiles(*_srv); }
static void _handleDeleteFile()       { handleDeleteFile(*_srv); }
static void _handleGetFile()          { handleGetFile(*_srv); }
static void _handleBacklight()        { handleBacklight(*_srv); }
static void _handleFillScreen()       { handleFillScreen(*_srv); }
static void _handleRoot()             { handleRoot(*_srv); }
static void _handleSlideshowStatus()  { handleSlideshowStatus(*_srv); }
static void _handleSlideshowStart()   { handleSlideshowStart(*_srv); }
static void _handleSlideshowStop()    { handleSlideshowStop(*_srv); }
static void _handleSlideshowNext()    { handleSlideshowNext(*_srv); }
static void _handleSlideshowPrev()    { handleSlideshowPrev(*_srv); }
static void _handleSlideshowConfig()  { handleSlideshowConfig(*_srv); }
static void _handleOptions()          { handleOptions(*_srv); }

void setupApiRoutes(WebServer &server) {
    _srv = &server;

    const char* hdrs[] = {"Content-Length", "content-length"};
    server.collectHeaders(hdrs, 2);

    // Existing endpoints
    server.on("/", HTTP_GET, _handleRoot);
    server.on("/status", HTTP_GET, _handleStatus);
    server.on("/push", HTTP_POST, _handlePushComplete, _handlePushUpload);
    server.on("/upload", HTTP_POST, _handleUploadComplete, _handleUpload);
    server.on("/files", HTTP_GET, _handleListFiles);
    server.on("/files", HTTP_DELETE, _handleDeleteFile);
    server.on("/file", HTTP_GET, _handleGetFile);
    server.on("/backlight", HTTP_POST, _handleBacklight);
    server.on("/display/fill", HTTP_POST, _handleFillScreen);

    // Slideshow endpoints
    server.on("/slideshow", HTTP_GET, _handleSlideshowStatus);
    server.on("/slideshow/start", HTTP_POST, _handleSlideshowStart);
    server.on("/slideshow/stop", HTTP_POST, _handleSlideshowStop);
    server.on("/slideshow/next", HTTP_POST, _handleSlideshowNext);
    server.on("/slideshow/prev", HTTP_POST, _handleSlideshowPrev);
    server.on("/slideshow/config", HTTP_POST, _handleSlideshowConfig);

    // CORS preflight for all endpoints
    server.on("/status", HTTP_OPTIONS, _handleOptions);
    server.on("/push", HTTP_OPTIONS, _handleOptions);
    server.on("/upload", HTTP_OPTIONS, _handleOptions);
    server.on("/files", HTTP_OPTIONS, _handleOptions);
    server.on("/file", HTTP_OPTIONS, _handleOptions);
    server.on("/backlight", HTTP_OPTIONS, _handleOptions);
    server.on("/display/fill", HTTP_OPTIONS, _handleOptions);
    server.on("/slideshow", HTTP_OPTIONS, _handleOptions);
    server.on("/slideshow/start", HTTP_OPTIONS, _handleOptions);
    server.on("/slideshow/stop", HTTP_OPTIONS, _handleOptions);
    server.on("/slideshow/next", HTTP_OPTIONS, _handleOptions);
    server.on("/slideshow/prev", HTTP_OPTIONS, _handleOptions);
    server.on("/slideshow/config", HTTP_OPTIONS, _handleOptions);
}

#pragma once

#include <WebServer.h>

// Call once in setup() to register all routes
void setupApiRoutes(WebServer &server);

// CORS helper — adds headers to current response
void addCorsHeaders(WebServer &server);

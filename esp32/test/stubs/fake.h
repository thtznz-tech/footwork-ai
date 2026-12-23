// 只夠在電腦上執行兩支程式的假硬體。不能取代用真的 ESP32 套件編譯。
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <functional>
#include <map>
#include <string>
#include <vector>
#define CONFIG_IDF_TARGET_ESP32 1
#define ESP_ARDUINO_VERSION_MAJOR 3
#define PROGMEM
using std::abs;
extern uint32_t fakeUs, clockSkew;
inline uint32_t micros() { return fakeUs + clockSkew; }
inline uint32_t millis() { return fakeUs / 1000; }
inline void delay(uint32_t) {}
struct String : std::string { using std::string::string; String& operator+=(const char* s) { append(s); return *this; } String& operator=(const char* s) { assign(s); return *this; } };
struct FakeSerial { void begin(int) {} void println(const char*) {} void printf(const char*, ...) {} };
inline FakeSerial Serial;
struct FakeEsp { void restart() { abort(); } }; inline FakeEsp ESP;
enum { WIFI_STA, WIFI_AP, WIFI_IF_STA, WIFI_SECOND_CHAN_NONE };
struct FakeWiFi { void mode(int) {} void setSleep(bool) {} bool softAP(const char*, const char* p, int) { return strlen(p) >= 8; } }; inline FakeWiFi WiFi;
inline int esp_wifi_set_channel(int, int) { return 0; }
extern std::function<void(int16_t*)> fakeImu;
struct FakeWire {
  uint8_t reg = 0; std::deque<uint8_t> in;
  void begin(int, int) {} void setClock(int) {} void beginTransmission(int) { first = true; } bool first = true;
  void write(uint8_t v) { if (first) reg = v; first = false; } int endTransmission(bool = true) { return 0; }
  int requestFrom(uint8_t, uint8_t n) { in.clear(); if (n == 1) { in.push_back(0x68); return 1; } int16_t v[6]; fakeImu(v); int16_t all[7] = {v[0], v[1], v[2], 0, v[3], v[4], v[5]}; for (int16_t x : all) { in.push_back((uint16_t)x >> 8); in.push_back(x & 255); } return n; }
  uint8_t read() { const uint8_t v = in.front(); in.pop_front(); return v; }
}; inline FakeWire Wire;
constexpr int ESP_OK = 0; struct esp_now_recv_info_t { uint8_t* src_addr; }; struct esp_now_peer_info_t { uint8_t peer_addr[6]; int channel, ifidx; };
using Recv = void (*)(const esp_now_recv_info_t*, const uint8_t*, int); extern Recv fakeRecv; extern std::function<void(const uint8_t*, int)> fakeSend;
inline int esp_now_init() { return 0; } inline int esp_now_add_peer(const esp_now_peer_info_t*) { return 0; }
inline int esp_now_register_recv_cb(Recv r) { fakeRecv = r; return 0; } inline int esp_now_send(const uint8_t*, const uint8_t* d, size_t n) { fakeSend(d, (int)n); return 0; }
struct FakeQueue { size_t limit, size; std::deque<std::vector<uint8_t>> items; }; using QueueHandle_t = FakeQueue*; constexpr int pdTRUE = 1;
inline QueueHandle_t xQueueCreate(int n, size_t s) { return new FakeQueue{(size_t)n, s, {}}; }
inline int xQueueSend(QueueHandle_t q, const void* p, int) { if (q->items.size() >= q->limit) return 0; auto b = (const uint8_t*)p; q->items.emplace_back(b, b + q->size); return 1; }
inline int xQueueReceive(QueueHandle_t q, void* p, int) { if (q->items.empty()) return 0; memcpy(p, q->items.front().data(), q->size); q->items.pop_front(); return 1; }
enum { HTTP_GET, HTTP_POST }; constexpr size_t CONTENT_LENGTH_UNKNOWN = ~size_t(0);
struct WebServer { std::map<std::string, std::function<void()>> routes; std::string body; WebServer(int) {}
  void on(const char* p, int, std::function<void()> f) { routes[p] = f; } void begin() {} void handleClient() {} void sendHeader(const char*, const char*) {} void setContentLength(size_t) {}
  void send(int, const char* = "", const char* b = "") { body = b; } void send_P(int, const char*, const char* b) { body = b; } void sendContent(const std::string& s) { body += s; }
  std::string get(const char* p) { body.clear(); routes.at(p)(); return body; } };

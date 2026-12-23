// 接收器：收兩隻腳的資料，統一時間，並開 Wi-Fi 和網頁給手機用（iPhone 用 Safari 即可）。
// 手機連上 Wi-Fi 後開 http://192.168.4.1
#include <WebServer.h>
#include <WiFi.h>
#include <esp_now.h>
#include "packet.h"
#include "page.h"

const char* WIFI_NAME = "Footwork-ESP32";
const char* WIFI_PASSWORD = "footwork2026";  // 至少 8 個字，請自行更換

constexpr uint32_t MAX_RECORD_US = 1800000000;  // 30 分鐘；微秒計時再久會超過整數上限
constexpr int MAX_STEPS = 4000, WAVE = 1200;  // 波形保留最近 6 秒
struct Arrived { Packet packet; uint32_t atUs; uint8_t mac[6]; };
struct Foot {
  bool seen, sensorOk;
  uint8_t mac[6];
  uint32_t clashMs;                     // 上次收到「另一片也說自己是這隻腳」的時間
  uint32_t lastMs, nextSeq, packets, lost, steps, clippedMs;
  int32_t offset, bestNow, bestBefore;  // 腳的時鐘 + offset = 接收器時鐘
  uint32_t bucketMs, recent[16];        // 最近落地（接收器時鐘，微秒）
  int recentAt, waveAt, waveCount;
  uint32_t waveUs[WAVE];
  int16_t wave[WAVE][6];
};

QueueHandle_t inbox;
WebServer server(80);
Foot feet[2];
uint32_t steps[MAX_STEPS];  // 毫秒 × 2 + 哪隻腳
int stepCount = 0;
bool recording = false, full = false;
uint32_t startUs = 0, stopUs = 0;

// 在 Wi-Fi 工作中執行，只檢查和排隊，其他都交給 loop()
void queuePacket(const uint8_t* mac, const uint8_t* bytes, int length) {
  if (length != sizeof(Packet)) return;
  Arrived item;
  item.atUs = micros();
  memcpy(item.mac, mac, 6);
  memcpy(&item.packet, bytes, sizeof(Packet));
  if (item.packet.magic == MAGIC && item.packet.group == GROUP && item.packet.foot < 2) xQueueSend(inbox, &item, 0);
}
#if ESP_ARDUINO_VERSION_MAJOR >= 3
void onReceive(const esp_now_recv_info_t* info, const uint8_t* bytes, int length) { queuePacket(info->src_addr, bytes, length); }
#else
void onReceive(const uint8_t* mac, const uint8_t* bytes, int length) { queuePacket(mac, bytes, length); }
#endif

// 傳送延遲只會讓封包變晚，所以取 10 到 20 秒內「最早到」的差值當作兩邊時鐘的差。
void syncClock(Foot& foot, int32_t difference, uint32_t nowMs, bool fresh) {
  if (fresh) { foot.bestNow = foot.bestBefore = difference; foot.bucketMs = nowMs; }
  if (nowMs - foot.bucketMs > 10000) { foot.bestBefore = foot.bestNow; foot.bestNow = difference; foot.bucketMs = nowMs; }
  if (difference - foot.bestNow < 0) foot.bestNow = difference;
  foot.offset = foot.bestNow - foot.bestBefore < 0 ? foot.bestNow : foot.bestBefore;
}

void addStep(int which, uint32_t atUs) {
  Foot& foot = feet[which];
  foot.recent[foot.recentAt] = atUs;
  foot.recentAt = (foot.recentAt + 1) % 16;
  const int32_t since = atUs - startUs;
  if (!recording || since < 0) return;
  if (stepCount == MAX_STEPS) { full = true; return; }
  steps[stepCount++] = (uint32_t)(since / 1000) * 2 + which;
}

void handlePacket(const Arrived& item) {
  const Packet& p = item.packet;
  Foot& foot = feet[p.foot];
  const uint32_t nowMs = millis();
  // 兩片都燒成同一隻腳：只收先來的那片，並在網頁提醒
  if (foot.seen && nowMs - foot.lastMs < 1000 && memcmp(foot.mac, item.mac, 6) != 0) { foot.clashMs = nowMs; return; }
  memcpy(foot.mac, item.mac, 6);
  // 斷線很久或板子重開機：重新對時，舊的步數不補
  const bool fresh = !foot.seen || nowMs - foot.lastMs > 3000 || p.seq < foot.nextSeq || p.steps < foot.steps;
  if (fresh) foot.steps = p.steps;
  else foot.lost += p.seq - foot.nextSeq;
  syncClock(foot, (int32_t)(item.atUs - p.sentUs), nowMs, fresh);
  foot.seen = true;
  foot.sensorOk = p.sensorOk;
  foot.lastMs = nowMs;
  foot.nextSeq = p.seq + 1;
  foot.packets++;
  if (p.clipped) foot.clippedMs = nowMs;

  const uint32_t added = p.steps - foot.steps;
  for (int i = (added < RECENT ? added : RECENT) - 1; i >= 0; i--) addStep(p.foot, p.stepUs[i] + foot.offset);
  foot.steps = p.steps;

  for (int i = 0; i < BATCH; i++) {
    foot.waveUs[foot.waveAt] = p.firstUs + i * SAMPLE_US + foot.offset;
    memcpy(foot.wave[foot.waveAt], p.data[i], sizeof(foot.wave[0]));
    foot.waveAt = (foot.waveAt + 1) % WAVE;
    if (foot.waveCount < WAVE) foot.waveCount++;
  }
}

void drainInbox() {
  Arrived item;
  while (xQueueReceive(inbox, &item, 0) == pdTRUE) handlePacket(item);
}

uint32_t recordedMs() { return ((recording ? micros() : stopUs) - startUs) / 1000; }

void sendState() {
  char text[460];
  int used = snprintf(text, sizeof(text), "{\"recording\":%s,\"full\":%s,\"ms\":%lu,\"steps\":%d,\"feet\":[", recording ? "true" : "false", full ? "true" : "false", (unsigned long)recordedMs(), stepCount);
  for (int f = 0; f < 2; f++) {
    const Foot& foot = feet[f];
    int fast = 0, saved = 0;
    for (int i = 0; i < 16; i++) fast += foot.recent[i] && micros() - foot.recent[i] < 2000000;
    for (int i = 0; i < stepCount; i++) saved += (steps[i] & 1) == (uint32_t)f;
    const bool online = foot.seen && millis() - foot.lastMs < 1000;
    const uint32_t all = foot.packets + foot.lost;
    used += snprintf(text + used, sizeof(text) - used, "%s{\"online\":%s,\"sensor\":%s,\"steps\":%d,\"perSecond\":%.1f,\"lost\":%d,\"clipped\":%s,\"clash\":%s}", f ? "," : "", online ? "true" : "false",
                     foot.sensorOk ? "true" : "false", saved, fast / 2.0, all ? (int)(foot.lost * 100ULL / all) : 0, foot.clippedMs && millis() - foot.clippedMs < 3000 ? "true" : "false", foot.clashMs && millis() - foot.clashMs < 3000 ? "true" : "false");
  }
  snprintf(text + used, sizeof(text) - used, "]}");
  server.send(200, "application/json", text);
}

void startRecording() {
  drainInbox();
  stepCount = 0;
  full = false;
  recording = true;
  startUs = micros();
  server.send(204);
}

void endRecording() {
  if (recording) stopUs = micros();
  recording = false;
}

void stopRecording() {
  drainInbox();
  endRecording();
  server.send(204);
}

void sendSteps() {
  server.sendHeader("Content-Disposition", "attachment; filename=footwork-steps.json");
  server.setContentLength(CONTENT_LENGTH_UNKNOWN);
  server.send(200, "application/json", "");
  char text[64];
  snprintf(text, sizeof(text), "{\"type\":\"footwork-esp32\",\"version\":1,\"durationMs\":%lu,\"steps\":[", (unsigned long)recordedMs());
  String block = text;
  for (int i = 0; i < stepCount; i++) {
    snprintf(text, sizeof(text), "%s{\"t\":%lu,\"foot\":\"%s\"}", i ? "," : "", (unsigned long)(steps[i] >> 1), steps[i] & 1 ? "RIGHT" : "LEFT");
    block += text;
    if (block.length() > 1000) { server.sendContent(block); block = ""; }
  }
  block += "]}";
  server.sendContent(block);
  server.sendContent("");
}

void sendWave() {
  drainInbox();
  server.setContentLength(CONTENT_LENGTH_UNKNOWN);
  server.send(200, "text/csv", "");
  String block = "foot,ms,ax,ay,az,gx,gy,gz,step\n";
  char text[96];
  const uint32_t now = micros();
  for (int f = 0; f < 2; f++) {
    const Foot& foot = feet[f];
    for (int k = 0; k < foot.waveCount; k++) {
      const int i = (foot.waveAt - foot.waveCount + k + WAVE) % WAVE;
      bool step = false;
      for (int j = 0; j < 16; j++) step |= foot.recent[j] && abs((int32_t)(foot.recent[j] - foot.waveUs[i])) < (int32_t)SAMPLE_US / 2;
      const int16_t* v = foot.wave[i];
      snprintf(text, sizeof(text), "%s,%ld,%.2f,%.2f,%.2f,%.0f,%.0f,%.0f,%d\n", f ? "RIGHT" : "LEFT", (long)((int32_t)(foot.waveUs[i] - now) / 1000), v[0] / ACC_LSB, v[1] / ACC_LSB, v[2] / ACC_LSB,
               v[3] / GYRO_LSB, v[4] / GYRO_LSB, v[5] / GYRO_LSB, step);
      block += text;
      if (block.length() > 1000) { server.sendContent(block); block = ""; }
    }
  }
  if (block.length()) server.sendContent(block);
  server.sendContent("");
}

void setup() {
  Serial.begin(115200);
  inbox = xQueueCreate(120, sizeof(Arrived));
  WiFi.mode(WIFI_AP);
  if (!inbox || !WiFi.softAP(WIFI_NAME, WIFI_PASSWORD, CHANNEL) || esp_now_init() != ESP_OK || esp_now_register_recv_cb(onReceive) != ESP_OK) {
    Serial.println("接收器啟動失敗，重新開機");
    delay(2000);
    ESP.restart();
  }
  server.on("/", HTTP_GET, []() { server.send_P(200, "text/html; charset=utf-8", PAGE); });
  server.on("/state", HTTP_GET, sendState);
  server.on("/start", HTTP_POST, startRecording);
  server.on("/stop", HTTP_POST, stopRecording);
  server.on("/steps.json", HTTP_GET, sendSteps);
  server.on("/wave.csv", HTTP_GET, sendWave);
  server.begin();
  Serial.printf("手機請連 Wi-Fi「%s」，再開 http://192.168.4.1\n", WIFI_NAME);
}

void loop() {
  drainInbox();
  if (recording && micros() - startUs > MAX_RECORD_US) { endRecording(); full = true; }
  server.handleClient();
  delay(1);
}

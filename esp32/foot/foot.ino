// 綁在腳上的 ESP32：讀陀螺儀、判斷落地、用 ESP-NOW 廣播出去。
// 左腳燒錄時 FOOT 設 0，右腳設 1。其他兩片用同一份程式。
#include <WiFi.h>
#include <Wire.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include "packet.h"
#include "step_detector.h"

constexpr uint8_t FOOT = 0;          // ← 左腳 0，右腳 1
#if CONFIG_IDF_TARGET_ESP32
constexpr int SDA_PIN = 21, SCL_PIN = 22;
#else
constexpr int SDA_PIN = 8, SCL_PIN = 9;  // C3、S3 常見接法，請對照你的板子
#endif
constexpr uint8_t IMU = 0x68;        // MPU6050 / MPU6500；AD0 接高電位時是 0x69

const uint8_t EVERYONE[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
StepDetector detector;
Packet packet = {};
int filled = 0;
uint32_t nextUs = 0, seq = 0;

bool writeReg(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(IMU);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool startImu() {
  Wire.beginTransmission(IMU);
  Wire.write(0x75);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(IMU, (uint8_t)1) != 1) return false;
  const uint8_t id = Wire.read();
  Serial.printf("感測器編號 0x%02X\n", id);
  bool ok = writeReg(0x6B, 1);                    // 喚醒
  delay(50);
  ok &= writeReg(0x1A, 2) & writeReg(0x19, 4);    // 內建低通約 94 Hz、每秒 200 次
  ok &= writeReg(0x1B, 0x18) & writeReg(0x1C, 0x18);  // ±2000 度/秒、±16 g
  if (id != 0x68) ok &= writeReg(0x1D, 2);        // 6500 系列的加速度低通要另外設
  return ok;
}

bool readImu(int16_t out[6]) {
  Wire.beginTransmission(IMU);
  Wire.write(0x3B);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(IMU, (uint8_t)14) != 14) return false;
  int16_t raw[7];
  for (int i = 0; i < 7; i++) {
    const uint8_t high = Wire.read(), low = Wire.read();
    raw[i] = (int16_t)((high << 8) | low);
  }
  for (int i = 0; i < 3; i++) { out[i] = raw[i]; out[i + 3] = raw[i + 4]; }  // raw[3] 是溫度
  return raw[0] || raw[1] || raw[2];  // 加速度全為 0 表示感測器斷電後又睡著，要重新喚醒
}

void setup() {
  Serial.begin(115200);
  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(400000);
  packet.magic = MAGIC;
  packet.group = GROUP;
  packet.foot = FOOT;
  packet.sensorOk = startImu();
  if (!packet.sensorOk) Serial.println("找不到陀螺儀，請檢查接線");

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  esp_wifi_set_channel(CHANNEL, WIFI_SECOND_CHAN_NONE);
  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, EVERYONE, 6);
  peer.channel = CHANNEL;
  peer.ifidx = WIFI_IF_STA;
  if (esp_now_init() != ESP_OK || esp_now_add_peer(&peer) != ESP_OK) {
    Serial.println("無線啟動失敗，重新開機");
    delay(2000);
    ESP.restart();
  }
  nextUs = micros();
}

void loop() {
  const uint32_t now = micros();
  if ((int32_t)(now - nextUs) < 0) return;
  nextUs += SAMPLE_US;
  if ((int32_t)(now - nextUs) > 50000) nextUs = now;  // 卡住太久就不要一次補一堆

  int16_t* raw = packet.data[filled];
  if (readImu(raw)) {
    packet.sensorOk = 1;
    float a[3], w[3];
    for (int i = 0; i < 3; i++) {
      a[i] = raw[i] / ACC_LSB;
      w[i] = raw[i + 3] / GYRO_LSB;
      if (abs((int)raw[i]) > 32700 || abs((int)raw[i + 3]) > 32700) packet.clipped = 1;
    }
    if (detector.update(now, a, w)) {
      for (int i = RECENT - 1; i > 0; i--) packet.stepUs[i] = packet.stepUs[i - 1];
      packet.stepUs[0] = now;
      packet.steps++;
    }
  } else {
    memset(raw, 0, sizeof(packet.data[0]));
    packet.sensorOk = 0;
    if (seq % 25 == 0) startImu();      // 接線鬆脫後重新接上可自行恢復
  }

  if (filled == 0) packet.firstUs = now;
  if (++filled < BATCH) return;
  packet.seq = seq++;
  packet.sentUs = micros();
  esp_now_send(EVERYONE, (const uint8_t*)&packet, sizeof(packet));
  filled = packet.clipped = 0;
}

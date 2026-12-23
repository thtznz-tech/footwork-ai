// 腳 → 接收器的無線封包。foot/ 和 receiver/ 各有一份，內容必須完全相同（測試會檢查）。
#pragma once
#include <stdint.h>

constexpr uint8_t CHANNEL = 6;       // 三片板子要在同一個 Wi-Fi 頻道
constexpr uint8_t GROUP = 1;         // 附近有另一組時改成不同數字
constexpr uint32_t MAGIC = 0x46574B31;
constexpr int BATCH = 5, RECENT = 4;
constexpr uint32_t SAMPLE_US = 5000; // 每秒 200 次
constexpr float ACC_LSB = 2048, GYRO_LSB = 16.4f;  // ±16 g、±2000 度/秒

struct Packet {
  uint32_t magic;
  uint8_t group, foot, clipped, sensorOk;  // foot：0 左、1 右；clipped：數值衝到量程上限
  uint32_t seq, firstUs, sentUs;           // 時間都是腳上板子自己的時鐘
  uint32_t steps, stepUs[RECENT];          // 總步數與最近幾步的時間（最新在前），掉封包時可補回
  int16_t data[BATCH][6];                  // ax ay az gx gy gz 原始值
};
static_assert(sizeof(Packet) == 100, "封包大小改變，兩邊要一起更新");

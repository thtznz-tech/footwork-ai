// 判斷「腳真的落地一次」。不依賴 Arduino，可在電腦上測試（見 test/）。
//
// 順序：腳在空中擺動 → 解鎖 → 出現撞擊尖峰 → 算一步並上鎖 → 再次擺動才解鎖。
// 餘震、旁人踏地、站著晃動都沒有「先擺動」，所以不會被算進去。
#pragma once
#include <math.h>
#include <stdint.h>

// 起始值，只用模擬波形設定。請看接收器網頁的波形後再調。
struct StepLimits {
  float swingDps = 80;            // 擺動要多快才算離地；碎步漏算就調低
  float impactG = 1.1f;           // 尖峰要多大才算落地；輕步漏算就調低，多算就調高
  uint32_t swingUs = 20000;       // 擺動要持續多久
  uint32_t lockUs = 100000;       // 落地後多久內不理會任何訊號；一步算成兩步就調高
};

class StepDetector {
 public:
  StepLimits limits;

  // a：加速度 (g)，w：角速度 (度/秒)，每 5 ms 呼叫一次。落地的那一筆回傳 true。
  bool update(uint32_t now, const float a[3], const float w[3]) {
    if (!started_) {
      started_ = true;
      lastStep_ = now - limits.lockUs;
      for (int i = 0; i < 3; i++) slowA_[i] = a[i];
    }
    // 餘震是正負快速交替，逐軸平滑後會互相抵消；真正的擺動會留下來
    // 撞擊要三軸分開扣掉緩慢變化（重力、傾斜），只看總大小時往下的震動會被重力抵消
    float sum = 0, jolt = 0;
    for (int i = 0; i < 3; i++) {
      slowW_[i] += 0.31f * (w[i] - slowW_[i]);
      sum += slowW_[i] * slowW_[i];
      const float quick = a[i] - slowA_[i];
      jolt += quick * quick;
      slowA_[i] += 0.15f * quick;
    }
    const float spike = sqrtf(jolt);

    if (now - lastStep_ < limits.lockUs) { swinging_ = false; return false; }
    if (sqrtf(sum) < limits.swingDps) swinging_ = false;
    else if (!swinging_) { swinging_ = true; swingStart_ = now; }
    if (swinging_ && now - swingStart_ >= limits.swingUs) { armed_ = true; armedAt_ = now; }
    // 擺動結束太久還沒落地，就當作只是抬腳晃動
    if (armed_ && now - armedAt_ > 300000) armed_ = false;
    if (!armed_ || spike < limits.impactG) return false;
    armed_ = swinging_ = false;
    lastStep_ = now;
    return true;
  }

 private:
  bool started_ = false, swinging_ = false, armed_ = false;
  float slowA_[3] = {0, 0, 0}, slowW_[3] = {0, 0, 0};
  uint32_t swingStart_ = 0, armedAt_ = 0, lastStep_ = 0;
};

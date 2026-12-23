// 模擬綁在鞋面的感測器：擺動、撞擊尖峰、45 Hz 衰減餘震、雜訊。
#pragma once
#include <math.h>
#include <random>
#include <stdint.h>
struct Motion { float rate, swing, dps, impact, ring; };  // 每秒步數、擺動佔比、擺動速度、撞擊 g、餘震倍數
class Wave {
 public:
  Wave(Motion m, unsigned seed) : m_(m), rng_(seed) {}
  int landings(uint32_t us) const { return us / 1e6f < m_.swing / m_.rate ? 0 : int(us / 1e6f * m_.rate - m_.swing) + 1; }
  void sample(uint32_t us, float a[3], float w[3]) {
    const float phase = fmodf(us / 1e6f * m_.rate, 1), t = us / 1e6f, pi = 3.14159265f;
    for (int i = 0; i < 3; i++) { a[i] = noise_(rng_) * .05f; w[i] = noise_(rng_) * 5; }
    a[2] += 1;
    if (phase < m_.swing) {
      const float u = phase / m_.swing;
      w[1] += m_.dps * sinf(2 * pi * u); w[0] += m_.dps * .4f * sinf(pi * u);
      a[0] += .6f * fminf(1, m_.dps / 300) * sinf(2 * pi * u);
    }
    // 落地後的衰減震盪；也要算上一個週期殘留的部分
    float since = (phase - m_.swing) / m_.rate; if (since < 0) since += 1 / m_.rate;
    if (t >= m_.swing / m_.rate) {
      const float e = m_.impact * expf(-since / (.022f * m_.ring)), c = cosf(2 * pi * 45 * since), s = sinf(2 * pi * 45 * since);
      a[2] += e * c; a[0] += .5f * e * s; w[0] += 35 * e * s; w[2] += 20 * e * c;
    }
  }
 private:
  Motion m_; std::mt19937 rng_; std::normal_distribution<float> noise_{0, 1};
};

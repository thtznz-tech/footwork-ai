// g++ -std=c++17 test/test_steps.cpp -o steps && ./steps
#include <cstdio>
#include <cstdlib>
#include <random>
#include "../foot/step_detector.h"
#include "wave.h"

static int failures = 0;
static void check(const char* name, int got, int low, int high, int naive) {
  const bool ok = got >= low && got <= high;
  failures += !ok;
  printf("%s %-22s 算出 %3d（應為 %d~%d）；只看尖峰的做法會算出 %d\n", ok ? "通過" : "失敗", name, got, low, high, naive);
}
static void run(const char* name, const Motion& m, float seconds, int low, int high) {
  StepDetector d; Wave wave(m, 7); int steps = 0, naive = 0;
  for (uint32_t us = 0; us < seconds * 1e6f; us += 5000) {
    float a[3], w[3]; wave.sample(us, a, w);
    steps += d.update(us + 4294000000u, a, w);   // 順便測 micros() 溢位歸零
    static bool over; const bool now = fabsf(sqrtf(a[0]*a[0]+a[1]*a[1]+a[2]*a[2]) - 1) > 1.2f; naive += now && !over; over = now;
  }
  check(name, steps, low, high, naive);
}
int main() {
  run("用力踏 20 下", {1.0f, 0.35f, 320, 8, 1}, 20, 20, 20);
  run("碎步 10 秒（每腳45步）", {4.5f, 0.55f, 220, 2.6f, 1}, 10, 43, 45);
  run("很輕的碎步（每腳45步）", {4.5f, 0.55f, 160, 1.8f, 1}, 10, 40, 45);
  run("跑步 10 秒（每腳14步）", {1.4f, 0.5f, 450, 10, 1}, 10, 14, 14);
  run("站著，旁人用力踏地", {1.0f, 0.35f, 0, 2.5f, 1}, 20, 0, 0);
  run("抬腳晃動不落地", {1.0f, 0.5f, 250, 0, 1}, 20, 0, 0);
  run("板子綁太鬆（餘震很久）", {1.0f, 0.35f, 320, 8, 4}, 20, 20, 20);
  return failures ? EXIT_FAILURE : EXIT_SUCCESS;
}

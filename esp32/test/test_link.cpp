// 兩隻模擬的腳 → 掉 10% 封包、延遲 1~8 ms → 接收器 → 手機下載的 JSON。
// g++ -std=c++17 -Itest/stubs test/test_link.cpp -o link && ./link
#include "fake.h"
#include "wave.h"
uint32_t fakeUs = 0, clockSkew = 0;
std::function<void(int16_t*)> fakeImu; Recv fakeRecv; std::function<void(const uint8_t*, int)> fakeSend;
#include "../foot/packet.h"
#include "../foot/step_detector.h"
namespace left {
#include "../foot/foot.ino"
}
namespace right {
#include "../foot/foot.ino"
}
#undef PROGMEM
#define PROGMEM
#include "../receiver/page.h"
namespace hub {
#include "../receiver/receiver.ino"
}
static void need(bool ok, const char* what) { printf("%s %s\n", ok ? "通過" : "失敗", what); if (!ok) exit(1); }
int main() {
  auto read = [](const char* p) { std::string s; FILE* f = fopen(p, "rb"); need(f, p); int c; while ((c = fgetc(f)) != EOF) s += (char)c; fclose(f); return s; };
  need(read("foot/packet.h") == read("receiver/packet.h"), "兩份 packet.h 相同");
  void (*const boot[2])() = {left::setup, right::setup}; void (*const turn[2])() = {left::loop, right::loop}; std::mt19937 rng(3); uint8_t macs[3][6] = {{1}, {2}, {3}}; esp_now_recv_info_t from[3] = {{macs[0]}, {macs[1]}, {macs[2]}}; struct Air { uint32_t due; int who; std::vector<uint8_t> b; }; std::vector<Air> air;
  const Motion motion{4, .5f, 230, 3, 1}; Wave wave[2] = {{motion, 1}, {motion, 2}};
  const uint32_t skew[2] = {4294000000u, 123456789u}, shift[2] = {0, 125000};   // 兩腳時鐘不同；右腳慢半步
  int active = 0;
  fakeImu = [&](int16_t* v) { float a[3], w[3]; const uint32_t t = fakeUs < 1000000 + shift[active] ? 0 : fakeUs - 1000000 - shift[active]; wave[active].sample(t, a, w); if (!t) { a[0] = a[1] = 0; a[2] = 1; w[0] = w[1] = w[2] = 0; }
    for (int i = 0; i < 3; i++) { v[i] = (int16_t)(a[i] * 2048); v[i + 3] = (int16_t)(w[i] * 16.4f); } };
  fakeSend = [&](const uint8_t* d, int n) { std::vector<uint8_t> b(d, d + n); if (active) b[offsetof(Packet, foot)] = 1; if (rng() % 100 >= 10) air.push_back({fakeUs + 1000 + rng() % 7000, active, b}); };
  hub::setup();
  for (active = 0; active < 2; active++) { clockSkew = skew[active]; boot[active](); }
  std::vector<uint8_t> junk(100, 7);
  for (fakeUs = 0; fakeUs < 12000000; fakeUs += 250) {
    for (active = 0; active < 2; active++) { clockSkew = skew[active]; turn[active](); }
    clockSkew = 0;
    for (size_t i = 0; i < air.size();) if (air[i].due <= fakeUs) { fakeRecv(&from[air[i].who], air[i].b.data(), (int)air[i].b.size()); air.erase(air.begin() + i); } else i++;
    if (fakeUs % 1000000 == 0) { fakeRecv(&from[2], junk.data(), 100); fakeRecv(&from[2], junk.data(), 3); }
    if (fakeUs % 1000 == 0) hub::loop();
    if (fakeUs == 500000) hub::server.get("/start");
  }
  hub::server.get("/stop");
  const std::string json = hub::server.get("/steps.json"), state = hub::server.get("/state"), csv = hub::server.get("/wave.csv");
  int count[2] = {0, 0}; double worst = 0; 
  for (size_t at = 0; (at = json.find("{\"t\":", at)) != std::string::npos; at++) { const double t = atof(json.c_str() + at + 5); const int f = json[json.find("foot\":\"", at) + 7] == 'R';
    const double since = t - 500 - shift[f] / 1000.0, beat = fmod(since - 125 + 125, 250) ; const double err = fabs(beat - 125); worst = std::max(worst, err); count[f]++; }
  printf("左 %d 步、右 %d 步，落地時間最大誤差 %.0f ms\n%s\n", count[0], count[1], worst, state.c_str());
  need(count[0] >= 42 && count[0] <= 44 && count[1] >= 42 && count[1] <= 44, "掉封包仍沒有漏步或多步");
  need(worst <= 12, "兩腳落地時間誤差在 12 ms 內");
  need(state.find("\"clash\":true") == std::string::npos, "正常時不會誤報兩片同腳");
  // 第三片板子也說自己是左腳：步數不變，並提出警告
  Packet twin = {}; twin.magic = MAGIC; twin.group = GROUP; twin.sensorOk = 1; twin.steps = 999;
  fakeUs += 1000; hub::feet[0].lastMs = millis(); fakeRecv(&from[2], (const uint8_t*)&twin, sizeof(twin)); hub::loop();
  need(hub::feet[0].steps < 100 && hub::server.get("/state").find("\"clash\":true") != std::string::npos, "兩片都設成左腳時會警告，且不混在一起");
  need(json.back() == '}' && state.back() == '}', "JSON 完整"); need(std::count(csv.begin(), csv.end(), '\n') == 2401, "波形 CSV 有兩腳各 1200 筆");
  need(csv.find(",1\n") != std::string::npos, "波形有標出落地");
  // 忘記停止：30 分鐘自動停，紀錄保留
  hub::server.get("/start"); fakeUs += 1799000000; hub::loop(); need(hub::recording, "30 分鐘內持續記錄");
  fakeUs += 2000000; hub::loop(); fakeUs += 2000000000;
  const std::string late = hub::server.get("/state"); need(late.find("\"recording\":false,\"full\":true,\"ms\":1801000") != std::string::npos, "忘記停止時 30 分鐘自動停，並顯示已滿");
  // 感測器瞬間斷電：讀得到但全是 0，要報錯；恢復後要自己接回來
  auto good = fakeImu; active = 0; clockSkew = skew[0]; left::nextUs = micros(); fakeImu = [](int16_t* v) { for (int i = 0; i < 6; i++) v[i] = 0; };
  for (int i = 0; i < 400; i++) { fakeUs += 5000; left::loop(); } need(!left::packet.sensorOk, "陀螺儀睡著時會報沒有反應");
  fakeImu = good; for (int i = 0; i < 4; i++) { fakeUs += 5000; left::loop(); } need(left::packet.sensorOk, "陀螺儀恢復後自動接回");
}

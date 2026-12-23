/*
  APEX car: Wi-Fi link for an ESP8266 or ESP32.

  phone <-> Supabase Realtime <-> this board <-> Arduino with the motor shield

  Before uploading:
    1. In the Arduino IDE, install the libraries "WebSockets" (Markus Sattler) and "ArduinoJson" (Benoit Blanchon).
    2. Save the file the app gives you as secrets.h next to this sketch, and fill in your Wi-Fi details.

  Safety: driving stops when no new command arrives for 600 ms. The Arduino also stops by itself if this board goes quiet.
*/
#include <ArduinoJson.h>
#include <WebSocketsClient.h>
#include "secrets.h"
#include "trusted_roots.h"

// ---------- Wiring to the Arduino ----------
#if defined(ESP32)
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#define LINK_RX_PIN 16 // from the Arduino's TX, through a voltage divider
#define LINK_TX_PIN 17 // to the Arduino's RX
#define carLink Serial2
#elif defined(ESP8266)
#include <ESP8266HTTPClient.h>
#include <ESP8266WiFi.h>
#include <WiFiClientSecureBearSSL.h>
// ESP-01 modules only have TX and RX. Uncomment this to use them for the Arduino (this turns the debug messages off).
// #define USE_ESP01
#if defined(USE_ESP01)
#define carLink Serial
#else
#include <SoftwareSerial.h>
#define LINK_RX_PIN 14 // D5, from the Arduino's TX, through a voltage divider
#define LINK_TX_PIN 12 // D6, to the Arduino's RX
SoftwareSerial carLink(LINK_RX_PIN, LINK_TX_PIN);
#endif
#else
#error "Choose an ESP8266 or ESP32 board in the Arduino IDE."
#endif

#if defined(USE_ESP01)
#define LOG(...)
#else
#define LOG(...) Serial.printf(__VA_ARGS__)
#endif

const uint32_t LINK_BAUD = 19200;
const uint32_t LINK_EVERY_MS = 100;
const uint32_t DRIVE_TIMEOUT_MS = 600;     // stop when commands go quiet
const uint32_t CONTROL_HOLD_MS = 1500;     // how long a phone keeps control after it last moved the car
const uint32_t LISTENER_MS = 5000;         // send readings only while an app is open
const uint32_t MOVING_REPORT_MS = 250;
const uint32_t IDLE_REPORT_MS = 1000;
const uint32_t HEARTBEAT_MS = 20000;
const uint32_t RETRY_MS = 5000;
const uint32_t JOIN_MS = 12000;            // how long to wait for a network before looking around again
const char TOPIC[] = "realtime:car:" CAR_ID;

WebSocketsClient socket;
#if defined(ESP8266)
BearSSL::X509List trustedRoots(TRUSTED_ROOTS);
#endif

enum Stage { NEEDS_TOKEN, OPENING, JOINING, LIVE };
Stage stage = NEEDS_TOKEN;
String token;
uint32_t tokenSince = 0, tokenLifeMs = 0;
uint32_t stageSince = 0, retryAt = 0, lastHeartbeat = 0;
bool heartbeatAnswered = true;
uint32_t messageRef = 1;

struct {
  int throttle = 0, steering = 0;
  bool brake = false, horn = false;
  uint32_t session = 0, sequence = 0;
  uint32_t at = 0, movedAt = 0, heardAt = 0;
  bool heard = false, moved = false;
} command;

struct {
  int left = 0, right = 0, speed = -1, battery = -1;
  uint32_t at = 0;
  bool seen = false;
} arduino;

// ---------- Arduino link ----------
uint8_t checksum(const char *text) {
  uint8_t sum = 0;
  while (*text) sum ^= *text++;
  return sum;
}

bool arduinoAlive() { return arduino.seen && millis() - arduino.at < 1000; }

void sendToArduino() {
  static uint32_t last = 0;
  if (millis() - last < LINK_EVERY_MS) return;
  last = millis();
  const bool fresh = stage == LIVE && command.heard && millis() - command.at < DRIVE_TIMEOUT_MS;
  const int flags = fresh ? (command.brake ? 1 : 0) | (command.horn ? 2 : 0) : 1;
  char body[24], line[32];
  snprintf(body, sizeof body, "%d,%d,%d", fresh ? command.throttle : 0, fresh ? command.steering : 0, flags);
  snprintf(line, sizeof line, ">%s*%02X\n", body, checksum(body));
  carLink.print(line);
}

void readArduino() {
  static char buffer[40];
  static uint8_t length = 0;
  static bool reading = false;
  while (carLink.available()) {
    const char c = carLink.read();
    if (c == '<') {
      reading = true;
      length = 0;
    } else if (!reading) {
      continue;
    } else if (c == '\n') {
      buffer[length] = 0;
      reading = false;
      char *star = strchr(buffer, '*');
      if (!star || strlen(star + 1) != 2) continue;
      *star = 0;
      if (strtoul(star + 1, nullptr, 16) != checksum(buffer)) continue;
      int l, r, v, mv;
      if (sscanf(buffer, "%d,%d,%d,%d", &l, &r, &v, &mv) != 4) continue;
      arduino.left = l;
      arduino.right = r;
      arduino.speed = v;
      arduino.battery = mv;
      arduino.at = millis();
      arduino.seen = true;
    } else if (length < sizeof buffer - 1) {
      buffer[length++] = c;
    } else {
      reading = false;
    }
  }
}

// ---------- Supabase ----------
void setStage(Stage next) {
  stage = next;
  stageSince = millis();
}

void sendJson(JsonDocument &message) {
  String text;
  serializeJson(message, text);
  socket.sendTXT(text);
}

/** Drops the connection and tries again after a pause. */
void reconnect(const char *why, bool newToken) {
  LOG("Reconnecting: %s\n", why);
  setStage(NEEDS_TOKEN); // first, so the event from our own disconnect is ignored
  socket.disconnect();
  if (newToken) token = "";
  retryAt = millis() + RETRY_MS;
}

// The socket library can't be disconnected from inside its own event, so events leave a request here.
String dropReason;
bool dropNeedsToken = false;
void requestDrop(const String &why, bool newToken) {
  if (dropReason.length()) return;
  dropReason = why;
  dropNeedsToken = newToken;
}

bool signIn() {
#if defined(ESP32)
  WiFiClientSecure client;
  client.setCACert(TRUSTED_ROOTS);
#else
  BearSSL::WiFiClientSecure client;
  client.setTrustAnchors(&trustedRoots);
#endif
  HTTPClient http;
  http.setTimeout(10000);
  if (!http.begin(client, "https://" SUPABASE_HOST "/auth/v1/token?grant_type=password")) return false;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", SUPABASE_KEY);
  JsonDocument body;
  body["email"] = CAR_EMAIL;
  body["password"] = CAR_PASSWORD;
  String text;
  serializeJson(body, text);
  const int status = http.POST(text);
  if (status != 200) {
    LOG("Sign-in failed (%d). %s\n", status, status == 400 ? "Check the car file: it may have been replaced." : "Will try again.");
    http.end();
    return false;
  }
  JsonDocument filter, reply;
  filter["access_token"] = true;
  filter["expires_in"] = true;
  const DeserializationError error = deserializeJson(reply, http.getString(), DeserializationOption::Filter(filter));
  http.end();
  if (error || !reply["access_token"].is<const char *>()) return false;
  token = reply["access_token"].as<String>();
  tokenSince = millis();
  tokenLifeMs = (reply["expires_in"] | 3600UL) * 1000UL;
  LOG("Signed in as the car\n");
  return true;
}

bool tokenOlderThan(uint8_t percent) {
  return token.isEmpty() || millis() - tokenSince > tokenLifeMs / 100 * percent;
}

void openSocket() {
  static const char url[] = "/realtime/v1/websocket?apikey=" SUPABASE_KEY "&vsn=1.0.0";
#if defined(ESP32)
  socket.beginSslWithCA(SUPABASE_HOST, 443, url, TRUSTED_ROOTS, "");
#else
  socket.beginSslWithCA(SUPABASE_HOST, 443, url, &trustedRoots, "");
#endif
  setStage(OPENING);
}

void joinChannel() {
  JsonDocument message;
  message["topic"] = TOPIC;
  message["event"] = "phx_join";
  message["ref"] = "1";
  message["join_ref"] = "1";
  JsonObject payload = message["payload"].to<JsonObject>();
  payload["access_token"] = token;
  JsonObject config = payload["config"].to<JsonObject>();
  config["private"] = true;
  config["broadcast"]["ack"] = false;
  config["broadcast"]["self"] = false;
  config["presence"]["enabled"] = false;
  sendJson(message);
  setStage(JOINING);
}

void receiveDrive(JsonObjectConst drive) {
  const uint32_t session = drive["s"] | 0UL;
  const uint32_t sequence = drive["n"] | 0UL;
  if (!session || !sequence) return;
  const uint32_t now = millis();
  command.heard = true;
  command.heardAt = now;

  const int throttle = constrain(drive["t"] | 0, -100, 100);
  const int steering = constrain(drive["r"] | 0, -100, 100);
  const bool brake = (drive["b"] | 0) != 0;
  if (session == command.session) {
    if (sequence <= command.sequence) return; // late or repeated
  } else if (!brake && command.moved && now - command.movedAt < CONTROL_HOLD_MS) {
    return; // someone else is driving; only their own phone, or anyone's Stop, gets through
  }
  command.session = session;
  command.sequence = sequence;
  command.throttle = brake ? 0 : throttle;
  command.steering = brake ? 0 : steering;
  command.brake = brake;
  command.horn = (drive["h"] | 0) != 0;
  command.at = now;
  if (!brake && (throttle || steering)) {
    command.moved = true;
    command.movedAt = now;
  }
}

void receiveMessage(uint8_t *data, size_t length) {
  JsonDocument message;
  if (deserializeJson(message, data, length)) return;
  const String event = message["event"] | "";
  const bool ours = strcmp(message["topic"] | "", TOPIC) == 0;
  if (event == "broadcast" && ours && stage == LIVE) {
    if (strcmp(message["payload"]["event"] | "", "drive") == 0) receiveDrive(message["payload"]["payload"].as<JsonObjectConst>());
  } else if (event == "phx_reply" && !ours) {
    heartbeatAnswered = true;
  } else if (event == "phx_reply" && stage == JOINING) {
    if (strcmp(message["payload"]["status"] | "", "ok") == 0) {
      setStage(LIVE);
      LOG("Ready to drive\n");
    } else {
      requestDrop(message["payload"]["response"]["reason"] | "join refused", true);
    }
  } else if (ours && (event == "phx_error" || event == "phx_close")) {
    requestDrop("channel closed", true);
  }
}

void onSocket(WStype_t type, uint8_t *data, size_t length) {
  if (type == WStype_CONNECTED) {
    heartbeatAnswered = true;
    lastHeartbeat = millis();
    joinChannel();
  } else if (type == WStype_DISCONNECTED) {
    if (stage == JOINING || stage == LIVE) requestDrop("connection closed", false);
  } else if (type == WStype_TEXT) {
    receiveMessage(data, length);
  }
}

void sendHeartbeat() {
  if (millis() - lastHeartbeat < HEARTBEAT_MS) return;
  lastHeartbeat = millis();
  if (!heartbeatAnswered) {
    reconnect("no answer from the server", false);
    return;
  }
  heartbeatAnswered = false;
  JsonDocument message;
  message["topic"] = "phoenix";
  message["event"] = "heartbeat";
  message["payload"].to<JsonObject>();
  message["ref"] = String(++messageRef);
  sendJson(message);
}

void sendReadings() {
  static uint32_t last = 0;
  static bool wasMoving = false; // so the report that the car has stopped goes out quickly too
  if (!command.heard || millis() - command.heardAt > LISTENER_MS) return;
  const bool moving = arduino.left || arduino.right || command.throttle || command.steering;
  if (millis() - last < (moving || wasMoving ? MOVING_REPORT_MS : IDLE_REPORT_MS)) return;
  last = millis();
  wasMoving = moving;
  JsonDocument message;
  message["topic"] = TOPIC;
  message["event"] = "broadcast";
  message["ref"] = String(++messageRef);
  message["join_ref"] = "1";
  JsonObject payload = message["payload"].to<JsonObject>();
  payload["type"] = "broadcast";
  payload["event"] = "tel";
  JsonObject readings = payload["payload"].to<JsonObject>();
  const bool alive = arduinoAlive();
  readings["s"] = command.session;
  readings["n"] = command.sequence;
  readings["a"] = millis() - command.at;
  readings["l"] = alive ? arduino.left : 0;
  readings["r"] = alive ? arduino.right : 0;
  if (alive && arduino.speed >= 0) readings["v"] = arduino.speed / 10.0;
  if (alive && arduino.battery >= 0) readings["mv"] = arduino.battery;
  readings["rssi"] = WiFi.RSSI();
  readings["ok"] = alive;
  sendJson(message);
}

// ---------- Wi-Fi ----------
struct Network {
  const char *name;
  const char *password;
};
// First choice first: if the phone's hotspot is on, you want the car on it.
const Network networks[] = {
#if defined(HOTSPOT_SSID)
  {HOTSPOT_SSID, HOTSPOT_PASSWORD},
#endif
  {WIFI_SSID, WIFI_PASSWORD},
};
const int NETWORKS = sizeof networks / sizeof networks[0];
int lastTried = -1;
bool scanning = false;
bool wifiUp = false;
uint32_t joinSince = 0;

/** iPhones use a curly apostrophe in their name, and capitals are easy to get wrong. Treat them all alike. */
String plainName(String name) {
  name.replace("\xE2\x80\x99", "'");
  name.replace("\xE2\x80\x98", "'");
  name.toLowerCase();
  return name;
}

void join(int index, const String &name) {
  LOG("Joining %s\n", name.c_str());
  lastTried = index;
  joinSince = millis();
  WiFi.begin(name.c_str(), networks[index].password);
}

/** Joins a known network, and looks for another one if that fails or drops out. Never holds up the car. */
void keepWifi() {
  if (WiFi.status() == WL_CONNECTED) {
    if (!wifiUp) LOG("Wi-Fi connected\n");
    wifiUp = true;
    return;
  }
  if (wifiUp) { // just dropped: give the same network a moment to come back
    wifiUp = false;
    lastTried = -1;
    joinSince = millis();
  }
  if (!scanning) {
    if (joinSince && millis() - joinSince < JOIN_MS) return;
    if (lastTried >= 0) LOG("Could not join (reason %d: 1 = not found, 4 or 6 = wrong password)\n", (int)WiFi.status());
    WiFi.disconnect();
    WiFi.scanDelete();
    WiFi.scanNetworks(true);
    scanning = true;
    return;
  }
  const int found = WiFi.scanComplete();
  if (found == -1) return; // still looking
  scanning = false;
  LOG("Networks in range: %d\n", found);
  // Take the first known network in range, but not the one that just failed if there is another.
  int pick = -1;
  String pickName;
  for (int i = 0; i < NETWORKS; i++) {
    for (int k = 0; k < found; k++) {
      if (plainName(WiFi.SSID(k)) != plainName(networks[i].name)) continue;
      LOG("  %s, signal %d\n", WiFi.SSID(k).c_str(), (int)WiFi.RSSI(k));
      if (pick < 0 || pick == lastTried) {
        pick = i;
        pickName = WiFi.SSID(k);
      }
      break;
    }
  }
  if (pick < 0) { // none seen: home may be hidden, so try each by name in turn, home first
    pick = lastTried > 0 ? lastTried - 1 : NETWORKS - 1;
    pickName = networks[pick].name;
  }
  join(pick, pickName);
}

void runCloud() {
  keepWifi();
  if (WiFi.status() != WL_CONNECTED) {
    if (stage != NEEDS_TOKEN) reconnect("Wi-Fi lost", false);
    return;
  }
  if (stage == NEEDS_TOKEN) {
    if ((int32_t)(millis() - retryAt) < 0) return;
    // Certificates can only be checked once the clock is right.
    if (time(nullptr) < 1700000000) return;
    if (tokenOlderThan(80) && !signIn()) {
      retryAt = millis() + RETRY_MS;
      return;
    }
    openSocket();
    return;
  }

  socket.loop();
  if (dropReason.length()) {
    const String why = dropReason;
    dropReason = "";
    reconnect(why.c_str(), dropNeedsToken);
    return;
  }
  if (stage != LIVE) {
    if (millis() - stageSince > 20000) reconnect("no connection", false);
    return;
  }
  sendHeartbeat();
  if (stage != LIVE) return;
  sendReadings();
  // Renew the hourly sign-in while parked if possible; near the end, do it regardless (the car stops for a few seconds).
  const bool parked = !command.moved || millis() - command.movedAt > 10000;
  if (tokenOlderThan(parked ? 80 : 97)) {
    reconnect("renewing sign-in", true);
    retryAt = millis();
  }
}

void setup() {
#if !defined(USE_ESP01)
  Serial.begin(115200);
#endif
#if defined(ESP32)
  carLink.begin(LINK_BAUD, SERIAL_8N1, LINK_RX_PIN, LINK_TX_PIN);
#else
  carLink.begin(LINK_BAUD);
#endif
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
#if defined(ESP32)
  WiFi.setSleep(false); // power saving adds up to a second of delay
#else
  WiFi.setSleepMode(WIFI_NONE_SLEEP);
#endif
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  socket.onEvent(onSocket);
  socket.setReconnectInterval(RETRY_MS);
  LOG("\nLooking for Wi-Fi\n");
}

void loop() {
  readArduino();
  runCloud();
  sendToArduino();
  delay(1);
}

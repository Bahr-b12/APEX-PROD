/*
  APEX car: motor controller for an Arduino Uno, Nano or Mega with an L293D motor shield.

  The ESP Wi-Fi board sends one line every 100 ms:   ><throttle>,<steering>,<flags>*<checksum>
     throttle and steering are -100..100; flag 1 = brake, flag 2 = horn.
  This board answers each good line with:            <<left>,<right>,<speed>,<battery>*<checksum>
     left and right are -100..100; speed is in 0.1 km/h and battery in mV, or -1 with no sensor.

  If good lines stop for 400 ms, the car brakes on its own.

  Wheel test: open the Serial Monitor at 115200 baud, lift the car, and send 1, 2, 3 or 4 to spin that motor forward.
  No extra libraries are needed.
*/
enum Side : uint8_t { SIDE_NONE, SIDE_LEFT, SIDE_RIGHT };
#include "config.h"
#if USE_STEERING_SERVO
#include <Servo.h>
Servo steeringServo;
#endif

#if defined(LINK_ON_USB) // bench testing only
#define carLink Serial
#define LINK_BAUD 19200
#elif defined(__AVR_ATmega2560__) || defined(__AVR_ATmega1280__)
#define carLink Serial1
#define LINK_BAUD 19200
#else
#include <SoftwareSerial.h>
SoftwareSerial carLink(LINK_RX_PIN, LINK_TX_PIN);
#define LINK_BAUD 19200
#endif

const uint16_t LINK_TIMEOUT_MS = 400;
const uint16_t BRAKE_MS = 300;
const uint8_t RAMP_STEP = 4; // percent per 10 ms, so full power takes a quarter of a second

// L293D shield: a 74HC595 shift register sets directions, and one PWM pin sets each motor's power.
const uint8_t LATCH_PIN = 12, CLOCK_PIN = 4, ENABLE_PIN = 7, DATA_PIN = 8;
const uint8_t PWM_PINS[4] = {11, 3, 6, 5};
const uint8_t FORWARD_BIT[4] = {2, 1, 5, 0};
const uint8_t BACKWARD_BIT[4] = {3, 4, 7, 6};
const Side SIDES[4] = MOTOR_SIDES;
const bool REVERSED[4] = MOTOR_REVERSED;

int8_t targetLeft = 0, targetRight = 0; // what the driver wants
int8_t left = 0, right = 0;             // what the motors get
int8_t steering = 0;
bool braking = true;
uint32_t brakeStarted = 0;
uint32_t lastGoodLine = 0;
bool linkAlive = false;
uint8_t testMotor = 0;
uint32_t testStarted = 0;

void horn(bool on) {
#if HAS_HORN
  digitalWrite(HORN_PIN, on ? HIGH : LOW);
#else
  (void)on;
#endif
}

void writeDirections(uint8_t bits) {
  static int16_t previous = -1;
  if (previous == bits) return;
  previous = bits;
  digitalWrite(LATCH_PIN, LOW);
  shiftOut(DATA_PIN, CLOCK_PIN, MSBFIRST, bits);
  digitalWrite(LATCH_PIN, HIGH);
}

uint8_t powerToPwm(int8_t power) {
  return power == 0 ? 0 : map(abs(power), 1, 100, MIN_PWM, 255);
}

void applyMotors() {
  uint8_t bits = 0;
  uint8_t pwm[4];
  // Both direction bits low with the outputs on shorts the motor, which is a brake. Then let go.
  const bool holdBrake = braking && millis() - brakeStarted < BRAKE_MS;
  for (uint8_t i = 0; i < 4; i++) {
    int8_t power = SIDES[i] == SIDE_LEFT ? left : SIDES[i] == SIDE_RIGHT ? right : 0;
    if (testMotor) power = testMotor == i + 1 ? 60 : 0;
    if (REVERSED[i]) power = -power;
    if (power > 0) bits |= bit(FORWARD_BIT[i]);
    if (power < 0) bits |= bit(BACKWARD_BIT[i]);
    pwm[i] = holdBrake && !testMotor && SIDES[i] != SIDE_NONE ? 255 : powerToPwm(power);
  }
  writeDirections(bits);
  for (uint8_t i = 0; i < 4; i++) analogWrite(PWM_PINS[i], pwm[i]);
}

void brake() {
  targetLeft = targetRight = left = right = 0;
  if (!braking) brakeStarted = millis();
  braking = true;
}

void drive(int throttle, int steer) {
#if USE_STEERING_SERVO
  steering = steer;
  const int l = throttle, r = throttle;
#else
  // Like a real car, reversing with the wheel turned swings the nose the other way.
  if (throttle < 0) steer = -steer;
  int l = throttle + steer;
  int r = throttle - steer;
  const int largest = max(abs(l), abs(r));
  if (largest > 100) {
    l = l * 100L / largest;
    r = r * 100L / largest;
  }
#endif
  targetLeft = l;
  targetRight = r;
  if (l || r) braking = false;
}

int8_t ramp(int8_t from, int8_t to) {
  return from + constrain(to - from, -RAMP_STEP, RAMP_STEP);
}

uint8_t checksum(const char *text) {
  uint8_t sum = 0;
  while (*text) sum ^= *text++;
  return sum;
}

#if HAS_SPEED_SENSOR
volatile uint16_t pulses = 0;
void countPulse() { pulses++; }
#endif

int readSpeed() { // 0.1 km/h
#if HAS_SPEED_SENSOR
  static uint32_t since = 0;
  static int speed = 0;
  const uint32_t elapsed = millis() - since;
  if (elapsed >= 300) {
    noInterrupts();
    const uint16_t count = pulses;
    pulses = 0;
    interrupts();
    since += elapsed;
    speed = (float)count / PULSES_PER_WHEEL_TURN * WHEEL_CIRCUMFERENCE_MM / elapsed * 36;
  }
  return speed;
#else
  return -1;
#endif
}

int readBattery() { // mV
#if HAS_BATTERY_SENSOR
  static float smooth = 0;
  const float now = analogRead(BATTERY_PIN) * 5000.0 / 1023 * (BATTERY_R_TOP + BATTERY_R_BOTTOM) / BATTERY_R_BOTTOM;
  smooth = smooth == 0 ? now : smooth * 0.9 + now * 0.1;
  return smooth;
#else
  return -1;
#endif
}

void answer() {
  char body[32];
  snprintf(body, sizeof body, "%d,%d,%d,%d", left, right, readSpeed(), readBattery());
  char line[40];
  snprintf(line, sizeof line, "<%s*%02X\n", body, checksum(body));
  carLink.print(line);
}

void handleLine(char *line) {
  char *star = strchr(line, '*');
  if (!star || strlen(star + 1) != 2) return;
  *star = 0;
  if (strtoul(star + 1, nullptr, 16) != checksum(line)) return;
  int throttle, steer, flags;
  if (sscanf(line, "%d,%d,%d", &throttle, &steer, &flags) != 3) return;
  if (abs(throttle) > 100 || abs(steer) > 100) return;

  lastGoodLine = millis();
#if !defined(LINK_ON_USB)
  if (!linkAlive) Serial.println(F("Wi-Fi board connected"));
#endif
  linkAlive = true;
  testMotor = 0;
  horn(flags & 2);
  if (flags & 1) brake();
  else drive(throttle, steer);
  answer();
}

void readLink() {
  static char buffer[24];
  static uint8_t length = 0;
  static bool reading = false;
  while (carLink.available()) {
    const char c = carLink.read();
    if (c == '>') { // a new line always starts fresh, so a damaged one can't spoil the next
      reading = true;
      length = 0;
    } else if (!reading) {
      continue;
    } else if (c == '\n') {
      buffer[length] = 0;
      reading = false;
      handleLine(buffer);
    } else if (length < sizeof buffer - 1) {
      buffer[length++] = c;
    } else {
      reading = false;
    }
  }
}

void setup() {
  // Set the shield to "off" before switching its outputs on.
  pinMode(ENABLE_PIN, OUTPUT);
  digitalWrite(ENABLE_PIN, HIGH);
  pinMode(LATCH_PIN, OUTPUT);
  pinMode(CLOCK_PIN, OUTPUT);
  pinMode(DATA_PIN, OUTPUT);
  for (uint8_t pin : PWM_PINS) {
    pinMode(pin, OUTPUT);
    digitalWrite(pin, LOW);
  }
  writeDirections(0);
  digitalWrite(ENABLE_PIN, LOW);
#if HAS_HORN
  pinMode(HORN_PIN, OUTPUT);
#endif
#if USE_STEERING_SERVO
  steeringServo.write(SERVO_CENTRE);
  steeringServo.attach(10);
#endif
#if HAS_SPEED_SENSOR
  pinMode(2, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(2), countPulse, FALLING);
#endif
#if !defined(LINK_ON_USB)
  Serial.begin(115200);
  Serial.println(F("APEX motor controller. Lift the car and send 1-4 to test a wheel."));
#endif
  carLink.begin(LINK_BAUD);
}

void loop() {
  readLink();

  if (linkAlive && millis() - lastGoodLine > LINK_TIMEOUT_MS) {
    linkAlive = false;
    horn(false);
    brake();
#if !defined(LINK_ON_USB)
    Serial.println(F("Wi-Fi board lost"));
#endif
  }

#if !defined(LINK_ON_USB)
  if (Serial.available()) {
    const char c = Serial.read();
    if (c >= '1' && c <= '4' && !linkAlive) {
      testMotor = c - '0';
      testStarted = millis();
      Serial.print(F("Spinning M"));
      Serial.println(testMotor);
    }
  }
#endif
  if (testMotor && millis() - testStarted > 1000) testMotor = 0;

  static uint32_t lastRamp = 0;
  if (millis() - lastRamp >= 10) {
    lastRamp = millis();
    left = ramp(left, targetLeft);
    right = ramp(right, targetRight);
    applyMotors();
#if USE_STEERING_SERVO
    steeringServo.write(SERVO_CENTRE + steering * SERVO_RANGE / 100);
#endif
  }
}

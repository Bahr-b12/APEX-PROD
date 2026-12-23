#pragma once
// ---------- Match these to your car ----------

// Which side of the car each L293D shield terminal drives: SIDE_LEFT, SIDE_RIGHT or SIDE_NONE.
//                                 M1         M2          M3          M4
#define MOTOR_SIDES {      SIDE_LEFT, SIDE_LEFT, SIDE_RIGHT, SIDE_RIGHT }

// Set a motor to true if it spins backwards in the wheel test (or swap its two wires).
#define MOTOR_REVERSED {       false,     false,      false,      false }

// The weakest power (0-255) that still turns the wheels. Raise it if the car hums but does not move.
#define MIN_PWM 80

// Steering: 0 = turn by running the two sides at different speeds.
//           1 = a servo on the shield's SERVO_1 plug (pin 10) turns the front wheels.
#define USE_STEERING_SERVO 0
#define SERVO_CENTRE 90
#define SERVO_RANGE 30 // degrees each way; make it negative if the wheels turn the wrong way

// ---------- Wi-Fi board link ----------
// Uno and Nano: A5 receives from the ESP's TX, A2 sends to the ESP's RX through a voltage divider.
// This car's distance and obstacle sensors are on A0, A1, A3 and A4, so nothing here may drive those pins.
// Mega: uses Serial1 instead (19 = RX, 18 = TX).
#define LINK_RX_PIN A5
#define LINK_TX_PIN A2

// ---------- Optional parts ----------
// Horn: an active buzzer from HORN_PIN to GND. Pick a free pin before switching it on.
#define HAS_HORN 0
#define HORN_PIN 9

// Battery reading: battery + to a resistor (top), to BATTERY_PIN, to another resistor (bottom), to GND.
// Needs a free analog pin (A0-A5 are all in use on this car). Keep it below 5 V: 20k over 10k is safe up to 15 V.
#define HAS_BATTERY_SENSOR 0
#define BATTERY_PIN A0
#define BATTERY_R_TOP 20000.0
#define BATTERY_R_BOTTOM 10000.0

// Wheel speed: slotted disc sensor output on pin 2.
#define HAS_SPEED_SENSOR 0
#define PULSES_PER_WHEEL_TURN 20
#define WHEEL_CIRCUMFERENCE_MM 204 // a 65 mm wheel

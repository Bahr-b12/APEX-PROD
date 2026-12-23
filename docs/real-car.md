# Drive the real car

[Back to APEX Drive](../README.md)

```
iPhone app  <->  Supabase Realtime  <->  ESP board  <->  Arduino + L293D shield  <->  motors
```

## 1. Wire the two boards

Disconnect the motor battery first.

| Arduino Uno / Nano | ESP8266 (NodeMCU, Wemos) | ESP32 | Notes |
| --- | --- | --- | --- |
| A5 (receives) | D6 | GPIO17 | Direct wire |
| A2 (sends) | D5 | GPIO16 | **Through a divider:** A2 – 1 kΩ – ESP pin – 2 kΩ – GND. The ESP pin is damaged by 5 V. |
| GND | GND | GND | Required |

- **Mega:** use pin 19 instead of A5, and pin 18 instead of A2.
- **ESP-01 module:** use its TX and RX pins, and uncomment `USE_ESP01` in `apex_car_wifi.ino`. Unplug both wires while uploading.
- This car's distance and obstacle sensors use A0, A1, A3 and A4. To use other pins, change `LINK_RX_PIN` and `LINK_TX_PIN` in the Arduino's `config.h`.
- The horn is off because its old pin (A3) belongs to a sensor. To add a buzzer, pick a free pin and set `HAS_HORN` to 1.
- Give the ESP a steady supply of its own (5 V to VIN/5V, or 3.3 V for an ESP-01). The Uno's 3.3 V pin is too weak for Wi-Fi.
- Two 18650 cells (up to 8.4 V) can power the Uno through the shield's **PWR** jumper. Remove the jumper for a motor battery above 12 V.

## 2. Upload to the Arduino

1. Open `firmware/apex_car_arduino/apex_car_arduino.ino` in the Arduino IDE, choose your board, and upload. It needs no extra libraries.
2. **Lift the car so the wheels are off the ground.** Open the Serial Monitor at 115200 baud and send `1`, `2`, `3` and `4`. Each spins one motor.
3. In `config.h`, set which side each motor is on (`MOTOR_SIDES`) and flip any that spin backwards (`MOTOR_REVERSED`). Upload again.

Battery, wheel-speed and steering-servo support are also in `config.h`, switched off until you fit the parts. Without a wheel-speed sensor the app shows motor power, not km/h.

## 3. Pair and upload to the ESP

Do this part in the app on your computer, so the file is easy to copy.

1. Create an account, confirm the email, sign in, and add your car.
2. Copy the file the app shows into `firmware/apex_car_wifi/secrets.h`, and fill in your Wi-Fi name and password (2.4 GHz network). Keep this file private; Git already ignores it. To drive away from home, also add your phone hotspot with `HOTSPOT_SSID` and `HOTSPOT_PASSWORD`, as shown in `secrets.example.h`. The car prefers the hotspot whenever it is on. On an iPhone, turn on **Maximize Compatibility**.
3. In the Arduino IDE, install the board package and two libraries:
   - Board manager URL for ESP8266: `https://arduino.esp8266.com/stable/package_esp8266com_index.json`. ESP32 is listed as **esp32 by Espressif**.
   - Libraries: **WebSockets** by Markus Sattler and **ArduinoJson** by Benoit Blanchon.
4. Upload `firmware/apex_car_wifi/apex_car_wifi.ino`. The Serial Monitor at 115200 baud should end with `Ready to drive`.

## 4. Put the app on your iPhone

Open **https://apex-drive-peach.vercel.app/app.html** in **Safari**, tap **Share**, then **Add to Home Screen**. On Android, use **Install app** in Chrome.

First drive: wheels off the ground, power limit at 30%, and try **Stop** before anything else.

## How it stops

| What goes wrong | What stops the car |
| --- | --- |
| You let go, press **Stop**, switch apps, or lock the phone | The app sends a stop |
| The phone loses signal or its battery dies | The ESP stops after 0.6 s without a command |
| The ESP loses Wi-Fi, crashes, or a wire comes loose | The Arduino brakes after 0.4 s |

This is a hobby car controlled over the internet, with a delay of roughly 0.1–0.3 s. Keep it in sight, away from people, stairs and roads.

## If something is wrong

| The app says | Check |
| --- | --- |
| Car is offline | ESP power, Wi-Fi details, and its Serial Monitor. `Sign-in failed (400)` means the car file was replaced: make a new one in car settings. |
| Arduino isn't answering | The A5/A2 wires (they cross over), shared GND, and Arduino power |
| Ready to drive, but it only hums | Raise `MIN_PWM` in the Arduino's `config.h`, or charge the battery |

To publish a new version of the app, run `npm run build`, then `npx vercel deploy dist --prod --project apex-drive`.

To test the app without the car, run `node scripts/virtual-car.mjs`. It uses the same `secrets.h` and prints what the motors would do.

## Supabase

- Project: `apex-drive`. Schema: `supabase/migrations`. Pairing function: `supabase/functions/car-device`.
- Each car has its own login and private channel. Only that car and its owner can join it.
- The free plan includes 2 million Realtime messages a month, about 20 hours of continuous driving. A parked car with the app closed sends nothing.

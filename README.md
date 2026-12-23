# APEX Drive

**A voice-controlled vehicle simulator for a simulation-first IoT project.**

APEX Drive runs the vehicle, the canyon circuit, and the control dashboard in your browser. Use it to see how a spoken command becomes a driving action and how the vehicle reports its state. The simulation is the first stage of the project. A connected hardware vehicle is a future milestone.

[Quick start](#quick-start) · [Controls and commands](docs/controls.md) · [Architecture](docs/architecture.md) · [Design sketchbook (PDF)](docs/APEX_sketchbook.pdf)

![APEX Drive dashboard showing a 3D car on a canyon circuit, a speed display and minimap, the lane assist toggle, and the voice control panel.](docs/apex-dashboard.jpg)

## What you can test

- **Continuous voice control.** Start the mic once, then say successive commands such as “drive at forty” and “brake.” You can also type the same commands.
- **Lane Assist.** Toggle lane centering from the dashboard or by voice. Manual steering takes priority, and you control throttle and braking.
- **Vehicle behavior and feedback.** Watch live speed, gear, track position, and assist status. Switch between chase, hood, and wide cameras.
- **Track themes.** Switch the scenery between Desert Run, Alpine Pass, Forest Rally, Neon Night, and Ember Ridge from the theme menu, with **T**, or by saying “snow theme.” The road and physics stay the same.
- **Sound effects.** A synthesized engine follows speed and gear changes, with tyre squeal when braking, road rumble that gets rougher off track, a horn (**H** or “honk”), and chimes for Lane Assist and themes. Press **M** to mute.
- **Hardware build guide.** The **Build the car** page lists every part of the physical car, its role, the wiring and power diagrams, and how each simulator feature works on hardware.
- **Optional OpenRouter interpretation.** Common commands work without an API key. OpenRouter’s free router can classify unfamiliar phrasing when you add a key.

## Drive the real car

**`3d.html`** is a 3D guide to the physical car: take it apart, trace every wire, drive a model that follows the car's own rules, and read how each part works. Its text and wiring data are in [`src/anatomy/parts.js`](src/anatomy/parts.js).

**`app.html`** is the phone app for the physical car: an installable web app that drives an Arduino with an L293D motor shield through Supabase Realtime and an ESP Wi-Fi board. [Set up the real car](docs/real-car.md)

## Quick start

Use **Node.js 22.12 or newer** and a WebGL-capable browser. Use Chrome for the microphone, or use typed commands and keyboard or touch controls.

**Windows** — Double-click `Start.cmd` in the project folder. It installs dependencies if needed and opens the simulator. Keep the command window open while you use it.

**Terminal**

```sh
git clone https://github.com/Bahr-b12/APEX.git
cd APEX
npm ci
npm run dev
```

Open the URL Vite prints, usually `http://127.0.0.1:5173/`. On Windows PowerShell, use `npm.cmd` if the shell blocks `npm.ps1`.

### Try it in under a minute

1. Select **Start listening** or press **V**, then allow microphone access.
2. Say **“Lane assist on,”** then **“Drive at forty.”** Watch the speed rise and Lane Assist change from **Standby** to **Steering**.
3. Say **“Brake”** and watch the speed return to zero. Say **“Stop listening”** to turn off the mic.

Use **W / S** for throttle and reverse, **A / D** to steer, **Space** to brake, **L** for Lane Assist, **C** to change camera, **T** to change the track theme, and **R** to reset. The simulation caps forward speed at **200 km/h on track** and **53 km/h off track**.

### Enable OpenRouter

Create an API key, select **Add key** in the simulator, and paste the key into the dialog. Try “give it a little more gas.” The app keeps the key in the current tab’s memory and sends unmatched command text to `openrouter/free` when a key is present. Browser speech recognition handles audio and may use the browser’s online speech service. [Create an OpenRouter key](https://openrouter.ai/keys) · [Free models router](https://openrouter.ai/openrouter/free)

### Build and preview

```sh
npm run build
npm run preview
```

Vite writes the production bundle to `dist/`. The scene is built with [Three.js](https://threejs.org/), and the microphone uses the browser’s [Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition).

## Next IoT milestone

Define a shared command and telemetry interface so the dashboard can test command acknowledgment, latency, and reconnect behavior against a simulated device. A later device adapter can use the same interface for hardware. [Architecture and proposed device interface](docs/architecture.md#next-iot-milestone)

## Author

Developed by [Abdallah Behairy](https://www.linkedin.com/in/abdallah-behairy).

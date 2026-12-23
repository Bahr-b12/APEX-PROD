# APEX Drive architecture

[Back to APEX Drive](../README.md) · [Controls and commands](controls.md) · [Design sketchbook (PDF)](APEX_sketchbook.pdf)

## What runs today

The Vite app runs the dashboard and vehicle simulation in a single browser tab. Voice, typed text, and command buttons share a command dispatcher. The frame loop reads keyboard and touch input directly so manual driving responds continuously.

```mermaid
flowchart LR
    Mic[Microphone] --> Speech[Browser speech recognition]
    Speech --> Parser[Built-in parser]
    Text[Typed text and command buttons] --> Parser
    Parser -->|Known command| Action[Validated action]
    Parser -->|Unmatched text with key| Router[OpenRouter free router]
    Router -->|Validated response| Action
    Action --> Vehicle[Simulated vehicle]
    Manual[Keyboard and touch] --> Vehicle
    Vehicle --> View[Three.js scene]
    Vehicle --> Telemetry[Dashboard telemetry]
```

| File | Responsibility |
| --- | --- |
| [`index.html`](../index.html) and [`src/style.css`](../src/style.css) | Dashboard, camera and assist controls, microphone panel, and API-key dialog |
| [`src/main.js`](../src/main.js) | Input events, microphone lifecycle, command dispatch, and telemetry rendering |
| [`src/commands.js`](../src/commands.js) | Local command matching, optional OpenRouter request, and validation of action parameters |
| [`src/simulation.js`](../src/simulation.js) | Frame loop, throttle and braking, vehicle pose, camera modes, and telemetry callback |
| [`src/track.js`](../src/track.js) and [`src/car.js`](../src/car.js) | Procedural terrain, track surface and centerline, vehicle geometry |
| [`src/lane-assist.js`](../src/lane-assist.js) | Lane selection and look-ahead steering correction |
| [`src/themes.js`](../src/themes.js) | Track theme presets: sky, fog, lighting, terrain, road, and scenery colors |
| [`build.html`](../build.html), [`src/build.js`](../src/build.js), and [`src/build.css`](../src/build.css) | Hardware build guide: parts, wiring and power diagrams, pin map, and MQTT messages |
| [`3d.html`](../3d.html) and [`src/anatomy/`](../src/anatomy) | 3D guide to the real car: model, part explanations and wiring, and a stand-in for the control chain |

## Command lifecycle

1. The browser delivers final speech transcripts while hands-free mode is active. Typed text uses the same dispatcher. The app processes one action per utterance.
2. The local parser handles known phrases and quantities. An unrecognized phrase can go to OpenRouter if a key is present. The response must map to an allowed action such as `speed`, `brake`, `lane-on`, or `camera`.
3. The dispatcher applies the action to the simulator. A newer command or manual driving input cancels a pending OpenRouter lookup, and an outdated response is ignored.
4. The simulator returns feedback such as `Target speed 40 km/h`. The speed display updates separately as the frame loop accelerates the car toward that target.

For example, “Drive at forty” becomes `{ "action": "speed", "kmh": 40 }`. The display shows the actual simulated speed. The command panel shows the recognized or typed phrase and the result.

Browser speech recognition may use an online speech service. APEX sends command text to OpenRouter only for a fallback lookup with a key present. The key stays in tab memory until removed, reloaded, or closed.

## Simulation and Lane Assist

The road is sampled from a closed spline. The simulation queries the nearest track sample to estimate road distance and the surface height. The frame loop integrates speed, yaw, and position. The dashboard receives speed, gear, on-track status, assist status, and position through a telemetry callback.

For Lane Assist, the controller picks the current side of the centerline and aims at a point farther along that lane. The look-ahead grows with speed, and pure pursuit turns the target point into a yaw-rate correction. Keyboard, touch, and timed voice steering take priority. Assist falls back to standby while stopped, reversing, off track, or poorly aligned to the road.

## Next IoT milestone

The following describes the proposed device interface for a later prototype. Today, commands and telemetry travel directly between browser modules.

| Message | Proposed fields | Purpose |
| --- | --- | --- |
| Command | `commandId`, `action`, `parameters` | Correlate a request with its outcome |
| Acknowledgment | `commandId`, `status`, `reason` | Report acceptance, application, or rejection |
| Telemetry | `speedKmh`, `laneAssist`, `updatedAt` | Report vehicle state independently of command acknowledgments |

Start by implementing this interface in a simulated device adapter. Verify a successful command, an invalid request, a delayed acknowledgment, and a dropped connection. An MQTT adapter can later connect a physical prototype through the same dashboard interface.

Keep “command applied” and “target reached” observable as separate events. For example, a target-speed command can be acknowledged immediately while telemetry shows the vehicle still accelerating.

# Controls and commands

[Back to APEX Drive](../README.md) · [Architecture](architecture.md) · [Design sketchbook (PDF)](APEX_sketchbook.pdf)

## Input controls

| Control | Keyboard | On-screen equivalent |
| --- | --- | --- |
| Throttle | **W** or **↑** | Hold **Throttle** |
| Reverse | **S** or **↓** | Hold **Reverse** |
| Steer | **A / D** or **← / →** | Hold **A / D** |
| Brake | **Space** | Hold **Brake** |
| Lane Assist | **L** | Select **Lane assist** |
| Change camera | **C** | Select the current camera name to cycle through **Chase**, **Hood**, and **Wide** |
| Change track theme | **T** | Select the theme name to pick **Desert Run**, **Alpine Pass**, **Forest Rally**, **Neon Night**, or **Ember Ridge** |
| Horn | **H** (hold) | Select **Horn** |
| Sound on or off | **M** | Select the speaker icon |
| Reset vehicle | **R** | Select **Reset car** |
| Toggle microphone | **V** | Select **Start listening** or **Stop listening** |

The simulator holds a voice-commanded target speed until a new command or manual throttle, reverse, or brake input replaces it. Keyboard and touch steering also override timed voice steering. Keyboard driving shortcuts are inactive while typing in the command field or OpenRouter key dialog.

## Try these phrases

Select **Start listening** in a browser with speech recognition, such as Chrome, and grant microphone permissions. Pause briefly between English commands. You can also enter any of these phrases in the command box.

| Say or type | Simulator action |
| --- | --- |
| `Accelerate` or `Go faster` | Raise the forward target by about 30 km/h |
| `Drive at forty` or `Set speed to 60 km/h` | Set a forward target; `Drive at 25 mph` is converted to km/h |
| `Max speed` or `Drive at two hundred` | Set the top forward target of 200 km/h |
| `Slow down` | Reduce current speed by about 20 km/h |
| `Brake` or `Stop` | Brake the car to a stop |
| `Reverse` or `Back up` | Command a reverse target of 20 km/h |
| `Turn left` or `Turn right for two seconds` | Steer for one second by default, or for a bounded requested duration |
| `Lane assist on` or `Lane assist off` | Toggle lane centering |
| `Hood camera`, `Wide camera`, or `Change camera` | Select a camera or cycle views |
| `Snow theme`, `Switch to night`, or `Change theme` | Change the track scenery or cycle to the next theme |
| `Honk` or `Sound the horn` | Sound the horn |
| `Reset car` | Return the car to the starting position |
| `Stop listening` | Turn off the microphone |

Forward speed is capped at 200 km/h on the circuit and 53 km/h off track. Timed turns are clamped to 0.25–3 seconds. Lane Assist steers while the car is moving forward and aligned with the road. The toggle reports **Standby** while it is enabled but ineligible, **Steering** while active, and **Override** during manual or voice steering.

## When a command fails

- **Nothing appears under Last Command.** Confirm the mic is listening and the browser has permission. Use the command box to verify the action independently of transcription.
- **The transcript is different from what you said.** Try a short built-in phrase such as “brake,” or type it. The app listens for English. Switching away from the tab ends the listening session.
- **OpenRouter is rate limited or unavailable.** Use a built-in command from the table. OpenRouter handles only unmatched phrases after you provide a key.
- **The 3D view is unavailable.** Enable WebGL or open the simulator in a WebGL-capable browser, then reload.

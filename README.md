# SAMANVAY-HIL-Sim

**Hardware-in-the-Loop (HIL) Testbed Simulator for SAMANVAY: Verified-Actuation Railway Disruption Response**  
*IIT Bombay Physical AI Hackathon 2026 — Team Code Sapiens*

> **TRL 3 — Interactive Hardware-in-the-Loop Simulator (Pre-Hardware Bench Validation)**  
> All telemetry displayed in this browser simulator is **Simulated Run Telemetry** evaluated against our physical hardware targets (`<400ms` solver wall-time, `<1.5s` end-to-end closed-loop actuation). No simulated metric is claimed as a physical bench measurement.

- **Core Corridor Optimization Digital Twin:** [https://samanvay-swart.vercel.app/](https://samanvay-swart.vercel.app/)

---

## Verified-Actuation Closed Loop

SAMANVAY complements our corridor-level optimization digital twin by validating the physical safety loop required before driving real track relays and servos on our 1:87 HO-scale hardware bench:

```text
  1. PERCEIVE (ESP32 #1 + RPi 5 Cam v3 -> 2-of-3 Sensor Voting)
         │
         ▼
  2. DECIDE   (CP-SAT Planner  --->  Independent Safety Invariant Checker)
         │
         ▼
  3. ACT      (Local Mosquitto MQTT -> ESP32 #2: MG90S Servo, 12V Relay, Signal LEDs)
         │
         ▼
  4. VERIFY   (Reed Switch + IR Occupancy + Heartbeat Reconciliation -> FAIL-SAFE on mismatch)
```

---

## Modular Simulation Architecture (`src/sim/`)

Every stage of the hardware-in-the-loop architecture is isolated in `src/sim/` so reviewers can inspect each hardware boundary independently:

| Simulation Module | Physical Bench Component | Responsibility |
| --- | --- | --- |
| [`src/sim/types.ts`](src/sim/types.ts) | System Contracts & Payloads | Strongly typed hardware sensor structs, MQTT topics/packets, CP-SAT plan, invariant rules, actuator commands, and reconciliation states. |
| [`src/sim/mqttBus.ts`](src/sim/mqttBus.ts) | Local Mosquitto MQTT Broker (`192.168.1.x:1883`) | Simulates local pub/sub topics (`samanvay/sensors/esp32_1`, `samanvay/vision/rpi5`, `samanvay/cmd/esp32_2`, `samanvay/feedback/esp32_2`, `samanvay/system/heartbeat`), LAN latency jitter (ms), QoS, and hard link-drop injection. |
| [`src/sim/esp32Sensors.ts`](src/sim/esp32Sensors.ts) | ESP32 #1 + RPi 5 + Pi Camera Module 3 | Models Float Switch, HC-SR04 ultrasonic water level (`cm`), MPU6050 3-axis vibration (`g`), IR Break-Beam, and RPi 5 visual obstacle confidence + explicit `Hazard Cleared` verification sweep. |
| [`src/sim/fusion.ts`](src/sim/fusion.ts) | Edge Perception Fusion | Confidence-based **2-of-3 Sensor Voting** across Hydro/Level (`Float + HC-SR04`), Kinetic/Beam (`MPU6050 + IR`), and Vision (`RPi 5 Cam v3`). Suppresses any single noisy sensor (`1/3`) without triggering block isolation. |
| [`src/sim/plannerAndChecker.ts`](src/sim/plannerAndChecker.ts) | Laptop Digital Twin (CP-SAT + Safety Gate) | Two strictly separated modules: `computeResponsePlan()` (block isolation, shadow-block locking, Track A -> B reroute) and `independentInvariantChecker()` (validates no conflicting routes, no turnout under occupied block, Signal RED before power cut, no unverified block release). |
| [`src/sim/esp32Actuators.ts`](src/sim/esp32Actuators.ts) | ESP32 #2 + Turnout + Relay + Signals + Reed Switch | Models MG90S turnout servo (`~350ms` throw between `0°` and `42°`), 12V Track A block relay (`12.0V` / `0.0V`), Red/Green signal LEDs, physical Reed Switch position feedback, and IR train occupancy zones. |
| [`src/sim/reconciler.ts`](src/sim/reconciler.ts) | Digital Twin State Reconciler | Continuously compares Commanded/Expected state vs Observed Hardware Feedback. Any mismatch (jammed servo, Reed discrepancy, lost MQTT heartbeat) triggers immediate **FAIL-SAFE** (all signals RED, cut unsafe power, lock block release, halt train). |
| [`src/sim/trackGeometry.ts`](src/sim/trackGeometry.ts) & [`src/sim/hilEngine.ts`](src/sim/hilEngine.ts) | 1:87 HO-Scale Bench & Loop Orchestrator | Smooth arc-length spline kinematics for Track A / Track B reroute loop and deterministic 20 Hz closed-loop coordinator. |

---

## Live Judge Fault-Injection Scenarios

1. **Inject Flood (Track A):** Triggers Float Switch + HC-SR04 rising water (`>6 cm`) + MPU6050 surge vibration (`2/3 CONFIRMED`). Cuts Track A 12V power, sets Signal A `RED`, throws MG90S turnout to `TRACK_B`, verifies via Reed Switch, and diverts the HO train onto Track B.
2. **Place Track Debris:** Trips IR Break-Beam + RPi 5 Pi Camera Module 3 (`~93%` debris confidence), isolating Track A.
3. **Inject False Single Sensor (1-of-3):** Spikes only a single sensor (`MPU6050`, `IR_BEAM`, `HC_SR04`, or `PI_CAM`). Demonstrates **2-of-3 voting suppression** — train keeps running cleanly without false isolation.
4. **Jam Turnout Servo (Live Fault):** Commands `TRACK_B` while locking physical MG90S blade & Reed Switch at `TRACK_A`. Reconciliation catches `DISCREPANCY -> FAIL-SAFE`, locking signals `RED` and halting the train.
5. **Cut Local MQTT / Comms Link:** Severs the simulated Mosquitto broker link. Heartbeat ages out and immediately engages **FAIL-SAFE HOLD**.
6. **Clear Hazard & Run Pi Camera Verify:** Clears physical hazards and triggers a RPi 5 Pi Camera sweep; `NO_UNVERIFIED_BLOCK_RELEASE` holds Track A locked until `Hazard Cleared = TRUE`, then safely returns to Track A.
7. **Run Auto Demo Sequence:** Runs the full 8-step scenario script automatically with live engineering captions.

---

## Honest Roadmap: TRL 3 -> TRL 4

- **Current Stage (TRL 3 — Pre-Hardware HIL Simulation):** Validates the exact MQTT topic schema, 2-of-3 voting logic, CP-SAT + independent invariant checker separation, ~350ms servo transition tolerance, and fail-safe state reconciliation loop in-browser (`SAMANVAY-HIL-Sim`) alongside the deployed corridor digital twin ([samanvay-swart.vercel.app](https://samanvay-swart.vercel.app/)).
- **Grand Finale Target (TRL 4 — Physical 1:87 HO-Scale Bench Validation):** Drop-in swap of `src/sim/esp32Sensors.ts`, `src/sim/esp32Actuators.ts`, and `src/sim/mqttBus.ts` for physical ESP32 #1/#2 firmware, Raspberry Pi 5 + Camera Module 3 edge inference, and a live local Mosquitto broker driving the 1:87 HO-scale dual-track hardware bench, measuring physical solver and end-to-end actuation latency directly on the bench.

---

## Local Development & Build

```bash
npm install
npm run dev
npm run build
```

Zero backend dependencies — builds to static assets (`dist/`) for clean Vercel deployment.

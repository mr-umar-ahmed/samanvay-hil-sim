import React from 'react';
import type { HilSnapshot } from '../sim/hilEngine';
import { BENCH_LANDMARKS, TRACK_GEOMETRY } from '../sim/trackGeometry';

interface TestbedCanvasProps {
  snapshot: HilSnapshot;
}

export const TestbedCanvas: React.FC<TestbedCanvasProps> = ({ snapshot }) => {
  const { esp32_1, rpi5, esp2, plan, reconciliation, train, faults, telemetry } = snapshot;

  const isTrackACut = esp2.relayTrackAPower === 'CUT_0V';
  const isTrackBVerified =
    esp2.reedSwitchPosition === 'TRACK_B' && esp2.signalBLed === 'GREEN';
  const isFailSafe = reconciliation.failSafeTriggered;

  // Water fill inside tray (0..7cm mapped to 0..22px visual water column)
  const waterRatio = Math.min(1, Math.max(0, (esp32_1.waterLevelCm - 0.5) / 6.3));
  const waterHeightPx = waterRatio * 22;

  // Switch blade angle (0 deg = straight Track A, up toward Track B at -24 deg visual divergence)
  const bladeRatio = Math.min(1, Math.max(0, esp2.servoCurrentAngleDeg / 42));
  const bladeEndX = 295 + 36 * Math.cos((-26 * bladeRatio * Math.PI) / 180);
  const bladeEndY = 205 + 36 * Math.sin((-26 * bladeRatio * Math.PI) / 180);

  // Pi Cam sweep line position during visual verification scan
  const scanLineX = 435 + (rpi5.scanProgressPct / 100) * 290;

  return (
    <div className="flex flex-col rounded-xl border border-slate-800/90 bg-[#0b111c] p-3.5 sm:p-4">
      {/* Top Bench Strip + Simulated Run Telemetry */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-200">
            1:87 HO-Scale Dual-Track Hardware Bench
          </span>
          <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400">
            Simulated Run Telemetry
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span className="rounded border border-slate-800 bg-slate-900/90 px-2 py-0.5 text-slate-300">
            Solver:{' '}
            <strong className="text-cyan-300">{telemetry.solverLatencyMs}ms</strong>{' '}
            <span className="text-slate-500">(Target &lt;400ms)</span>
          </span>
          <span className="rounded border border-slate-800 bg-slate-900/90 px-2 py-0.5 text-slate-300">
            E2E:{' '}
            <strong className="text-emerald-300">{telemetry.e2eLatencyMs}ms</strong>{' '}
            <span className="text-slate-500">(Target &lt;1.5s)</span>
          </span>
          <span
            className={`rounded border px-2 py-0.5 font-semibold ${
              isFailSafe
                ? 'border-red-500/50 bg-red-500/20 text-red-200'
                : train.haltedBySafety
                  ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                  : train.activeBranch === 'TRACK_B'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
            }`}
          >
            {isFailSafe
              ? 'STATE: FAIL-SAFE HOLD'
              : train.haltedBySafety
                ? 'STATE: SAFETY STOP'
                : `SPEED: ${train.speedScaleKmh} km/h (${train.speedMmPerSec} mm/s)`}
          </span>
        </div>
      </div>

      {/* Main Interactive SVG Canvas */}
      <div className="relative overflow-hidden rounded-lg border border-slate-800/80 bg-[#060a11]">
        <svg
          viewBox="0 0 1100 435"
          className="h-auto w-full select-none"
          role="img"
          aria-label="1:87 HO-Scale Dual-Track Hardware Testbed Simulation"
        >
          <defs>
            <pattern id="benchGrid" width="25" height="25" patternUnits="userSpaceOnUse">
              <path
                d="M 25 0 L 0 0 0 25"
                fill="none"
                stroke="#111c2d"
                strokeWidth="0.7"
              />
            </pattern>
            <radialGradient id="greenGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="redGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#f87171" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#f87171" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="headlightBeam" x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="#fde68a" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#fde68a" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="camCone" x1="50%" y1="0%" x2="50%" y2="100%">
              <stop
                offset="0%"
                stopColor={faults.debrisActive ? '#fb923c' : '#22d3ee'}
                stopOpacity="0.26"
              />
              <stop
                offset="100%"
                stopColor={faults.debrisActive ? '#fb923c' : '#22d3ee'}
                stopOpacity="0.03"
              />
            </linearGradient>
          </defs>

          {/* Engineering Bench Mat Background */}
          <rect width="1100" height="435" fill="url(#benchGrid)" />
          <rect
            x="16"
            y="14"
            width="1068"
            height="407"
            rx="12"
            fill="none"
            stroke="#1a263b"
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />

          {/* Section Labels */}
          <text x="550" y="38" textAnchor="middle" fill="#64748b" fontSize="11" fontFamily="monospace" fontWeight="600">
            TRACK B — REROUTE LOOP LINE (UNOBSTRUCTED BYPASS)
          </text>
          <text x="550" y="412" textAnchor="middle" fill="#475569" fontSize="10" fontFamily="monospace">
            1:87 HO-SCALE RETURN CORRIDOR • CONTINUOUS CLOSED-LOOP BENCH
          </text>

          {/* ======================== TRACKS & SLEEPERS ======================== */}
          {/* Outer Oval Roadbed + Sleepers */}
          <path
            d={TRACK_GEOMETRY.svgPathOuterLoop}
            fill="none"
            stroke="#1a2333"
            strokeWidth="22"
            strokeLinejoin="round"
          />
          <path
            d={TRACK_GEOMETRY.svgPathOuterLoop}
            fill="none"
            stroke="#2c3a4f"
            strokeWidth="14"
            strokeDasharray="3 7"
            strokeLinejoin="round"
          />
          <path
            d={TRACK_GEOMETRY.svgPathOuterLoop}
            fill="none"
            stroke="#64748b"
            strokeWidth="6.5"
            strokeLinejoin="round"
          />
          <path
            d={TRACK_GEOMETRY.svgPathOuterLoop}
            fill="none"
            stroke="#0b111c"
            strokeWidth="3"
            strokeLinejoin="round"
          />

          {/* Track B Bypass Roadbed + Sleepers + Rails */}
          <path
            d={TRACK_GEOMETRY.svgPathTrackBBranchOnly}
            fill="none"
            stroke="#1a2333"
            strokeWidth="22"
            strokeLinejoin="round"
          />
          <path
            d={TRACK_GEOMETRY.svgPathTrackBBranchOnly}
            fill="none"
            stroke="#2c3a4f"
            strokeWidth="14"
            strokeDasharray="3 7"
            strokeLinejoin="round"
          />
          <path
            d={TRACK_GEOMETRY.svgPathTrackBBranchOnly}
            fill="none"
            stroke={isTrackBVerified ? '#10b981' : '#64748b'}
            strokeWidth="6.5"
            strokeLinejoin="round"
          />
          <path
            d={TRACK_GEOMETRY.svgPathTrackBBranchOnly}
            fill="none"
            stroke="#0b111c"
            strokeWidth="3"
            strokeLinejoin="round"
          />

          {/* Track A Main Block Isolation Highlight */}
          <path
            d={TRACK_GEOMETRY.svgPathTrackAMain}
            fill="none"
            stroke={
              isTrackACut
                ? '#ef4444'
                : plan.targetRoute === 'TRACK_A' && !isFailSafe
                  ? '#06b6d4'
                  : '#64748b'
            }
            strokeWidth="2.5"
            strokeOpacity={isTrackACut ? 0.65 : 0.45}
            strokeDasharray={isTrackACut ? '7 5' : undefined}
          />

          {/* Track A label */}
          <text x="555" y="232" textAnchor="middle" fill="#94a3b8" fontSize="10" fontFamily="monospace" fontWeight="600">
            TRACK A — MAIN LINE (ISOLATED BLOCK: {isTrackACut ? '0V CUT' : '12V ENERGIZED'})
          </text>

          {/* ======================== FLOOD TRAY ZONE (Track A) ======================== */}
          <g transform="translate(435, 174)">
            <rect
              x="0"
              y="0"
              width="140"
              height="48"
              rx="6"
              fill="#0a1628"
              stroke={faults.floodActive ? '#38bdf8' : '#334155'}
              strokeWidth={faults.floodActive ? 1.8 : 1.2}
            />
            <text x="70" y="-6" textAnchor="middle" fill="#7dd3fc" fontSize="9.5" fontFamily="monospace" fontWeight="600">
              FLOOD TRAY ZONE
            </text>

            {/* Water Level Rise */}
            {waterHeightPx > 0.5 && (
              <rect
                x="2"
                y={46 - waterHeightPx}
                width="136"
                height={waterHeightPx}
                rx="3"
                fill="#0284c7"
                fillOpacity={faults.floodActive ? 0.48 : 0.25}
              />
            )}
            {faults.floodActive && (
              <path
                d={`M 6 ${46 - waterHeightPx} Q 35 ${42 - waterHeightPx} 70 ${46 - waterHeightPx} T 134 ${46 - waterHeightPx}`}
                fill="none"
                stroke="#7dd3fc"
                strokeWidth="1.5"
              />
            )}

            {/* HC-SR04 Ultrasonic Sensor overhead */}
            <g transform="translate(52, 2)">
              <rect x="0" y="0" width="36" height="10" rx="2" fill="#1e293b" stroke="#38bdf8" strokeWidth="1" />
              <circle cx="10" cy="5" r="2.6" fill="#0ea5e9" />
              <circle cx="26" cy="5" r="2.6" fill="#0ea5e9" />
              {(faults.floodActive || (faults.falseSingleSensorActive && faults.falseSingleSensorTarget === 'HC_SR04')) && (
                <path
                  d="M 12 13 Q 18 18 24 13 M 9 18 Q 18 24 27 18"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.2"
                  opacity="0.85"
                />
              )}
            </g>

            {/* Float Switch Indicator */}
            <g transform="translate(10, 22)">
              <rect
                x="0"
                y="0"
                width="12"
                height="16"
                rx="2"
                fill={esp32_1.floatSwitch ? '#ef4444' : '#1e293b'}
                stroke={esp32_1.floatSwitch ? '#fca5a5' : '#475569'}
                strokeWidth="1"
              />
              <text x="16" y="11" fill={esp32_1.floatSwitch ? '#fca5a5' : '#94a3b8'} fontSize="8.5" fontFamily="monospace">
                FLOAT:{esp32_1.floatSwitch ? 'ON' : 'OFF'}
              </text>
            </g>

            {/* Water cm readout */}
            <text x="132" y="42" textAnchor="end" fill="#bae6fd" fontSize="9" fontFamily="monospace" fontWeight="700">
              {esp32_1.waterLevelCm.toFixed(1)}cm
            </text>

            {/* MPU6050 Vibration Chip */}
            <g transform="translate(95, 6)">
              <rect
                x="0"
                y="0"
                width="38"
                height="13"
                rx="2"
                fill={esp32_1.vibrationAxesG.rmsG >= 0.25 ? '#7c2d12' : '#0f172a'}
                stroke={esp32_1.vibrationAxesG.rmsG >= 0.25 ? '#fb923c' : '#475569'}
                strokeWidth="1"
              />
              <text
                x="19"
                y="9.5"
                textAnchor="middle"
                fill={esp32_1.vibrationAxesG.rmsG >= 0.25 ? '#fed7aa' : '#94a3b8'}
                fontSize="8"
                fontFamily="monospace"
              >
                {esp32_1.vibrationAxesG.rmsG.toFixed(2)}g
              </text>
            </g>
          </g>

          {/* ======================== OBSTRUCTION ZONE (Track A) ======================== */}
          <g transform="translate(605, 174)">
            <rect
              x="0"
              y="0"
              width="120"
              height="48"
              rx="6"
              fill="#0b121e"
              stroke={faults.debrisActive ? '#fb923c' : '#334155'}
              strokeWidth={faults.debrisActive ? 1.8 : 1.1}
              strokeDasharray="4 3"
            />
            <text x="60" y="-6" textAnchor="middle" fill="#fdba74" fontSize="9.5" fontFamily="monospace" fontWeight="600">
              OBSTRUCTION ZONE
            </text>

            {/* IR Break-Beam TX / RX Posts */}
            <rect x="54" y="3" width="12" height="6" rx="1.5" fill="#334155" stroke="#64748b" />
            <rect x="54" y="40" width="12" height="6" rx="1.5" fill="#334155" stroke="#64748b" />
            <line
              x1="60"
              y1="9"
              x2="60"
              y2="40"
              stroke={esp32_1.irBreakBeam ? '#ef4444' : '#22c55e'}
              strokeWidth={esp32_1.irBreakBeam ? 2.2 : 1.4}
              strokeDasharray={esp32_1.irBreakBeam ? '3 3' : undefined}
            />
            <text
              x="60"
              y="58"
              textAnchor="middle"
              fill={esp32_1.irBreakBeam ? '#fca5a5' : '#86efac'}
              fontSize="8.5"
              fontFamily="monospace"
            >
              IR:{esp32_1.irBreakBeam ? 'BROKEN' : 'CLEAR'}
            </text>

            {/* Physical Debris Prop when active */}
            {faults.debrisActive && (
              <g transform="translate(42, 20)">
                <rect
                  x="0"
                  y="0"
                  width="36"
                  height="20"
                  rx="3"
                  fill="#ea580c"
                  stroke="#fed7aa"
                  strokeWidth="1.5"
                />
                <path d="M 4 16 L 14 4 M 14 16 L 24 4 M 24 16 L 34 4" stroke="#7c2d12" strokeWidth="2.5" />
                <text x="18" y="13" textAnchor="middle" fill="#fff7ed" fontSize="7.5" fontFamily="monospace" fontWeight="700">
                  DEBRIS
                </text>
              </g>
            )}
          </g>

          {/* ======================== RPi 5 + PI CAMERA MODULE 3 ======================== */}
          <g transform="translate(528, 108)">
            {/* Camera FOV Cone projecting onto Track A */}
            <polygon
              points="57,30 -90,66 196,66"
              fill="url(#camCone)"
            />
            <line x1="57" y1="30" x2="-90" y2="66" stroke="#22d3ee" strokeOpacity="0.25" strokeDasharray="3 3" />
            <line x1="57" y1="30" x2="196" y2="66" stroke="#22d3ee" strokeOpacity="0.25" strokeDasharray="3 3" />

            <rect
              x="0"
              y="0"
              width="114"
              height="30"
              rx="5"
              fill="#0f172a"
              stroke={rpi5.verifyingClearance ? '#34d399' : '#38bdf8'}
              strokeWidth="1.3"
            />
            <circle cx="15" cy="15" r="6" fill="#020617" stroke="#38bdf8" strokeWidth="1.5" />
            <circle cx="15" cy="15" r="2.3" fill={rpi5.verifyingClearance ? '#34d399' : '#22d3ee'} />
            <text x="27" y="12.5" fill="#e2e8f0" fontSize="9" fontFamily="monospace" fontWeight="700">
              RPi 5 + Cam v3
            </text>
            <text x="27" y="23.5" fill="#7dd3fc" fontSize="8" fontFamily="monospace">
              Conf:{Math.round(rpi5.obstacleConfidence * 100)}% {rpi5.hazardCleared ? 'CLR' : 'LCK'}
            </text>
          </g>

          {/* Pi Camera Sweep Verification Laser Line */}
          {rpi5.verifyingClearance && (
            <g>
              <line
                x1={scanLineX}
                y1="166"
                x2={scanLineX}
                y2="226"
                stroke="#34d399"
                strokeWidth="3"
              />
              <rect
                x={scanLineX - 42}
                y="141"
                width="84"
                height="15"
                rx="3"
                fill="#064e3b"
                stroke="#34d399"
              />
              <text x={scanLineX} y="151.5" textAnchor="middle" fill="#a7f3d0" fontSize="8.5" fontFamily="monospace" fontWeight="700">
                VERIFY {rpi5.scanProgressPct}%
              </text>
            </g>
          )}

          {/* ======================== TURNOUT #1 + MG90S SERVO + REED SWITCH ======================== */}
          <g>
            {/* Turnout Junction Halo */}
            <circle
              cx={BENCH_LANDMARKS.turnoutToeX}
              cy={BENCH_LANDMARKS.trackAY}
              r="22"
              fill={esp2.servoJammed ? '#7f1d1d' : '#0f172a'}
              fillOpacity="0.65"
              stroke={
                esp2.servoJammed
                  ? '#ef4444'
                  : esp2.reedSwitchPosition === 'TRACK_B'
                    ? '#10b981'
                    : '#38bdf8'
              }
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />

            {/* Animated Switch Blade */}
            <line
              x1={BENCH_LANDMARKS.turnoutToeX}
              y1={BENCH_LANDMARKS.trackAY}
              x2={bladeEndX}
              y2={bladeEndY}
              stroke={
                esp2.servoJammed
                  ? '#f87171'
                  : esp2.reedSwitchPosition === 'TRACK_B'
                    ? '#34d399'
                    : '#38bdf8'
              }
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <circle cx={BENCH_LANDMARKS.turnoutToeX} cy={BENCH_LANDMARKS.trackAY} r="4" fill="#e2e8f0" />

            {/* Reed Switch Feedback Dot */}
            <circle
              cx={BENCH_LANDMARKS.turnoutToeX + 26}
              cy={BENCH_LANDMARKS.trackAY - 22}
              r="5"
              fill={
                esp2.servoJammed
                  ? '#ef4444'
                  : esp2.reedSwitchPosition === 'TRACK_B'
                    ? '#10b981'
                    : esp2.reedSwitchPosition === 'TRANSITIONING'
                      ? '#f59e0b'
                      : '#22d3ee'
              }
              stroke="#020617"
              strokeWidth="1.5"
            />

            {/* MG90S Servo Callout Box */}
            <g transform="translate(185, 112)">
              <rect
                x="0"
                y="0"
                width="126"
                height="42"
                rx="5"
                fill="#0f172a"
                stroke={esp2.servoJammed ? '#ef4444' : '#475569'}
                strokeWidth={esp2.servoJammed ? 1.8 : 1.1}
              />
              <text x="8" y="14" fill="#cbd5e1" fontSize="8.5" fontFamily="monospace" fontWeight="700">
                MG90S SERVO ({esp2.servoCurrentAngleDeg.toFixed(0)}°)
              </text>
              <text
                x="8"
                y="26"
                fill={
                  esp2.servoJammed
                    ? '#fca5a5'
                    : esp2.reedSwitchPosition === 'TRACK_B'
                      ? '#6ee7b7'
                      : '#7dd3fc'
                }
                fontSize="8.5"
                fontFamily="monospace"
                fontWeight="700"
              >
                REED: {esp2.reedSwitchPosition}
              </text>
              <text x="8" y="37" fill="#64748b" fontSize="7.5" fontFamily="monospace">
                CMD: {plan.commandedTurnout}
              </text>
              <line x1="88" y1="42" x2={BENCH_LANDMARKS.turnoutToeX - 185} y2="85" stroke="#475569" strokeDasharray="2 2" />
            </g>

            {/* Jammed Warning Lock Icon directly on Turnout */}
            {esp2.servoJammed && (
              <g transform="translate(281, 169)">
                <rect x="0" y="0" width="28" height="24" rx="5" fill="#991b1b" stroke="#fecaca" strokeWidth="1.5" />
                <path
                  d="M 9 11 V 8 A 5 5 0 0 1 19 8 V 11 M 7 11 H 21 V 20 H 7 Z"
                  fill="none"
                  stroke="#fef2f2"
                  strokeWidth="1.6"
                />
              </g>
            )}
          </g>

          {/* ======================== SIGNAL A & SIGNAL B LEDS ======================== */}
          {/* Signal A (Main Line) */}
          <g transform="translate(352, 165)">
            <line x1="8" y1="22" x2="8" y2="38" stroke="#64748b" strokeWidth="2.5" />
            <rect x="0" y="0" width="16" height="26" rx="4" fill="#0f172a" stroke="#475569" strokeWidth="1.2" />
            {esp2.signalALed === 'RED' && <circle cx="8" cy="7" r="10" fill="url(#redGlow)" />}
            {esp2.signalALed === 'GREEN' && <circle cx="8" cy="19" r="10" fill="url(#greenGlow)" />}
            <circle cx="8" cy="7" r="3.8" fill={esp2.signalALed === 'RED' ? '#ef4444' : '#450a0a'} />
            <circle cx="8" cy="19" r="3.8" fill={esp2.signalALed === 'GREEN' ? '#22c55e' : '#052e16'} />
            <text x="20" y="16" fill={esp2.signalALed === 'RED' ? '#fca5a5' : '#86efac'} fontSize="8.5" fontFamily="monospace" fontWeight="700">
              SIG A
            </text>
          </g>

          {/* Signal B (Reroute Loop) */}
          <g transform="translate(432, 46)">
            <line x1="8" y1="22" x2="8" y2="36" stroke="#64748b" strokeWidth="2.5" />
            <rect x="0" y="0" width="16" height="26" rx="4" fill="#0f172a" stroke="#475569" strokeWidth="1.2" />
            {esp2.signalBLed === 'RED' && <circle cx="8" cy="7" r="10" fill="url(#redGlow)" />}
            {esp2.signalBLed === 'GREEN' && <circle cx="8" cy="19" r="10" fill="url(#greenGlow)" />}
            <circle cx="8" cy="7" r="3.8" fill={esp2.signalBLed === 'RED' ? '#ef4444' : '#450a0a'} />
            <circle cx="8" cy="19" r="3.8" fill={esp2.signalBLed === 'GREEN' ? '#22c55e' : '#052e16'} />
            <text x="20" y="16" fill={esp2.signalBLed === 'RED' ? '#fca5a5' : '#86efac'} fontSize="8.5" fontFamily="monospace" fontWeight="700">
              SIG B
            </text>
          </g>

          {/* ======================== HARDWARE NODES INSIDE BENCH ======================== */}
          {/* ESP32 #2 (Actuation Node) + 12V Power Relay */}
          <g transform="translate(230, 265)">
            <line x1="65" y1="0" x2="65" y2="-52" stroke="#334155" strokeWidth="1.4" strokeDasharray="3 3" />
            <rect x="0" y="0" width="166" height="62" rx="7" fill="#0f172a" stroke="#3b82f6" strokeOpacity="0.6" strokeWidth="1.2" />
            <circle cx="13" cy="14" r="3.5" fill={faults.commsDropped ? '#ef4444' : '#38bdf8'} />
            <text x="22" y="17" fill="#e2e8f0" fontSize="9.5" fontFamily="monospace" fontWeight="700">
              ESP32 #2 (ACTUATORS)
            </text>
            <text x="10" y="33" fill="#94a3b8" fontSize="8.5" fontFamily="monospace">
              Relay A:{' '}
              <tspan fill={isTrackACut ? '#fca5a5' : '#6ee7b7'} fontWeight="700">
                {esp2.relayTrackAPower} ({esp2.measuredTrackAVoltageV.toFixed(1)}V)
              </tspan>
            </text>
            <text x="10" y="48" fill="#94a3b8" fontSize="8.5" fontFamily="monospace">
              IR Occ:{' '}
              <tspan fill="#cbd5e1">
                TO:{esp2.irOccupancyTurnout ? '1' : '0'} A:{esp2.irOccupancyMainA ? '1' : '0'} B:{esp2.irOccupancyLoopB ? '1' : '0'}
              </tspan>
            </text>
          </g>

          {/* Local Mosquitto MQTT Bus Link */}
          <g transform="translate(415, 282)">
            <line
              x1="-18"
              y1="14"
              x2="148"
              y2="14"
              stroke={faults.commsDropped ? '#ef4444' : '#06b6d4'}
              strokeWidth="2"
              strokeDasharray={faults.commsDropped ? '4 4' : '6 3'}
            />
            <rect
              x="16"
              y="0"
              width="98"
              height="28"
              rx="14"
              fill={faults.commsDropped ? '#450a0a' : '#082f49'}
              stroke={faults.commsDropped ? '#ef4444' : '#22d3ee'}
              strokeWidth="1.3"
            />
            <text
              x="65"
              y="17"
              textAnchor="middle"
              fill={faults.commsDropped ? '#fecaca' : '#cffafe'}
              fontSize="8.5"
              fontFamily="monospace"
              fontWeight="700"
            >
              {faults.commsDropped ? 'MQTT LINK LOST' : `MQTT ${telemetry.mqttAvgLatencyMs}ms`}
            </text>
          </g>

          {/* ESP32 #1 (Perception Node) */}
          <g transform="translate(564, 265)">
            <line x1="40" y1="0" x2="-40" y2="-43" stroke="#334155" strokeWidth="1.4" strokeDasharray="3 3" />
            <line x1="100" y1="0" x2="100" y2="-43" stroke="#334155" strokeWidth="1.4" strokeDasharray="3 3" />
            <rect x="0" y="0" width="176" height="62" rx="7" fill="#0f172a" stroke="#14b8a6" strokeOpacity="0.6" strokeWidth="1.2" />
            <circle cx="13" cy="14" r="3.5" fill={faults.commsDropped ? '#ef4444' : '#2dd4bf'} />
            <text x="22" y="17" fill="#e2e8f0" fontSize="9.5" fontFamily="monospace" fontWeight="700">
              ESP32 #1 (PERCEPTION)
            </text>
            <text x="10" y="33" fill="#94a3b8" fontSize="8.5" fontFamily="monospace">
              H2O: {esp32_1.waterLevelCm.toFixed(1)}cm | Float: {esp32_1.floatSwitch ? 'ON' : 'OFF'}
            </text>
            <text x="10" y="48" fill="#94a3b8" fontSize="8.5" fontFamily="monospace">
              Vib: {esp32_1.vibrationAxesG.rmsG.toFixed(2)}g | IR: {esp32_1.irBreakBeam ? 'HIT' : 'OK'}
            </text>
          </g>

          {/* ======================== HO-SCALE TRAIN (ARTICULATED 3-CAR) ======================== */}
          <g>
            {/* Render coaches first, locomotive last so loco overlaps cleanly */}
            {[2, 1, 0].map((idx) => {
              const car = train.cars[idx];
              if (!car) return null;
              const isLoco = idx === 0;
              return (
                <g
                  key={idx}
                  transform={`translate(${car.x}, ${car.y}) rotate(${car.angleDeg})`}
                >
                  {isLoco && train.speedScaleKmh > 0 && (
                    <polygon
                      points="18,-3 58,-12 58,12 18,3"
                      fill="url(#headlightBeam)"
                    />
                  )}
                  <rect
                    x="-17"
                    y="-7.5"
                    width="34"
                    height="15"
                    rx={isLoco ? 4 : 2.5}
                    fill={
                      isFailSafe
                        ? '#991b1b'
                        : isLoco
                          ? '#0284c7'
                          : '#1e293b'
                    }
                    stroke={
                      isFailSafe
                        ? '#fca5a5'
                        : isLoco
                          ? '#7dd3fc'
                          : '#64748b'
                    }
                    strokeWidth="1.4"
                  />
                  {isLoco ? (
                    <>
                      {/* Locomotive cab window & roof detail */}
                      <rect x="5" y="-5" width="7" height="10" rx="1.5" fill="#bae6fd" opacity="0.85" />
                      <rect x="-11" y="-4" width="12" height="8" rx="1" fill="#0369a1" />
                      <circle cx="15" cy="-3.5" r="1.3" fill="#fef08a" />
                      <circle cx="15" cy="3.5" r="1.3" fill="#fef08a" />
                    </>
                  ) : (
                    <>
                      {/* Coach windows */}
                      <rect x="-11" y="-4" width="6" height="8" rx="1" fill="#38bdf8" opacity="0.35" />
                      <rect x="-2" y="-4" width="6" height="8" rx="1" fill="#38bdf8" opacity="0.35" />
                      <rect x="7" y="-4" width="6" height="8" rx="1" fill="#38bdf8" opacity="0.35" />
                    </>
                  )}
                </g>
              );
            })}

            {/* Floating status pill tracking locomotive */}
            {train.position && (
              <g
                transform={`translate(${Math.min(960, Math.max(130, train.position.x))}, ${
                  train.position.y > 260 ? train.position.y + 24 : train.position.y - 22
                })`}
              >
                <rect
                  x="-54"
                  y="-10"
                  width="108"
                  height="16"
                  rx="8"
                  fill="#020617"
                  fillOpacity="0.92"
                  stroke={train.haltedBySafety ? '#ef4444' : '#38bdf8'}
                  strokeWidth="1"
                />
                <text
                  x="0"
                  y="1"
                  textAnchor="middle"
                  fill={train.haltedBySafety ? '#fca5a5' : '#e0f2fe'}
                  fontSize="8"
                  fontFamily="monospace"
                  fontWeight="700"
                >
                  {train.haltedBySafety
                    ? 'HO-TRAIN HALTED'
                    : `HO-87 • ${train.activeBranch}`}
                </text>
              </g>
            )}
          </g>
        </svg>
      </div>

      {/* Bottom Legend / Safety Halt Notice */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-cyan-400" />
            Track A Main
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Track B Reroute
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-red-400" />
            Power Cut / Fail-Safe
          </span>
        </div>

        <div className="font-mono text-[11px]">
          {train.haltReason ? (
            <span className="text-amber-300">HOLD REASON: {train.haltReason}</span>
          ) : (
            <span className="text-slate-400">
              Zone: <strong className="text-slate-200">{train.occupancyZone}</strong>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

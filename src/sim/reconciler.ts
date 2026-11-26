import type {
  Esp32ActuatorState,
  FusionResult,
  ReconciliationReport,
  ReconciliationRow,
  ResponsePlan,
  RpiVisionReading,
} from './types';

export const SERVO_THROW_GRACE_MS = 550;
export const HEARTBEAT_TIMEOUT_MS = 500;

export interface ReconciliationInput {
  plan: ResponsePlan;
  observed: Esp32ActuatorState;
  rpi5: RpiVisionReading;
  fusion: FusionResult;
  requiresVisualClearance: boolean;
  heartbeatAgeMs: number;
  commsDropped: boolean;
  invariantRejected: boolean;
  nowMs: number;
}

/**
 * Continuous Digital Twin State Reconciliation Loop.
 *
 * Compares Commanded / Expected State against Observed Hardware Feedback
 * (Reed Switch, Rail Voltage Sensor, Signal Drivers, RPi 5 Vision Clearance, Local MQTT Heartbeat).
 * Any persistent discrepancy immediately triggers FAIL-SAFE (hold train, keep signals RED,
 * cut unsafe block power, lock block release, replan only when safe).
 */
export function reconcileDigitalTwinState(input: ReconciliationInput): ReconciliationReport {
  const {
    plan,
    observed,
    rpi5,
    fusion,
    requiresVisualClearance,
    heartbeatAgeMs,
    commsDropped,
    invariantRejected,
    nowMs,
  } = input;

  const rows: ReconciliationRow[] = [];
  const failSafeReasons: string[] = [];

  // 1. Turnout Position: Commanded Route vs Physical Reed Switch
  const timeSinceCmdMs = Math.max(0, nowMs - observed.servoCommandIssuedAtMs);
  const turnoutMatches = observed.reedSwitchPosition === plan.commandedTurnout;
  const turnoutTransitioning =
    !observed.servoJammed &&
    !turnoutMatches &&
    timeSinceCmdMs <= SERVO_THROW_GRACE_MS;

  const turnoutStatus = turnoutMatches
    ? 'MATCH'
    : turnoutTransitioning
      ? 'TRANSITION'
      : 'DISCREPANCY';

  if (turnoutStatus === 'DISCREPANCY') {
    failSafeReasons.push(
      `Turnout mismatch: commanded ${plan.commandedTurnout}, Reed Switch reads ${observed.reedSwitchPosition}`
    );
  }

  rows.push({
    id: 'turnout',
    subsystem: 'Turnout Switch (Reed)',
    commandedExpected: `${plan.commandedTurnout} (${plan.commandedTurnout === 'TRACK_B' ? '42°' : '0°'})`,
    observedHardware: `${observed.reedSwitchPosition} (${observed.servoCurrentAngleDeg.toFixed(0)}°${observed.servoJammed ? ' JAM' : ''})`,
    status: turnoutStatus,
    detail: turnoutMatches
      ? 'Physical Reed Switch confirms blade lock'
      : turnoutTransitioning
        ? `MG90S throwing (${Math.round(timeSinceCmdMs)}ms / 350ms)`
        : 'SERVO JAM / REED MISMATCH -> FAIL-SAFE HOLD',
  });

  // 2. Track A Block Power Relay vs Rail Voltage Sensor
  const expectedVoltageOk =
    (plan.commandedBlockAPower === 'ON_12V' && observed.measuredTrackAVoltageV >= 10.5) ||
    (plan.commandedBlockAPower === 'CUT_0V' && observed.measuredTrackAVoltageV <= 0.5);

  const powerStatus = expectedVoltageOk ? 'MATCH' : 'DISCREPANCY';
  if (!expectedVoltageOk) {
    failSafeReasons.push(
      `Block A Power mismatch: expected ${plan.commandedBlockAPower}, rail sensor ${observed.measuredTrackAVoltageV}V`
    );
  }

  rows.push({
    id: 'power',
    subsystem: 'Block A Power Relay',
    commandedExpected: plan.commandedBlockAPower === 'ON_12V' ? 'ON_12V (12.0V)' : 'CUT_0V (0.0V)',
    observedHardware: `${observed.relayTrackAPower} (${observed.measuredTrackAVoltageV.toFixed(1)}V)`,
    status: powerStatus,
    detail: expectedVoltageOk ? 'Rail voltage matches relay state' : 'Relay feedback mismatch',
  });

  // 3. Signal Aspects (Main A / Reroute B)
  // Note: if fail-safe hasn't overridden yet, check dual green or unexpected green on isolated Track A
  const expectedAspects = `${plan.commandedSignalA} / ${plan.commandedSignalB}`;
  const observedAspects = `${observed.signalALed} / ${observed.signalBLed}`;
  const dangerousGreen =
    (observed.signalALed === 'GREEN' && observed.signalBLed === 'GREEN') ||
    (observed.signalALed === 'GREEN' && plan.isolatedBlocks.includes('BLOCK_A_MAIN'));

  const signalStatus = dangerousGreen ? 'DISCREPANCY' : 'MATCH';
  if (dangerousGreen) {
    failSafeReasons.push(`Unsafe signal aspect observed (${observedAspects})`);
  }

  rows.push({
    id: 'signals',
    subsystem: 'Signals (A / B LEDs)',
    commandedExpected: expectedAspects,
    observedHardware: observedAspects,
    status: signalStatus,
    detail: dangerousGreen
      ? 'Conflicting or unsafe proceed aspect!'
      : observed.signalALed === 'RED' && observed.signalBLed === 'RED'
        ? 'All-RED protective hold active'
        : 'Signal drivers confirmed',
  });

  // 4. Block Release & Pi Camera Clearance Gate
  const releaseMismatch =
    (plan.blockReleaseAuthorized && fusion.status === 'CONFIRMED') ||
    (plan.blockReleaseAuthorized && requiresVisualClearance && !rpi5.hazardCleared);

  const releaseStatus = releaseMismatch ? 'DISCREPANCY' : 'MATCH';
  if (releaseMismatch) {
    failSafeReasons.push('Block release attempted without Pi Camera clearance');
  }

  rows.push({
    id: 'clearance',
    subsystem: 'Block A Release Gate',
    commandedExpected: plan.blockReleaseAuthorized ? 'RELEASE_ALLOWED' : 'BLOCK_LOCKED',
    observedHardware: rpi5.hazardCleared
      ? 'Pi Cam: HAZARD CLEARED'
      : rpi5.verifyingClearance
        ? `Pi Cam: SCANNING (${rpi5.scanProgressPct}%)`
        : 'Pi Cam: UNVERIFIED / LOCKED',
    status: releaseStatus,
    detail: releaseMismatch
      ? 'Unverified release rejected'
      : plan.blockReleaseAuthorized
        ? 'Visual clearance verified'
        : 'Release safely interlocked',
  });

  // 5. Local Mosquitto MQTT / ESP32 Heartbeat
  const heartbeatOk = !commsDropped && heartbeatAgeMs <= HEARTBEAT_TIMEOUT_MS;
  const heartbeatStatus = heartbeatOk ? 'MATCH' : 'DISCREPANCY';
  if (!heartbeatOk) {
    failSafeReasons.push(
      commsDropped
        ? 'Local Mosquitto MQTT link severed (heartbeat lost)'
        : `Heartbeat stale (${heartbeatAgeMs}ms > ${HEARTBEAT_TIMEOUT_MS}ms)`
    );
  }

  rows.push({
    id: 'heartbeat',
    subsystem: 'MQTT / Node Heartbeat',
    commandedExpected: `ALIVE (<${HEARTBEAT_TIMEOUT_MS}ms)`,
    observedHardware: commsDropped ? 'LINK LOST (TIMEOUT)' : `ALIVE (${heartbeatAgeMs}ms)`,
    status: heartbeatStatus,
    detail: heartbeatOk ? 'ESP32 #1/#2 & RPi5 sync healthy' : 'COMMS LOST -> FAIL-SAFE HOLD',
  });

  if (invariantRejected) {
    failSafeReasons.push('Independent Invariant Checker rejected candidate plan');
  }

  const failSafeTriggered = failSafeReasons.length > 0;
  const hasTransition = rows.some((r) => r.status === 'TRANSITION');

  return {
    timestampMs: nowMs,
    overallStatus: failSafeTriggered
      ? 'FAIL_SAFE'
      : hasTransition
        ? 'TRANSITIONING'
        : 'VERIFIED',
    failSafeTriggered,
    failSafeReasons,
    heartbeatAgeMs,
    rows,
  };
}

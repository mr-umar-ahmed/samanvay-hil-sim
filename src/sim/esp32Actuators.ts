import type {
  ActuatorCommand,
  Esp32ActuatorState,
  OccupancyZone,
  TrackRoute,
  TurnoutPosition,
} from './types';

export const SERVO_ANGLE_TRACK_A = 0;
export const SERVO_ANGLE_TRACK_B = 42;
export const SERVO_THROW_DURATION_MS = 350;

export interface ActuatorStepInput {
  prev: Esp32ActuatorState;
  command: ActuatorCommand;
  turnoutJamActive: boolean;
  trainZone: OccupancyZone;
  trainBranch: TrackRoute;
  dtMs: number;
  nowMs: number;
}

/**
 * Simulates ESP32 #2 Actuators & Physical Feedback Sensors:
 * - MG90S Servo Turnout (~350ms realistic mechanical throw between 0° and 42°)
 * - 12V Track Power Relay (ON_12V / CUT_0V) + Rail Voltage Sensor
 * - Red/Green Signal Aspect LEDs
 * - Physical Reed Switch (reads actual mechanical blade position, unaffected by command if jammed!)
 * - IR Train Occupancy Sensors (Main A, Turnout Fouling, Loop B)
 */
export function stepEsp32Actuators(input: ActuatorStepInput): Esp32ActuatorState {
  const { prev, command, turnoutJamActive, trainZone, trainBranch, dtMs, nowMs } = input;

  const targetAngle =
    command.commandedTurnout === 'TRACK_B' ? SERVO_ANGLE_TRACK_B : SERVO_ANGLE_TRACK_A;

  const targetChanged = targetAngle !== prev.servoTargetAngleDeg;
  const servoCommandIssuedAtMs = targetChanged ? nowMs : prev.servoCommandIssuedAtMs;

  let currentAngle = prev.servoCurrentAngleDeg;

  if (turnoutJamActive) {
    // Physical jam: servo mechanically binds stuck at Track A (0°), even if commanded to Track B!
    currentAngle = SERVO_ANGLE_TRACK_A;
  } else {
    const angularSpeedDegPerSec = SERVO_ANGLE_TRACK_B / (SERVO_THROW_DURATION_MS / 1000); // 120 deg/s
    const maxAngleStep = (angularSpeedDegPerSec * dtMs) / 1000;
    const diff = targetAngle - currentAngle;
    if (Math.abs(diff) <= maxAngleStep) {
      currentAngle = targetAngle;
    } else {
      currentAngle += Math.sign(diff) * maxAngleStep;
    }
  }

  let reedSwitchPosition: TurnoutPosition = 'TRANSITIONING';
  if (currentAngle <= 3) {
    reedSwitchPosition = 'TRACK_A';
  } else if (currentAngle >= SERVO_ANGLE_TRACK_B - 3) {
    reedSwitchPosition = 'TRACK_B';
  }

  const servoThrowInProgress =
    !turnoutJamActive && Math.abs(targetAngle - currentAngle) > 0.5;

  // Fail-safe overrides force signals RED and power CUT
  const signalALed = command.emergencyHold ? 'RED' : command.commandedSignalA;
  const signalBLed = command.emergencyHold ? 'RED' : command.commandedSignalB;
  const relayTrackAPower = command.emergencyHold ? 'CUT_0V' : command.commandedBlockAPower;

  const voltageRipple = ((nowMs / 100) % 7) * 0.01;
  const measuredTrackAVoltageV =
    relayTrackAPower === 'ON_12V'
      ? Number((11.96 + voltageRipple).toFixed(2))
      : 0.0;

  // Physical IR train occupancy sensors driven by actual HO-scale train pose
  const irOccupancyTurnout = trainZone === 'TURNOUT';
  const irOccupancyMainA = trainZone === 'TRACK_A_MAIN' && trainBranch === 'TRACK_A';
  const irOccupancyLoopB = trainZone === 'TRACK_B_LOOP' && trainBranch === 'TRACK_B';

  return {
    servoTargetAngleDeg: targetAngle,
    servoCurrentAngleDeg: Number(currentAngle.toFixed(1)),
    servoThrowInProgress,
    servoCommandIssuedAtMs,
    servoJammed: turnoutJamActive,
    relayTrackAPower,
    measuredTrackAVoltageV,
    signalALed,
    signalBLed,
    reedSwitchPosition,
    irOccupancyMainA,
    irOccupancyTurnout,
    irOccupancyLoopB,
    lastUpdatedMs: nowMs,
  };
}

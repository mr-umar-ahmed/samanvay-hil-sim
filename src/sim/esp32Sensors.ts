import type {
  Esp32SensorReading,
  FaultInjectionState,
  OccupancyZone,
  RpiVisionReading,
} from './types';

export interface SensorSimulationContext {
  faults: FaultInjectionState;
  prevWaterLevelCm: number;
  prevScanProgressPct: number;
  requiresVisualClearance: boolean;
  trainZone: OccupancyZone;
  trainMoving: boolean;
  dtMs: number;
  nowMs: number;
}

export interface SensorSimulationOutput {
  esp32_1: Esp32SensorReading;
  rpi5Vision: RpiVisionReading;
  nextScanProgressPct: number;
  scanJustCompleted: boolean;
}

function deterministicNoise(nowMs: number, offset: number, amplitude: number): number {
  const wave = Math.sin(nowMs * 0.0047 + offset * 1.9) * Math.cos(nowMs * 0.0023 + offset);
  return wave * amplitude;
}

/**
 * Simulates physical hardware sensors connected to ESP32 #1 and Raspberry Pi 5 + Pi Camera Module 3:
 * - ESP32 #1:
 *   1. Float Switch (binary flood level contact at 3.2 cm threshold)
 *   2. HC-SR04 Ultrasonic Water Level (cm above Track A tray floor)
 *   3. MPU6050 3-axis Accelerometer/Vibration (g-force RMS)
 *   4. IR Break-Beam Obstacle Sensor across Track A Obstruction Zone
 * - RPi 5 + Pi Camera Module 3:
 *   Visual classification confidence + explicit "Hazard Cleared" verification sweep.
 */
export function simulatePerceptionHardware(ctx: SensorSimulationContext): SensorSimulationOutput {
  const {
    faults,
    prevWaterLevelCm,
    prevScanProgressPct,
    requiresVisualClearance,
    trainZone,
    trainMoving,
    dtMs,
    nowMs,
  } = ctx;

  // 1. Water tray physics for HC-SR04 + Float Switch
  const isSingleHcSr04Spike =
    faults.falseSingleSensorActive && faults.falseSingleSensorTarget === 'HC_SR04';

  const targetWaterCm = faults.floodActive
    ? 6.6 + deterministicNoise(nowMs, 1, 0.25)
    : isSingleHcSr04Spike
      ? 6.4 + deterministicNoise(nowMs, 2, 0.2)
      : 0.45 + Math.abs(deterministicNoise(nowMs, 3, 0.08));

  const riseRatePerSec = faults.floodActive || isSingleHcSr04Spike ? 8.5 : 10.5;
  const maxStep = (riseRatePerSec * dtMs) / 1000;
  const delta = targetWaterCm - prevWaterLevelCm;
  const waterLevelCm =
    Math.abs(delta) <= maxStep
      ? targetWaterCm
      : prevWaterLevelCm + Math.sign(delta) * maxStep;

  const roundedWaterCm = Number(Math.max(0.2, waterLevelCm).toFixed(2));

  // Float switch is physically triggered ONLY by real water (NOT an ultrasonic echo spike)
  const floatSwitch = faults.floodActive && roundedWaterCm >= 3.0;

  // 2. MPU6050 3-axis vibration (g-force)
  const isSingleMpuSpike =
    faults.falseSingleSensorActive && faults.falseSingleSensorTarget === 'MPU6050';

  const trainTrackVibration =
    trainMoving && trainZone === 'TRACK_A_MAIN' ? 0.07 : trainMoving ? 0.025 : 0.004;

  const baseRms = faults.floodActive
    ? 0.46 + deterministicNoise(nowMs, 4, 0.07)
    : isSingleMpuSpike
      ? 0.66 + deterministicNoise(nowMs, 5, 0.06)
      : 0.02 + trainTrackVibration + Math.abs(deterministicNoise(nowMs, 6, 0.012));

  const rmsG = Number(Math.max(0.01, baseRms).toFixed(3));
  const x = Number((rmsG * 0.58 + deterministicNoise(nowMs, 7, 0.02)).toFixed(3));
  const y = Number((rmsG * 0.49 + deterministicNoise(nowMs, 8, 0.02)).toFixed(3));
  const z = Number((1.0 + rmsG * 0.62 + deterministicNoise(nowMs, 9, 0.015)).toFixed(3));

  // 3. IR Break-Beam obstacle sensor
  const isSingleIrGlitch =
    faults.falseSingleSensorActive && faults.falseSingleSensorTarget === 'IR_BEAM';
  const irBreakBeam = faults.debrisActive || isSingleIrGlitch;

  const esp32_1: Esp32SensorReading = {
    timestampMs: nowMs,
    floatSwitch,
    waterLevelCm: roundedWaterCm,
    vibrationAxesG: { x, y, z, rmsG },
    irBreakBeam,
    sensorHealth: faults.commsDropped ? 'DEGRADED' : 'OK',
  };

  // 4. RPi 5 + Pi Camera Module 3 Vision Inference
  const isSingleCamGlitch =
    faults.falseSingleSensorActive && faults.falseSingleSensorTarget === 'PI_CAM';

  let obstacleConfidence = 0.04 + Math.abs(deterministicNoise(nowMs, 10, 0.03));
  let detectedClass: RpiVisionReading['detectedClass'] = 'NONE';

  if (faults.debrisActive) {
    obstacleConfidence = 0.93 + deterministicNoise(nowMs, 11, 0.025);
    detectedClass = 'TRACK_DEBRIS';
  } else if (faults.floodActive) {
    // Realistic vision behavior: water glare gives moderate low-confidence shimmer (<0.65 threshold),
    // demonstrating why Float Switch + HC-SR04 + MPU6050 fusion catches floods even when camera vision is ambiguous.
    obstacleConfidence = 0.36 + deterministicNoise(nowMs, 12, 0.05);
    detectedClass = 'FLOOD_WATER';
  } else if (isSingleCamGlitch) {
    obstacleConfidence = 0.78 + deterministicNoise(nowMs, 13, 0.04);
    detectedClass = 'FALSE_ARTIFACT';
  }

  obstacleConfidence = Number(Math.min(0.99, Math.max(0.01, obstacleConfidence)).toFixed(2));

  // 5. Explicit "Hazard Cleared" verification sweep on RPi 5
  let nextScanProgressPct = prevScanProgressPct;
  let scanJustCompleted = false;
  const physicalHazardClear = !faults.floodActive && !faults.debrisActive && roundedWaterCm < 1.5;

  if (faults.piCamVerifyScanActive) {
    nextScanProgressPct = Math.min(100, prevScanProgressPct + (dtMs / 950) * 100);
    if (nextScanProgressPct >= 100 && physicalHazardClear) {
      scanJustCompleted = true;
    }
  } else if (!requiresVisualClearance) {
    nextScanProgressPct = 100;
  } else {
    nextScanProgressPct = 0;
  }

  const hazardCleared =
    physicalHazardClear &&
    !requiresVisualClearance &&
    !faults.piCamVerifyScanActive;

  const rpi5Vision: RpiVisionReading = {
    timestampMs: nowMs,
    obstacleConfidence,
    detectedClass,
    hazardCleared,
    verifyingClearance: faults.piCamVerifyScanActive,
    scanProgressPct: Math.round(nextScanProgressPct),
    inferenceLatencyMs: Math.round(92 + Math.abs(deterministicNoise(nowMs, 14, 24))),
  };

  return {
    esp32_1,
    rpi5Vision,
    nextScanProgressPct,
    scanJustCompleted,
  };
}

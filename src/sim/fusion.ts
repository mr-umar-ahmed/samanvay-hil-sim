import type {
  Esp32SensorReading,
  FusionResult,
  HazardType,
  RpiVisionReading,
  VotingChannelResult,
} from './types';

export const VOTING_CONFIDENCE_THRESHOLD = 0.65;
export const REQUIRED_CORROBORATING_VOTES = 2;

/**
 * Confidence-based 2-of-3 Sensor Voting Engine.
 *
 * Evaluates three independent physical sensing modalities:
 *   1. Hydro / Ultrasonic Level (ESP32 #1: Float Switch + HC-SR04)
 *   2. Kinetic / Optical Beam (ESP32 #1: MPU6050 Vibration + IR Break-Beam)
 *   3. Vision Inference (RPi 5 + Pi Camera Module 3)
 *
 * Safety invariant: a single noisy or faulted sensor (1-of-3) MUST NEVER trigger
 * block isolation or route diversion; >= 2 corroborating channels above threshold are required.
 */
export function evaluateSensorFusion(
  esp32_1: Esp32SensorReading,
  rpi5: RpiVisionReading,
  nowMs: number
): FusionResult {
  // Channel 1: Hydro / Ultrasonic Level (Float Switch + HC-SR04)
  let hydroConf = Math.min(0.32, Math.max(0.02, (esp32_1.waterLevelCm - 0.3) / 10));
  let hydroDetail = `Dry (${esp32_1.waterLevelCm.toFixed(1)} cm, Float OFF)`;

  if (esp32_1.floatSwitch && esp32_1.waterLevelCm >= 3.0) {
    hydroConf = 0.96;
    hydroDetail = `Flood Corroborated (${esp32_1.waterLevelCm.toFixed(1)} cm + Float ON)`;
  } else if (esp32_1.waterLevelCm >= 3.0) {
    hydroConf = 0.72;
    hydroDetail = `HC-SR04 Spike Only (${esp32_1.waterLevelCm.toFixed(1)} cm, Float OFF)`;
  } else if (esp32_1.floatSwitch) {
    hydroConf = 0.70;
    hydroDetail = `Float Contact Only (${esp32_1.waterLevelCm.toFixed(1)} cm)`;
  }

  // Channel 2: Kinetic / Break-Beam (MPU6050 + IR Break-Beam)
  const vibConf =
    esp32_1.vibrationAxesG.rmsG >= 0.25
      ? Math.min(0.94, 0.56 + esp32_1.vibrationAxesG.rmsG * 0.6)
      : Math.min(0.24, esp32_1.vibrationAxesG.rmsG * 0.8);
  const beamConf = esp32_1.irBreakBeam ? 0.92 : 0.03;
  const kineticBeamConf = Math.max(vibConf, beamConf);

  let kineticDetail = `Nominal (${esp32_1.vibrationAxesG.rmsG.toFixed(2)}g, IR Clear)`;
  if (esp32_1.irBreakBeam && esp32_1.vibrationAxesG.rmsG >= 0.25) {
    kineticDetail = `IR Obstructed + Vibration ${esp32_1.vibrationAxesG.rmsG.toFixed(2)}g`;
  } else if (esp32_1.irBreakBeam) {
    kineticDetail = `IR Break-Beam OBSTRUCTED`;
  } else if (esp32_1.vibrationAxesG.rmsG >= 0.25) {
    kineticDetail = `MPU6050 Surge/Vibration (${esp32_1.vibrationAxesG.rmsG.toFixed(2)}g)`;
  }

  // Channel 3: RPi 5 + Pi Camera Module 3
  const visionConf = rpi5.obstacleConfidence;
  const visionDetail =
    rpi5.detectedClass === 'NONE'
      ? `Track Clear (${Math.round(visionConf * 100)}%)`
      : `${rpi5.detectedClass} (${Math.round(visionConf * 100)}%)`;

  const channels: VotingChannelResult[] = [
    {
      id: 'HYDRO_LEVEL',
      label: 'Ch 1: Hydro / Level',
      sources: 'Float + HC-SR04',
      confidence: Number(hydroConf.toFixed(2)),
      threshold: VOTING_CONFIDENCE_THRESHOLD,
      voted: hydroConf >= VOTING_CONFIDENCE_THRESHOLD,
      detail: hydroDetail,
    },
    {
      id: 'KINETIC_BEAM',
      label: 'Ch 2: Kinetic / Beam',
      sources: 'MPU6050 + IR Beam',
      confidence: Number(kineticBeamConf.toFixed(2)),
      threshold: VOTING_CONFIDENCE_THRESHOLD,
      voted: kineticBeamConf >= VOTING_CONFIDENCE_THRESHOLD,
      detail: kineticDetail,
    },
    {
      id: 'VISION_RPI5',
      label: 'Ch 3: Pi Cam Vision',
      sources: 'RPi 5 + Cam v3',
      confidence: Number(visionConf.toFixed(2)),
      threshold: VOTING_CONFIDENCE_THRESHOLD,
      voted: visionConf >= VOTING_CONFIDENCE_THRESHOLD,
      detail: visionDetail,
    },
  ];

  const votedChannels = channels.filter((c) => c.voted);
  const votesCount = votedChannels.length;

  let status: FusionResult['status'] = 'NOMINAL';
  let suppressedReason: string | null = null;
  let hazardType: HazardType = 'NONE';

  if (votesCount >= REQUIRED_CORROBORATING_VOTES) {
    status = 'CONFIRMED';
    const hasFlood = channels[0].voted && esp32_1.floatSwitch;
    const hasDebris = esp32_1.irBreakBeam && channels[2].voted;
    if (hasFlood && hasDebris) {
      hazardType = 'FLOOD_AND_OBSTRUCTION';
    } else if (hasFlood) {
      hazardType = 'FLOOD';
    } else {
      hazardType = 'OBSTRUCTION';
    }
  } else if (votesCount === 1) {
    status = 'SUPPRESSED';
    const single = votedChannels[0];
    suppressedReason = `Single-channel alert from ${single.label} (${single.detail}) suppressed — requires >= 2/3 corroborating votes.`;
  }

  const overallConfidence =
    votesCount === 0
      ? Math.max(...channels.map((c) => c.confidence))
      : Number(
          (
            votedChannels.reduce((acc, c) => acc + c.confidence, 0) / votedChannels.length
          ).toFixed(2)
        );

  return {
    timestampMs: nowMs,
    channels,
    votesCount,
    requiredVotes: REQUIRED_CORROBORATING_VOTES,
    totalChannels: channels.length,
    status,
    hazardType,
    suppressedReason,
    overallConfidence,
  };
}

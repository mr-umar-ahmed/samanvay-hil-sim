export type PipelineStage = 'PERCEIVE' | 'DECIDE' | 'ACT' | 'VERIFY' | 'FAIL-SAFE';

export type TrackRoute = 'TRACK_A' | 'TRACK_B';
export type TurnoutPosition = 'TRACK_A' | 'TRANSITIONING' | 'TRACK_B';
export type SignalAspect = 'GREEN' | 'RED';
export type BlockPowerState = 'ON_12V' | 'CUT_0V';

export type MqttTopic =
  | 'samanvay/sensors/esp32_1'
  | 'samanvay/vision/rpi5'
  | 'samanvay/cmd/esp32_2'
  | 'samanvay/feedback/esp32_2'
  | 'samanvay/system/heartbeat';

export interface MqttMessage {
  id: number;
  seq: number;
  timestampMs: number;
  isoTime: string;
  topic: MqttTopic;
  qos: 0 | 1;
  simulatedLatencyMs: number;
  delivered: boolean;
  dropReason?: string;
  payload: Record<string, unknown>;
}

export type FalseSensorTarget = 'HC_SR04' | 'MPU6050' | 'IR_BEAM' | 'PI_CAM';

export interface FaultInjectionState {
  floodActive: boolean;
  debrisActive: boolean;
  falseSingleSensorActive: boolean;
  falseSingleSensorTarget: FalseSensorTarget;
  turnoutJamActive: boolean;
  commsDropped: boolean;
  piCamVerifyScanActive: boolean;
  unsafePlanTestActive: boolean;
}

export interface Esp32SensorReading {
  timestampMs: number;
  floatSwitch: boolean;
  waterLevelCm: number;
  vibrationAxesG: {
    x: number;
    y: number;
    z: number;
    rmsG: number;
  };
  irBreakBeam: boolean;
  sensorHealth: 'OK' | 'DEGRADED';
}

export interface RpiVisionReading {
  timestampMs: number;
  obstacleConfidence: number;
  detectedClass: 'NONE' | 'TRACK_DEBRIS' | 'FLOOD_WATER' | 'FALSE_ARTIFACT';
  hazardCleared: boolean;
  verifyingClearance: boolean;
  scanProgressPct: number;
  inferenceLatencyMs: number;
}

export interface VotingChannelResult {
  id: 'HYDRO_LEVEL' | 'KINETIC_BEAM' | 'VISION_RPI5';
  label: string;
  sources: string;
  confidence: number;
  threshold: number;
  voted: boolean;
  detail: string;
}

export type HazardType = 'NONE' | 'FLOOD' | 'OBSTRUCTION' | 'FLOOD_AND_OBSTRUCTION';

export interface FusionResult {
  timestampMs: number;
  channels: VotingChannelResult[];
  votesCount: number;
  requiredVotes: number;
  totalChannels: number;
  status: 'NOMINAL' | 'SUPPRESSED' | 'CONFIRMED';
  hazardType: HazardType;
  suppressedReason: string | null;
  overallConfidence: number;
}

export interface ResponsePlan {
  planId: string;
  timestampMs: number;
  isolatedBlocks: string[];
  shadowLockedBlocks: string[];
  targetRoute: TrackRoute;
  commandedTurnout: TrackRoute;
  commandedSignalA: SignalAspect;
  commandedSignalB: SignalAspect;
  commandedBlockAPower: BlockPowerState;
  reliefPriority: 'P0_NORMAL_FLOW' | 'P1_REROUTE_BYPASS' | 'P2_HOLD_AND_ISOLATE' | 'P3_FAIL_SAFE_HALT';
  blockReleaseAuthorized: boolean;
  solverTimeMs: number;
  rationale: string;
  actuationSteps: string[];
  isSimulatedUnsafeTest?: boolean;
}

export type InvariantRuleId =
  | 'NO_CONFLICTING_ROUTES'
  | 'NO_TURNOUT_UNDER_OCCUPIED_BLOCK'
  | 'SIGNAL_RED_BEFORE_POWER_CUT'
  | 'NO_UNVERIFIED_BLOCK_RELEASE';

export interface InvariantRuleCheck {
  id: InvariantRuleId;
  name: string;
  description: string;
  passed: boolean;
  reason: string;
}

export interface InvariantCheckResult {
  approved: boolean;
  timestampMs: number;
  checks: InvariantRuleCheck[];
  rejectedReasons: string[];
}

export interface ActuatorCommand {
  commandedTurnout: TrackRoute;
  commandedSignalA: SignalAspect;
  commandedSignalB: SignalAspect;
  commandedBlockAPower: BlockPowerState;
  emergencyHold: boolean;
  issuedAtMs: number;
}

export interface Esp32ActuatorState {
  servoTargetAngleDeg: number;
  servoCurrentAngleDeg: number;
  servoThrowInProgress: boolean;
  servoCommandIssuedAtMs: number;
  servoJammed: boolean;
  relayTrackAPower: BlockPowerState;
  measuredTrackAVoltageV: number;
  signalALed: SignalAspect;
  signalBLed: SignalAspect;
  reedSwitchPosition: TurnoutPosition;
  irOccupancyMainA: boolean;
  irOccupancyTurnout: boolean;
  irOccupancyLoopB: boolean;
  lastUpdatedMs: number;
}

export type ReconciliationStatus = 'MATCH' | 'TRANSITION' | 'DISCREPANCY';

export interface ReconciliationRow {
  id: string;
  subsystem: string;
  commandedExpected: string;
  observedHardware: string;
  status: ReconciliationStatus;
  detail: string;
}

export interface ReconciliationReport {
  timestampMs: number;
  overallStatus: 'VERIFIED' | 'TRANSITIONING' | 'FAIL_SAFE';
  failSafeTriggered: boolean;
  failSafeReasons: string[];
  heartbeatAgeMs: number;
  rows: ReconciliationRow[];
}

export type OccupancyZone = 'APPROACH' | 'TURNOUT' | 'TRACK_A_MAIN' | 'TRACK_B_LOOP' | 'RETURN_LOOP';

export interface TrainPose {
  x: number;
  y: number;
  angleDeg: number;
}

export interface TrainState {
  running: boolean;
  progress: number;
  activeBranch: TrackRoute;
  speedScaleKmh: number;
  speedMmPerSec: number;
  haltedBySafety: boolean;
  haltReason: string | null;
  position: TrainPose;
  cars: TrainPose[];
  occupancyZone: OccupancyZone;
}

export interface TelemetrySnapshot {
  solverLatencyMs: number;
  e2eLatencyMs: number;
  mqttAvgLatencyMs: number;
  loopTickCount: number;
  activeStage: PipelineStage;
}

import { stepEsp32Actuators } from './esp32Actuators';
import { simulatePerceptionHardware } from './esp32Sensors';
import { evaluateSensorFusion } from './fusion';
import { createMqttBroker, SimulatedMqttBroker } from './mqttBus';
import { computeResponsePlan, independentInvariantChecker } from './plannerAndChecker';
import { reconcileDigitalTwinState } from './reconciler';
import { TRACK_GEOMETRY } from './trackGeometry';
import type {
  ActuatorCommand,
  Esp32ActuatorState,
  Esp32SensorReading,
  FaultInjectionState,
  FusionResult,
  InvariantCheckResult,
  MqttMessage,
  PipelineStage,
  ReconciliationReport,
  ResponsePlan,
  RpiVisionReading,
  TelemetrySnapshot,
  TrainState,
} from './types';

export interface HilSnapshot {
  simTimeMs: number;
  faults: FaultInjectionState;
  requiresVisualClearance: boolean;
  esp32_1: Esp32SensorReading;
  rpi5: RpiVisionReading;
  fusion: FusionResult;
  plan: ResponsePlan;
  invariants: InvariantCheckResult;
  esp2: Esp32ActuatorState;
  reconciliation: ReconciliationReport;
  train: TrainState;
  telemetry: TelemetrySnapshot;
  mqttMessages: MqttMessage[];
  mqttStats: ReturnType<SimulatedMqttBroker['getStats']>;
}

const TRAIN_CRUISE_PX_PER_SEC = 108;
const CAR_SPACING_PX = 40;

export function createInitialFaults(): FaultInjectionState {
  return {
    floodActive: false,
    debrisActive: false,
    falseSingleSensorActive: false,
    falseSingleSensorTarget: 'MPU6050',
    turnoutJamActive: false,
    commsDropped: false,
    piCamVerifyScanActive: false,
    unsafePlanTestActive: false,
  };
}

export class HilSimulationEngine {
  private broker: SimulatedMqttBroker;
  private simTimeMs = 0;
  private loopTickCount = 0;
  private lastMqttPublishMs = -500;
  private lastHeartbeatMs = -500;
  private lastCmdSignature = '';
  private stageCycleMs = 0;

  private faults: FaultInjectionState = createInitialFaults();
  private requiresVisualClearance = false;
  private prevWaterLevelCm = 0.45;
  private prevScanProgressPct = 100;

  private trainDistPx = 15;
  private trainBranch: TrainState['activeBranch'] = 'TRACK_A';
  private trainRunning = true;
  private trainSpeedFactor = 1.0;

  private esp2State: Esp32ActuatorState;
  private currentSnapshot: HilSnapshot;

  constructor() {
    this.broker = createMqttBroker(0);
    this.esp2State = {
      servoTargetAngleDeg: 0,
      servoCurrentAngleDeg: 0,
      servoThrowInProgress: false,
      servoCommandIssuedAtMs: 0,
      servoJammed: false,
      relayTrackAPower: 'ON_12V',
      measuredTrackAVoltageV: 11.98,
      signalALed: 'GREEN',
      signalBLed: 'RED',
      reedSwitchPosition: 'TRACK_A',
      irOccupancyMainA: false,
      irOccupancyTurnout: false,
      irOccupancyLoopB: false,
      lastUpdatedMs: 0,
    };
    this.currentSnapshot = this.step(50, true);
  }

  public getFaults(): FaultInjectionState {
    return { ...this.faults };
  }

  public getSnapshot(): HilSnapshot {
    return this.currentSnapshot;
  }

  public setTrainRunning(running: boolean): void {
    this.trainRunning = running;
  }

  public isTrainRunning(): boolean {
    return this.trainRunning;
  }

  public toggleFlood(): boolean {
    this.faults.floodActive = !this.faults.floodActive;
    if (this.faults.floodActive) {
      this.requiresVisualClearance = true;
      this.faults.piCamVerifyScanActive = false;
      this.prevScanProgressPct = 0;
    }
    return this.faults.floodActive;
  }

  public setFlood(active: boolean): void {
    this.faults.floodActive = active;
    if (active) {
      this.requiresVisualClearance = true;
      this.faults.piCamVerifyScanActive = false;
      this.prevScanProgressPct = 0;
    }
  }

  public toggleDebris(): boolean {
    this.faults.debrisActive = !this.faults.debrisActive;
    if (this.faults.debrisActive) {
      this.requiresVisualClearance = true;
      this.faults.piCamVerifyScanActive = false;
      this.prevScanProgressPct = 0;
    }
    return this.faults.debrisActive;
  }

  public setDebris(active: boolean): void {
    this.faults.debrisActive = active;
    if (active) {
      this.requiresVisualClearance = true;
      this.faults.piCamVerifyScanActive = false;
      this.prevScanProgressPct = 0;
    }
  }

  public triggerFalseSingleSensor(target?: FaultInjectionState['falseSingleSensorTarget']): void {
    if (target) {
      this.faults.falseSingleSensorTarget = target;
      this.faults.falseSingleSensorActive = true;
      return;
    }
    if (this.faults.falseSingleSensorActive) {
      this.faults.falseSingleSensorActive = false;
    } else {
      const targets: FaultInjectionState['falseSingleSensorTarget'][] = [
        'MPU6050',
        'IR_BEAM',
        'HC_SR04',
        'PI_CAM',
      ];
      const nextIdx = (targets.indexOf(this.faults.falseSingleSensorTarget) + 1) % targets.length;
      this.faults.falseSingleSensorTarget = targets[nextIdx];
      this.faults.falseSingleSensorActive = true;
    }
  }

  public setFalseSingleSensor(
    active: boolean,
    target?: FaultInjectionState['falseSingleSensorTarget']
  ): void {
    if (target) this.faults.falseSingleSensorTarget = target;
    this.faults.falseSingleSensorActive = active;
  }

  public toggleTurnoutJam(): boolean {
    this.faults.turnoutJamActive = !this.faults.turnoutJamActive;
    return this.faults.turnoutJamActive;
  }

  public setTurnoutJam(active: boolean): void {
    this.faults.turnoutJamActive = active;
  }

  public toggleCommsDrop(): boolean {
    this.faults.commsDropped = !this.faults.commsDropped;
    this.broker.setCommsDrop(this.faults.commsDropped);
    return this.faults.commsDropped;
  }

  public setCommsDrop(dropped: boolean): void {
    this.faults.commsDropped = dropped;
    this.broker.setCommsDrop(dropped);
  }

  public toggleUnsafePlanTest(): boolean {
    this.faults.unsafePlanTestActive = !this.faults.unsafePlanTestActive;
    return this.faults.unsafePlanTestActive;
  }

  public clearHazardAndVerify(): void {
    this.faults.floodActive = false;
    this.faults.debrisActive = false;
    this.faults.falseSingleSensorActive = false;
    this.faults.turnoutJamActive = false;
    this.faults.unsafePlanTestActive = false;
    this.faults.commsDropped = false;
    this.broker.setCommsDrop(false);
    this.requiresVisualClearance = true;
    this.prevScanProgressPct = 0;
    this.faults.piCamVerifyScanActive = true;
  }

  public positionTrainForApproachDemo(): void {
    // Place train cleanly on west return curve approaching Turnout #1 if needed for smooth auto-demo
    const total =
      this.trainBranch === 'TRACK_B'
        ? TRACK_GEOMETRY.totalLengthB
        : TRACK_GEOMETRY.totalLengthA;
    this.trainDistPx = total - 95;
  }

  public clearMqttLog(): void {
    this.broker.clearLog();
  }

  public reset(): HilSnapshot {
    this.simTimeMs = 0;
    this.loopTickCount = 0;
    this.lastMqttPublishMs = -500;
    this.lastHeartbeatMs = -500;
    this.lastCmdSignature = '';
    this.faults = createInitialFaults();
    this.requiresVisualClearance = false;
    this.prevWaterLevelCm = 0.45;
    this.prevScanProgressPct = 100;
    this.trainDistPx = 15;
    this.trainBranch = 'TRACK_A';
    this.trainRunning = true;
    this.trainSpeedFactor = 1.0;
    this.broker.reset(0);
    this.esp2State = {
      servoTargetAngleDeg: 0,
      servoCurrentAngleDeg: 0,
      servoThrowInProgress: false,
      servoCommandIssuedAtMs: 0,
      servoJammed: false,
      relayTrackAPower: 'ON_12V',
      measuredTrackAVoltageV: 11.98,
      signalALed: 'GREEN',
      signalBLed: 'RED',
      reedSwitchPosition: 'TRACK_A',
      irOccupancyMainA: false,
      irOccupancyTurnout: false,
      irOccupancyLoopB: false,
      lastUpdatedMs: 0,
    };
    this.currentSnapshot = this.step(50, true);
    return this.currentSnapshot;
  }

  public step(dtMs: number, forcePublish = false): HilSnapshot {
    this.simTimeMs += dtMs;
    this.loopTickCount += 1;
    this.stageCycleMs = (this.stageCycleMs + dtMs) % 2400;

    // 1. PERCEIVE: Simulate ESP32 #1 + RPi 5 Camera Module 3
    const currentZone = TRACK_GEOMETRY.getZoneFromDist(this.trainBranch, this.trainDistPx);
    const perception = simulatePerceptionHardware({
      faults: this.faults,
      prevWaterLevelCm: this.prevWaterLevelCm,
      prevScanProgressPct: this.prevScanProgressPct,
      requiresVisualClearance: this.requiresVisualClearance,
      trainZone: currentZone,
      trainMoving: this.trainRunning && this.trainSpeedFactor > 0.05,
      dtMs,
      nowMs: this.simTimeMs,
    });

    this.prevWaterLevelCm = perception.esp32_1.waterLevelCm;
    this.prevScanProgressPct = perception.nextScanProgressPct;

    if (perception.scanJustCompleted) {
      this.faults.piCamVerifyScanActive = false;
      this.requiresVisualClearance = false;
      perception.rpi5Vision.hazardCleared = true;
      perception.rpi5Vision.verifyingClearance = false;
    }

    // 2. FUSION: 2-of-3 Confidence Voting
    const fusion = evaluateSensorFusion(
      perception.esp32_1,
      perception.rpi5Vision,
      this.simTimeMs
    );

    // 3. DECIDE: CP-SAT Planner + Strictly Separate Independent Invariant Checker
    const plan = computeResponsePlan({
      fusion,
      rpi5: perception.rpi5Vision,
      esp2Observed: this.esp2State,
      requiresVisualClearance: this.requiresVisualClearance,
      turnoutJamTestRequested: this.faults.turnoutJamActive,
      commsDropped: this.faults.commsDropped,
      forceUnsafePlanForTest: this.faults.unsafePlanTestActive,
      nowMs: this.simTimeMs,
    });

    const invariants = independentInvariantChecker(plan, {
      esp2Observed: this.esp2State,
      rpi5: perception.rpi5Vision,
      fusion,
      requiresVisualClearance: this.requiresVisualClearance,
      commsDropped: this.faults.commsDropped,
      nowMs: this.simTimeMs,
    });

    // 4. ACT: Dispatch verified commands (pre-gate on invariant approval & comms link)
    const preEmergencyHold = !invariants.approved || this.faults.commsDropped;

    const command: ActuatorCommand = {
      commandedTurnout: invariants.approved
        ? plan.commandedTurnout
        : this.esp2State.reedSwitchPosition === 'TRACK_B'
          ? 'TRACK_B'
          : 'TRACK_A',
      commandedSignalA: preEmergencyHold ? 'RED' : plan.commandedSignalA,
      commandedSignalB: preEmergencyHold ? 'RED' : plan.commandedSignalB,
      commandedBlockAPower: preEmergencyHold ? 'CUT_0V' : plan.commandedBlockAPower,
      emergencyHold: preEmergencyHold,
      issuedAtMs: this.simTimeMs,
    };

    // Step physical ESP32 #2 actuators FIRST so target transitions update servoCommandIssuedAtMs
    // before the continuous reconciler evaluates mechanical throw timing vs jam timeout.
    this.esp2State = stepEsp32Actuators({
      prev: this.esp2State,
      command,
      turnoutJamActive: this.faults.turnoutJamActive,
      trainZone: currentZone,
      trainBranch: this.trainBranch,
      dtMs,
      nowMs: this.simTimeMs,
    });

    // 5. VERIFY (Reconcile): Compare Commanded/Expected vs Observed Hardware Feedback
    const heartbeatAgeMs = this.broker.getLastHeartbeatAgeMs(this.simTimeMs);
    const reconciliation = reconcileDigitalTwinState({
      plan,
      observed: this.esp2State,
      rpi5: perception.rpi5Vision,
      fusion,
      requiresVisualClearance: this.requiresVisualClearance,
      heartbeatAgeMs,
      commsDropped: this.faults.commsDropped,
      invariantRejected: !invariants.approved,
      nowMs: this.simTimeMs,
    });

    // Enforce immediate FAIL-SAFE hardware lock if reconciliation detected any discrepancy
    const emergencyHold = preEmergencyHold || reconciliation.failSafeTriggered;
    if (emergencyHold) {
      command.emergencyHold = true;
      command.commandedSignalA = 'RED';
      command.commandedSignalB = 'RED';
      command.commandedBlockAPower = 'CUT_0V';
      this.esp2State = {
        ...this.esp2State,
        signalALed: 'RED',
        signalBLed: 'RED',
        relayTrackAPower: 'CUT_0V',
        measuredTrackAVoltageV: 0.0,
      };
    }

    // 6. TRAIN KINEMATICS (Obeys physical Signals, 12V Block Power, Reed Switch & Fail-Safe)
    const train = this.stepTrainPhysics(
      dtMs,
      command,
      emergencyHold,
      reconciliation.failSafeReasons
    );

    // Update physical IR occupancy feedback based on new train pose
    const updatedZone = TRACK_GEOMETRY.getZoneFromDist(this.trainBranch, this.trainDistPx);
    this.esp2State.irOccupancyTurnout = updatedZone === 'TURNOUT';
    this.esp2State.irOccupancyMainA =
      updatedZone === 'TRACK_A_MAIN' && this.trainBranch === 'TRACK_A';
    this.esp2State.irOccupancyLoopB =
      updatedZone === 'TRACK_B_LOOP' && this.trainBranch === 'TRACK_B';

    // 7. MQTT BUS PUBLISHING (Simulated Local Mosquitto Broker)
    this.publishBusMessages(
      forcePublish,
      perception.esp32_1,
      perception.rpi5Vision,
      fusion,
      command,
      reconciliation
    );

    const mqttStats = this.broker.getStats();
    const activeStage = this.resolveActiveStage(reconciliation, invariants, plan);
    const e2eLatencyMs =
      plan.solverTimeMs +
      perception.rpi5Vision.inferenceLatencyMs +
      mqttStats.avgLatencyMs * 3 +
      (this.esp2State.servoThrowInProgress ? 350 : 28);

    const snapshot: HilSnapshot = {
      simTimeMs: this.simTimeMs,
      faults: { ...this.faults },
      requiresVisualClearance: this.requiresVisualClearance,
      esp32_1: perception.esp32_1,
      rpi5: perception.rpi5Vision,
      fusion,
      plan,
      invariants,
      esp2: { ...this.esp2State },
      reconciliation,
      train,
      telemetry: {
        solverLatencyMs: plan.solverTimeMs,
        e2eLatencyMs,
        mqttAvgLatencyMs: mqttStats.avgLatencyMs,
        loopTickCount: this.loopTickCount,
        activeStage,
      },
      mqttMessages: [...this.broker.getMessages()],
      mqttStats,
    };

    this.currentSnapshot = snapshot;
    return snapshot;
  }

  private stepTrainPhysics(
    dtMs: number,
    command: ActuatorCommand,
    emergencyHold: boolean,
    failSafeReasons: string[]
  ): TrainState {
    const totalLen =
      this.trainBranch === 'TRACK_B'
        ? TRACK_GEOMETRY.totalLengthB
        : TRACK_GEOMETRY.totalLengthA;
    const switchDist = TRACK_GEOMETRY.branchSwitchDist;

    let haltedBySafety = false;
    let haltReason: string | null = null;

    if (emergencyHold) {
      haltedBySafety = true;
      haltReason = failSafeReasons[0] ?? 'FAIL-SAFE HOLD ACTIVE';
    } else if (
      this.trainDistPx >= switchDist - 42 &&
      this.trainDistPx < switchDist - 4
    ) {
      // Train at Approach / Junction Home Gate before Turnout #1
      if (this.esp2State.reedSwitchPosition === 'TRANSITIONING') {
        haltedBySafety = true;
        haltReason = 'Waiting for MG90S Turnout + Reed Switch lock';
      } else if (
        this.esp2State.reedSwitchPosition === 'TRACK_A' &&
        (this.esp2State.signalALed === 'RED' ||
          this.esp2State.relayTrackAPower === 'CUT_0V')
      ) {
        haltedBySafety = true;
        haltReason = 'Signal A RED / Block A 12V Power CUT';
      } else if (
        this.esp2State.reedSwitchPosition === 'TRACK_B' &&
        this.esp2State.signalBLed === 'RED'
      ) {
        haltedBySafety = true;
        haltReason = 'Signal B RED — holding at junction';
      }
    } else if (
      this.trainBranch === 'TRACK_A' &&
      this.trainDistPx >= switchDist &&
      this.trainDistPx <= switchDist + 135
    ) {
      // Already entered Track A prior to flood/debris zone — 12V relay cut stops train short of hazard
      if (
        this.esp2State.relayTrackAPower === 'CUT_0V' ||
        this.esp2State.signalALed === 'RED'
      ) {
        haltedBySafety = true;
        haltReason = 'Block A 12V Power CUT (0V) — train stopped short of hazard';
      }
    }

    const shouldMove = this.trainRunning && !haltedBySafety;
    const targetFactor = shouldMove ? 1.0 : 0.0;
    const accelRate = shouldMove ? 3.2 : 6.5;
    const maxFactorStep = (accelRate * dtMs) / 1000;
    if (Math.abs(targetFactor - this.trainSpeedFactor) <= maxFactorStep) {
      this.trainSpeedFactor = targetFactor;
    } else {
      this.trainSpeedFactor += Math.sign(targetFactor - this.trainSpeedFactor) * maxFactorStep;
    }

    const prevDist = this.trainDistPx;
    const nextDist = prevDist + TRAIN_CRUISE_PX_PER_SEC * this.trainSpeedFactor * (dtMs / 1000);

    // Check crossing of Turnout #1 toe (dist = switchDist)
    if (prevDist < switchDist && nextDist >= switchDist) {
      if (this.esp2State.reedSwitchPosition === 'TRACK_B') {
        this.trainBranch = 'TRACK_B';
      } else {
        this.trainBranch = 'TRACK_A';
      }
    }

    const activeTotal =
      this.trainBranch === 'TRACK_B'
        ? TRACK_GEOMETRY.totalLengthB
        : TRACK_GEOMETRY.totalLengthA;

    this.trainDistPx = ((nextDist % activeTotal) + activeTotal) % activeTotal;

    const leadPose = TRACK_GEOMETRY.samplePose(this.trainBranch, this.trainDistPx);
    const car1Pose = TRACK_GEOMETRY.samplePose(
      this.trainBranch,
      this.trainDistPx - CAR_SPACING_PX
    );
    const car2Pose = TRACK_GEOMETRY.samplePose(
      this.trainBranch,
      this.trainDistPx - CAR_SPACING_PX * 2
    );

    const occupancyZone = TRACK_GEOMETRY.getZoneFromDist(this.trainBranch, this.trainDistPx);

    // Scale equivalent: 1:87 HO scale cruise ~ 72 km/h (230 mm/s on bench)
    const speedScaleKmh = Math.round(72 * this.trainSpeedFactor);
    const speedMmPerSec = Math.round(230 * this.trainSpeedFactor);

    // Keep unused parameter warning away if needed
    void command;
    void totalLen;

    return {
      running: this.trainRunning,
      progress: Number((this.trainDistPx / activeTotal).toFixed(3)),
      activeBranch: this.trainBranch,
      speedScaleKmh,
      speedMmPerSec,
      haltedBySafety,
      haltReason,
      position: leadPose,
      cars: [leadPose, car1Pose, car2Pose],
      occupancyZone,
    };
  }

  private resolveActiveStage(
    reconciliation: ReconciliationReport,
    invariants: InvariantCheckResult,
    plan: ResponsePlan
  ): PipelineStage {
    if (reconciliation.failSafeTriggered || !invariants.approved) {
      return 'FAIL-SAFE';
    }
    if (this.esp2State.servoThrowInProgress) {
      return 'ACT';
    }
    if (this.faults.piCamVerifyScanActive) {
      return 'VERIFY';
    }
    if (plan.targetRoute === 'TRACK_B' && reconciliation.overallStatus === 'VERIFIED') {
      // Cycle highlight crisply across 1->2->3->4 during continuous closed-loop operation
      const idx = Math.floor(this.stageCycleMs / 600);
      return (['PERCEIVE', 'DECIDE', 'ACT', 'VERIFY'] as PipelineStage[])[idx];
    }
    const idx = Math.floor(this.stageCycleMs / 600);
    return (['PERCEIVE', 'DECIDE', 'ACT', 'VERIFY'] as PipelineStage[])[idx];
  }

  private publishBusMessages(
    forcePublish: boolean,
    esp1: Esp32SensorReading,
    rpi5: RpiVisionReading,
    fusion: FusionResult,
    command: ActuatorCommand,
    reconciliation: ReconciliationReport
  ): void {
    const cmdSig = `${command.commandedTurnout}|${command.commandedSignalA}|${command.commandedSignalB}|${command.commandedBlockAPower}|${command.emergencyHold}`;
    const cmdChanged = cmdSig !== this.lastCmdSignature;

    if (cmdChanged || forcePublish) {
      this.lastCmdSignature = cmdSig;
      this.broker.publish(
        'samanvay/cmd/esp32_2',
        {
          turnout: command.commandedTurnout,
          sigA: command.commandedSignalA,
          sigB: command.commandedSignalB,
          relayA: command.commandedBlockAPower,
          failSafeHold: command.emergencyHold,
        },
        1,
        this.simTimeMs
      );
    }

    if (forcePublish || this.simTimeMs - this.lastMqttPublishMs >= 650) {
      this.lastMqttPublishMs = this.simTimeMs;

      this.broker.publish(
        'samanvay/sensors/esp32_1',
        {
          waterCm: esp1.waterLevelCm,
          float: esp1.floatSwitch ? 'ON' : 'OFF',
          vibRmsG: esp1.vibrationAxesG.rmsG,
          irBeam: esp1.irBreakBeam ? 'OBSTRUCTED' : 'CLEAR',
          votes: `${fusion.votesCount}/3:${fusion.status}`,
        },
        0,
        this.simTimeMs
      );

      this.broker.publish(
        'samanvay/vision/rpi5',
        {
          class: rpi5.detectedClass,
          conf: rpi5.obstacleConfidence,
          cleared: rpi5.hazardCleared,
          scanPct: rpi5.scanProgressPct,
        },
        0,
        this.simTimeMs
      );

      this.broker.publish(
        'samanvay/feedback/esp32_2',
        {
          reed: this.esp2State.reedSwitchPosition,
          servoDeg: this.esp2State.servoCurrentAngleDeg,
          railV: this.esp2State.measuredTrackAVoltageV,
          sigA: this.esp2State.signalALed,
          sigB: this.esp2State.signalBLed,
          reconcile: reconciliation.overallStatus,
        },
        1,
        this.simTimeMs
      );
    }

    if (forcePublish || this.simTimeMs - this.lastHeartbeatMs >= 320) {
      this.lastHeartbeatMs = this.simTimeMs;
      this.broker.publish(
        'samanvay/system/heartbeat',
        {
          esp32_1: 'ONLINE',
          esp32_2: 'ONLINE',
          rpi5: 'ONLINE',
          twinSync: reconciliation.overallStatus,
        },
        0,
        this.simTimeMs
      );
    }
  }
}

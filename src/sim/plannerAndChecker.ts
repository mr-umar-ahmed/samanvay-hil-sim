import type {
  Esp32ActuatorState,
  FusionResult,
  InvariantCheckResult,
  InvariantRuleCheck,
  ResponsePlan,
  RpiVisionReading,
} from './types';

export interface PlannerInput {
  fusion: FusionResult;
  rpi5: RpiVisionReading;
  esp2Observed: Esp32ActuatorState;
  requiresVisualClearance: boolean;
  turnoutJamTestRequested: boolean;
  commsDropped: boolean;
  forceUnsafePlanForTest: boolean;
  nowMs: number;
}

export interface CheckerContext {
  esp2Observed: Esp32ActuatorState;
  rpi5: RpiVisionReading;
  fusion: FusionResult;
  requiresVisualClearance: boolean;
  commsDropped: boolean;
  nowMs: number;
}

/**
 * MODULE A: CP-SAT Constrained Disruption Response Planner (Simulated Laptop Digital Twin)
 *
 * Produces a candidate operational response plan (block isolation, shadow-block locking,
 * Track A -> Track B reroute, signal & power sequencing, relief priority) with simulated
 * solver wall-time (<400ms hardware target).
 *
 * Strictly separated from `independentInvariantChecker()` — the planner CANNOT actuate hardware
 * directly without passing the independent safety invariant gate.
 */
export function computeResponsePlan(input: PlannerInput): ResponsePlan {
  const {
    fusion,
    rpi5,
    esp2Observed,
    requiresVisualClearance,
    turnoutJamTestRequested,
    commsDropped,
    forceUnsafePlanForTest,
    nowMs,
  } = input;

  // Deterministic simulated CP-SAT solver wall time (118 - 245 ms, within <400ms target)
  const complexityOffset =
    fusion.status === 'CONFIRMED' ? 76 : requiresVisualClearance ? 44 : 18;
  const jitter = (Math.floor(nowMs / 250) * 19) % 48;
  const solverTimeMs = 115 + complexityOffset + jitter;
  const planId = `PLAN-${String(Math.floor(nowMs / 250) % 10000).padStart(4, '0')}`;

  // Optional test hook so judges can verify independentInvariantChecker() explicitly rejects unsafe plans
  if (forceUnsafePlanForTest) {
    return {
      planId: `${planId}-UNSAFE-TEST`,
      timestampMs: nowMs,
      isolatedBlocks: ['BLOCK_A_MAIN'],
      shadowLockedBlocks: [],
      targetRoute: 'TRACK_A',
      commandedTurnout: 'TRACK_B',
      commandedSignalA: 'GREEN',
      commandedSignalB: 'GREEN',
      commandedBlockAPower: 'CUT_0V',
      reliefPriority: 'P0_NORMAL_FLOW',
      blockReleaseAuthorized: true,
      solverTimeMs,
      rationale:
        'INJECTED UNSAFE CANDIDATE PLAN: Dual GREEN + Power Cut under GREEN + Unverified Block Release.',
      actuationSteps: [
        'UNSAFE: Authorize Signal A GREEN + Signal B GREEN simultaneously',
        'UNSAFE: Cut Track A 12V while Signal A is GREEN',
        'UNSAFE: Release Track A without Pi Camera clearance',
      ],
      isSimulatedUnsafeTest: true,
    };
  }

  // 1. Comms / MQTT Heartbeat Loss -> Immediate Fail-Safe Halt Plan
  if (commsDropped) {
    return {
      planId,
      timestampMs: nowMs,
      isolatedBlocks: ['BLOCK_A_MAIN', 'TURNOUT_INTERLOCK'],
      shadowLockedBlocks: ['BLOCK_A_APPROACH_SHADOW', 'BLOCK_B_MERGE_SHADOW'],
      targetRoute: 'TRACK_A',
      commandedTurnout: esp2Observed.reedSwitchPosition === 'TRACK_B' ? 'TRACK_B' : 'TRACK_A',
      commandedSignalA: 'RED',
      commandedSignalB: 'RED',
      commandedBlockAPower: 'CUT_0V',
      reliefPriority: 'P3_FAIL_SAFE_HALT',
      blockReleaseAuthorized: false,
      solverTimeMs,
      rationale: 'Local MQTT heartbeat lost — fail-safe hold across all junctions, block release locked.',
      actuationSteps: [
        '1. Hold Signal A -> RED & Signal B -> RED',
        '2. Cut Track A 12V Traction Relay -> 0V',
        '3. Freeze Turnout & Lock Block Release',
      ],
    };
  }

  const hazardPresent =
    fusion.status === 'CONFIRMED' || (requiresVisualClearance && !rpi5.hazardCleared);

  // 2. Confirmed Disruption OR Awaiting Pi Cam Clearance OR Live Turnout Jam Divert Test
  if (hazardPresent || turnoutJamTestRequested) {
    const canThrowTurnout = !esp2Observed.irOccupancyTurnout;
    const desiredTurnout = canThrowTurnout
      ? 'TRACK_B'
      : esp2Observed.reedSwitchPosition === 'TRACK_B'
        ? 'TRACK_B'
        : 'TRACK_A';

    const rerouteReady = desiredTurnout === 'TRACK_B';

    return {
      planId,
      timestampMs: nowMs,
      isolatedBlocks: ['BLOCK_A_MAIN'],
      shadowLockedBlocks: ['BLOCK_A_APPROACH_SHADOW'],
      targetRoute: rerouteReady ? 'TRACK_B' : 'TRACK_A',
      commandedTurnout: desiredTurnout,
      commandedSignalA: 'RED',
      commandedSignalB: rerouteReady ? 'GREEN' : 'RED',
      commandedBlockAPower: 'CUT_0V',
      reliefPriority: rerouteReady ? 'P1_REROUTE_BYPASS' : 'P2_HOLD_AND_ISOLATE',
      blockReleaseAuthorized: false,
      solverTimeMs,
      rationale: !canThrowTurnout
        ? 'Turnout fouling zone occupied — holding points & cutting Block A 12V power.'
        : turnoutJamTestRequested && !hazardPresent
          ? 'Divert command issued to Track B (testing MG90S servo & Reed Switch feedback).'
          : fusion.status === 'CONFIRMED'
            ? `2-of-3 confirmed ${fusion.hazardType} on Track A — isolating Block A & rerouting to Track B.`
            : 'Physical sensor clear; awaiting RPi 5 Pi Camera verification before unlocking Block A.',
      actuationSteps: !canThrowTurnout
        ? [
            '1. Set Signal A -> RED & Signal B -> RED',
            '2. Cut Track A 12V Block Relay -> 0V',
            '3. Hold Turnout (Occupied Fouling Block)',
          ]
        : [
            '1. Set Signal A -> RED (Protect Main Line)',
            '2. Cut Track A 12V Block Relay -> 0V',
            '3. Command MG90S Turnout -> TRACK_B (42°)',
            '4. Authorize Signal B -> GREEN after Reed Verify',
          ],
    };
  }

  // 3. Normal Verified Operation on Track A
  // Ensure we don't throw turnout back from Track B -> Track A while turnout zone is occupied!
  const needReturnThrow = esp2Observed.reedSwitchPosition !== 'TRACK_A';
  if (needReturnThrow && esp2Observed.irOccupancyTurnout) {
    return {
      planId,
      timestampMs: nowMs,
      isolatedBlocks: [],
      shadowLockedBlocks: ['TURNOUT_PROTECTION_SHADOW'],
      targetRoute: 'TRACK_B',
      commandedTurnout: 'TRACK_B',
      commandedSignalA: 'RED',
      commandedSignalB: 'GREEN',
      commandedBlockAPower: 'ON_12V',
      reliefPriority: 'P1_REROUTE_BYPASS',
      blockReleaseAuthorized: true,
      solverTimeMs,
      rationale: 'Clearance verified, waiting for train to clear turnout before restoring Track A.',
      actuationSteps: [
        '1. Hold Turnout at TRACK_B while turnout zone occupied',
        '2. Keep Signal A -> RED until points lock to TRACK_A',
      ],
    };
  }

  return {
    planId,
    timestampMs: nowMs,
    isolatedBlocks: [],
    shadowLockedBlocks: [],
    targetRoute: 'TRACK_A',
    commandedTurnout: 'TRACK_A',
    commandedSignalA: 'GREEN',
    commandedSignalB: 'RED',
    commandedBlockAPower: 'ON_12V',
    reliefPriority: 'P0_NORMAL_FLOW',
    blockReleaseAuthorized: true,
    solverTimeMs,
    rationale:
      fusion.status === 'SUPPRESSED'
        ? `Nominal Track A corridor active (${fusion.suppressedReason})`
        : 'All Track A sensors nominal & Pi Camera verified clear — Main Line green.',
    actuationSteps: [
      '1. Confirm Signal B -> RED',
      '2. Command MG90S Turnout -> TRACK_A (0°)',
      '3. Energize Track A 12V Block Relay -> ON',
      '4. Set Signal A -> GREEN',
    ],
  };
}

/**
 * MODULE B: Independent Rule-Based Safety Invariant Checker
 *
 * Runs completely independently of the CP-SAT solver to verify every proposed plan
 * BEFORE commands are dispatched over MQTT to ESP32 #2. Rejects unsafe plans explicitly.
 */
export function independentInvariantChecker(
  plan: ResponsePlan,
  context: CheckerContext
): InvariantCheckResult {
  const { esp2Observed, rpi5, fusion, requiresVisualClearance, nowMs } = context;
  const checks: InvariantRuleCheck[] = [];

  // Invariant 1: No Conflicting Routes
  const dualGreen = plan.commandedSignalA === 'GREEN' && plan.commandedSignalB === 'GREEN';
  const greenIntoIsolatedA =
    plan.commandedSignalA === 'GREEN' && plan.isolatedBlocks.includes('BLOCK_A_MAIN');
  const rule1Pass = !dualGreen && !greenIntoIsolatedA;
  checks.push({
    id: 'NO_CONFLICTING_ROUTES',
    name: 'No Conflicting Routes',
    description: 'Never set Signal A & B GREEN simultaneously or route into isolated block.',
    passed: rule1Pass,
    reason: rule1Pass
      ? `Exclusive aspect (${plan.commandedSignalA}/${plan.commandedSignalB}); isolated blocks respected.`
      : dualGreen
        ? 'REJECT: Conflicting Signal A GREEN + Signal B GREEN proposed.'
        : 'REJECT: Signal A GREEN proposed into isolated BLOCK_A_MAIN.',
  });

  // Invariant 2: Turnout Not Thrown Under Occupied Block
  const currentPos =
    esp2Observed.reedSwitchPosition === 'TRANSITIONING'
      ? plan.commandedTurnout
      : esp2Observed.reedSwitchPosition;
  const turnoutMoveRequested =
    esp2Observed.reedSwitchPosition !== 'TRANSITIONING' &&
    plan.commandedTurnout !== currentPos;
  const rule2Pass = !(turnoutMoveRequested && esp2Observed.irOccupancyTurnout);
  checks.push({
    id: 'NO_TURNOUT_UNDER_OCCUPIED_BLOCK',
    name: 'No Turnout Under Occupied Block',
    description: 'Forbid MG90S switch movement when IR turnout occupancy sensor is active.',
    passed: rule2Pass,
    reason: rule2Pass
      ? esp2Observed.irOccupancyTurnout
        ? 'Turnout occupied — switch held stationary.'
        : 'Turnout fouling zone unoccupied; throw permitted.'
      : 'REJECT: Attempted turnout throw while IR turnout zone is occupied!',
  });

  // Invariant 3: Signal Set RED Before Power Cut
  const cuttingPowerWithGreen =
    plan.commandedBlockAPower === 'CUT_0V' && plan.commandedSignalA !== 'RED';
  const rule3Pass = !cuttingPowerWithGreen;
  checks.push({
    id: 'SIGNAL_RED_BEFORE_POWER_CUT',
    name: 'Signal RED Before Power Cut',
    description: 'Track A traction relay may only cut 12V when Signal A is commanded RED.',
    passed: rule3Pass,
    reason: rule3Pass
      ? plan.commandedBlockAPower === 'CUT_0V'
        ? 'Signal A = RED verified prior to 12V power cut.'
        : 'Block A energized (12V ON); proceed aspect permitted.'
      : 'REJECT: Attempted Block A 12V power cut while Signal A is GREEN!',
  });

  // Invariant 4: No Unverified Block Release
  const hazardStillActive = fusion.status === 'CONFIRMED';
  const attemptingReleaseWithoutVerify =
    (plan.blockReleaseAuthorized || plan.commandedSignalA === 'GREEN') &&
    (hazardStillActive || (requiresVisualClearance && !rpi5.hazardCleared));
  const rule4Pass = !attemptingReleaseWithoutVerify;
  checks.push({
    id: 'NO_UNVERIFIED_BLOCK_RELEASE',
    name: 'No Unverified Block Release',
    description: 'Block A release requires Pi Camera Hazard Cleared + nominal 2-of-3 fusion.',
    passed: rule4Pass,
    reason: rule4Pass
      ? requiresVisualClearance && !rpi5.hazardCleared
        ? 'Block A safely held locked until Pi Camera confirms track clear.'
        : 'Visual & sensor clearance verified.'
      : 'REJECT: Attempted Block A release before Pi Camera Hazard Cleared confirmation!',
  });

  const rejectedReasons = checks.filter((c) => !c.passed).map((c) => c.reason);

  return {
    approved: rejectedReasons.length === 0,
    timestampMs: nowMs,
    checks,
    rejectedReasons,
  };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlPanel, type AutoDemoStatus } from './components/ControlPanel';
import { HeaderBar } from './components/HeaderBar';
import { TelemetryCards } from './components/TelemetryCards';
import { TestbedCanvas } from './components/TestbedCanvas';
import { HilSimulationEngine, type HilSnapshot } from './sim/hilEngine';

interface DemoStepDef {
  title: string;
  caption: string;
  durationMs: number;
  run: (engine: HilSimulationEngine) => void;
}

const DEMO_STEPS: DemoStepDef[] = [
  {
    title: 'Baseline Loop',
    caption:
      'Normal Track A operation: 12V energized, Signal A GREEN, Reed Switch verified TRACK_A.',
    durationMs: 3200,
    run: (engine) => {
      engine.reset();
    },
  },
  {
    title: 'False 1-of-3 Glitch',
    caption:
      'Injecting single-sensor MPU6050 vibration spike (1-of-3). Fusion suppresses alarm; train continues uninterrupted.',
    durationMs: 3600,
    run: (engine) => {
      engine.setFalseSingleSensor(true, 'MPU6050');
    },
  },
  {
    title: 'Track A Flood -> Reroute B',
    caption:
      'Flood triggers Float + HC-SR04 + MPU6050 (2/3 CONFIRMED). Signal A RED, 12V CUT, MG90S throws 350ms -> train reroutes onto Track B!',
    durationMs: 4600,
    run: (engine) => {
      engine.setFalseSingleSensor(false);
      engine.positionTrainForApproachDemo();
      engine.setFlood(true);
    },
  },
  {
    title: 'Track Debris Obstruction',
    caption:
      'Debris placed on Track A trips IR Break-Beam + RPi 5 Pi Camera (~93%). Block A stays isolated while Track B carries traffic.',
    durationMs: 3300,
    run: (engine) => {
      engine.setDebris(true);
    },
  },
  {
    title: 'Live Turnout Servo Jam',
    caption:
      'Turnout jammed at TRACK_A while commanded TRACK_B. Reed Switch mismatch triggers DISCREPANCY -> immediate FAIL-SAFE HOLD.',
    durationMs: 3600,
    run: (engine) => {
      engine.setTurnoutJam(true);
    },
  },
  {
    title: 'MQTT / Comms Link Cut',
    caption:
      'Local Mosquitto MQTT link severed. Heartbeat timeout triggers FAIL-SAFE interlock & locks block release.',
    durationMs: 3200,
    run: (engine) => {
      engine.setTurnoutJam(false);
      engine.setCommsDrop(true);
    },
  },
  {
    title: 'Pi Camera Verify Scan',
    caption:
      'Comms restored & hazards cleared. Invariant Checker keeps Block A locked until RPi 5 Pi Camera confirms Hazard Cleared = TRUE.',
    durationMs: 3000,
    run: (engine) => {
      engine.clearHazardAndVerify();
    },
  },
  {
    title: 'Safe Track A Recovery',
    caption:
      'Visual clearance verified. Turnout returns to TRACK_A, Reed Switch confirms lock, 12V restored, Signal A GREEN.',
    durationMs: 3400,
    run: () => {
      // Verification scan completes naturally into normal Track A recovery
    },
  },
];

export function App() {
  const engineRef = useRef<HilSimulationEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new HilSimulationEngine();
  }

  const [snapshot, setSnapshot] = useState<HilSnapshot>(() =>
    engineRef.current!.getSnapshot()
  );

  const [autoDemo, setAutoDemo] = useState<AutoDemoStatus>({
    active: false,
    stepIndex: 0,
    totalSteps: DEMO_STEPS.length,
    title: '',
    caption: '',
  });

  const demoTimerRef = useRef<number | null>(null);

  const stopAutoDemo = useCallback(() => {
    if (demoTimerRef.current !== null) {
      window.clearTimeout(demoTimerRef.current);
      demoTimerRef.current = null;
    }
    setAutoDemo({
      active: false,
      stepIndex: 0,
      totalSteps: DEMO_STEPS.length,
      title: '',
      caption: '',
    });
  }, []);

  // Main 20 Hz closed-loop HIL simulation ticker (50ms physics & control cycle)
  useEffect(() => {
    const TICK_MS = 50;
    const intervalId = window.setInterval(() => {
      if (!engineRef.current) return;
      const next = engineRef.current.step(TICK_MS);
      setSnapshot(next);
    }, TICK_MS);

    return () => {
      window.clearInterval(intervalId);
      if (demoTimerRef.current !== null) {
        window.clearTimeout(demoTimerRef.current);
      }
    };
  }, []);

  const runDemoStep = useCallback(
    (index: number) => {
      const engine = engineRef.current;
      if (!engine) return;

      if (index >= DEMO_STEPS.length) {
        stopAutoDemo();
        return;
      }

      const step = DEMO_STEPS[index];
      step.run(engine);
      setSnapshot(engine.step(50, true));

      setAutoDemo({
        active: true,
        stepIndex: index + 1,
        totalSteps: DEMO_STEPS.length,
        title: step.title,
        caption: step.caption,
      });

      demoTimerRef.current = window.setTimeout(() => {
        runDemoStep(index + 1);
      }, step.durationMs);
    },
    [stopAutoDemo]
  );

  const handleToggleAutoDemo = useCallback(() => {
    if (autoDemo.active) {
      stopAutoDemo();
    } else {
      runDemoStep(0);
    }
  }, [autoDemo.active, runDemoStep, stopAutoDemo]);

  const handleToggleTrain = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setTrainRunning(!engine.isTrainRunning());
    setSnapshot(engine.step(16, true));
  }, []);

  const handleReset = useCallback(() => {
    stopAutoDemo();
    const engine = engineRef.current;
    if (!engine) return;
    setSnapshot(engine.reset());
  }, [stopAutoDemo]);

  const handleToggleFlood = useCallback(() => {
    stopAutoDemo();
    const engine = engineRef.current;
    if (!engine) return;
    engine.toggleFlood();
    setSnapshot(engine.step(20, true));
  }, [stopAutoDemo]);

  const handleToggleDebris = useCallback(() => {
    stopAutoDemo();
    const engine = engineRef.current;
    if (!engine) return;
    engine.toggleDebris();
    setSnapshot(engine.step(20, true));
  }, [stopAutoDemo]);

  const handleTriggerFalseSingleSensor = useCallback(() => {
    stopAutoDemo();
    const engine = engineRef.current;
    if (!engine) return;
    engine.triggerFalseSingleSensor();
    setSnapshot(engine.step(20, true));
  }, [stopAutoDemo]);

  const handleToggleTurnoutJam = useCallback(() => {
    stopAutoDemo();
    const engine = engineRef.current;
    if (!engine) return;
    engine.toggleTurnoutJam();
    setSnapshot(engine.step(20, true));
  }, [stopAutoDemo]);

  const handleToggleCommsDrop = useCallback(() => {
    stopAutoDemo();
    const engine = engineRef.current;
    if (!engine) return;
    engine.toggleCommsDrop();
    setSnapshot(engine.step(20, true));
  }, [stopAutoDemo]);

  const handleClearAndVerify = useCallback(() => {
    stopAutoDemo();
    const engine = engineRef.current;
    if (!engine) return;
    engine.clearHazardAndVerify();
    setSnapshot(engine.step(20, true));
  }, [stopAutoDemo]);

  const handleToggleUnsafePlanTest = useCallback(() => {
    stopAutoDemo();
    const engine = engineRef.current;
    if (!engine) return;
    engine.toggleUnsafePlanTest();
    setSnapshot(engine.step(20, true));
  }, [stopAutoDemo]);

  const handleClearMqttLog = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.clearMqttLog();
    setSnapshot({ ...engine.getSnapshot(), mqttMessages: [] });
  }, []);

  return (
    <div className="min-h-screen bg-[#06090f] text-slate-100">
      <HeaderBar
        activeStage={snapshot.telemetry.activeStage}
        failSafeTriggered={snapshot.reconciliation.failSafeTriggered}
        failSafeReason={snapshot.reconciliation.failSafeReasons[0] ?? null}
        targetRoute={snapshot.plan.targetRoute}
      />

      <main className="mx-auto max-w-[1600px] space-y-4 px-4 py-4 sm:px-6">
        {/* Center Stage: HO-Scale Dual-Track SVG Bench + Live Judge Fault-Injection Panel */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_350px]">
          <TestbedCanvas snapshot={snapshot} />
          <ControlPanel
            trainRunning={snapshot.train.running}
            faults={snapshot.faults}
            fusion={snapshot.fusion}
            requiresVisualClearance={snapshot.requiresVisualClearance}
            autoDemo={autoDemo}
            onToggleTrain={handleToggleTrain}
            onReset={handleReset}
            onToggleFlood={handleToggleFlood}
            onToggleDebris={handleToggleDebris}
            onTriggerFalseSingleSensor={handleTriggerFalseSingleSensor}
            onToggleTurnoutJam={handleToggleTurnoutJam}
            onToggleCommsDrop={handleToggleCommsDrop}
            onClearAndVerify={handleClearAndVerify}
            onToggleAutoDemo={handleToggleAutoDemo}
          />
        </div>

        {/* Bottom Engineering Telemetry Panels (4 Cards) */}
        <TelemetryCards
          snapshot={snapshot}
          onToggleUnsafePlanTest={handleToggleUnsafePlanTest}
          onClearMqttLog={handleClearMqttLog}
        />

        {/* Subtle Honesty & Attribution Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 pb-4 text-[11px] text-slate-500">
          <span>
            SAMANVAY-HIL-Sim • TRL 3 Pre-Hardware Bench Validation Simulator • Team Code Sapiens (IIT Bombay Physical AI Hackathon 2026)
          </span>
          <span className="font-mono">
            Simulated telemetry shown against hardware targets (&lt;400ms solver, &lt;1.5s E2E)
          </span>
        </footer>
      </main>
    </div>
  );
}

export default App;

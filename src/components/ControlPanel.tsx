import React from 'react';
import {
  AlertTriangle,
  Camera,
  Droplets,
  Lock,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ShieldAlert,
  Square,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import type { FaultInjectionState, FusionResult } from '../sim/types';

export interface AutoDemoStatus {
  active: boolean;
  stepIndex: number;
  totalSteps: number;
  title: string;
  caption: string;
}

interface ControlPanelProps {
  trainRunning: boolean;
  faults: FaultInjectionState;
  fusion: FusionResult;
  requiresVisualClearance: boolean;
  autoDemo: AutoDemoStatus;
  onToggleTrain: () => void;
  onReset: () => void;
  onToggleFlood: () => void;
  onToggleDebris: () => void;
  onTriggerFalseSingleSensor: () => void;
  onToggleTurnoutJam: () => void;
  onToggleCommsDrop: () => void;
  onClearAndVerify: () => void;
  onToggleAutoDemo: () => void;
}

export const ControlPanel: React.FC<ControlPanelProps> = ({
  trainRunning,
  faults,
  fusion,
  requiresVisualClearance,
  autoDemo,
  onToggleTrain,
  onReset,
  onToggleFlood,
  onToggleDebris,
  onTriggerFalseSingleSensor,
  onToggleTurnoutJam,
  onToggleCommsDrop,
  onClearAndVerify,
  onToggleAutoDemo,
}) => {
  const hasAnyHazardOrFault =
    faults.floodActive ||
    faults.debrisActive ||
    faults.falseSingleSensorActive ||
    faults.turnoutJamActive ||
    faults.commsDropped ||
    requiresVisualClearance;

  return (
    <aside className="flex flex-col gap-3 rounded-xl border border-slate-800/90 bg-[#0b111c] p-4">
      <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Judge Fault-Injection Controls
          </h2>
          <p className="text-[11px] text-slate-400">
            Live hardware fault &amp; recovery triggers
          </p>
        </div>
        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
          HIL BENCH
        </span>
      </div>

      {/* Primary Train & Reset Controls */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onToggleTrain}
          className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
            trainRunning
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
          }`}
        >
          {trainRunning ? (
            <>
              <Pause className="h-3.5 w-3.5" />
              <span>Pause Train</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" />
              <span>Start Train</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onReset}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset Testbed</span>
        </button>
      </div>

      {/* Auto Demo Sequence */}
      <div className="rounded-lg border border-indigo-500/35 bg-indigo-950/25 p-2.5">
        <button
          type="button"
          onClick={onToggleAutoDemo}
          className={`flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition ${
            autoDemo.active
              ? 'border border-red-500/50 bg-red-500/20 text-red-200 hover:bg-red-500/30'
              : 'border border-indigo-400/50 bg-indigo-500/25 text-indigo-100 hover:bg-indigo-500/35'
          }`}
        >
          {autoDemo.active ? (
            <>
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Stop Auto Demo ({autoDemo.stepIndex}/{autoDemo.totalSteps})</span>
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              <span>Run Auto Demo Sequence (8 Steps)</span>
            </>
          )}
        </button>

        {autoDemo.active && (
          <div className="mt-2 space-y-1 rounded border border-indigo-500/30 bg-[#070b14] p-2">
            <div className="flex items-center justify-between font-mono text-[10px] text-indigo-300">
              <span>STEP {autoDemo.stepIndex} OF {autoDemo.totalSteps}</span>
              <span className="font-semibold text-cyan-300">{autoDemo.title}</span>
            </div>
            <p className="text-[11px] leading-snug text-slate-300">{autoDemo.caption}</p>
            <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-indigo-400 transition-all duration-300"
                style={{ width: `${(autoDemo.stepIndex / autoDemo.totalSteps) * 100}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Fault Injection Buttons */}
      <div className="space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Physical Fault &amp; Sensor Triggers
        </div>

        {/* 1. Inject Flood */}
        <button
          type="button"
          onClick={onToggleFlood}
          className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${
            faults.floodActive
              ? 'border-sky-400/70 bg-sky-500/20 text-sky-100 shadow-[0_0_15px_rgba(56,189,248,0.18)]'
              : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-sky-500/40 hover:bg-slate-900'
          }`}
        >
          <div className="flex items-start gap-2">
            <Droplets className={`mt-0.5 h-4 w-4 shrink-0 ${faults.floodActive ? 'text-sky-300' : 'text-sky-400'}`} />
            <div>
              <div className="text-xs font-semibold">Inject Flood (Track A)</div>
              <div className="text-[10px] text-slate-400">
                Triggers Float Switch + HC-SR04 + MPU6050
              </div>
            </div>
          </div>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
              faults.floodActive
                ? 'bg-sky-400/25 text-sky-200'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            {faults.floodActive ? 'ACTIVE' : 'OFF'}
          </span>
        </button>

        {/* 2. Place Track Debris */}
        <button
          type="button"
          onClick={onToggleDebris}
          className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${
            faults.debrisActive
              ? 'border-orange-400/70 bg-orange-500/20 text-orange-100 shadow-[0_0_15px_rgba(251,146,60,0.18)]'
              : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-orange-500/40 hover:bg-slate-900'
          }`}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${faults.debrisActive ? 'text-orange-300' : 'text-orange-400'}`} />
            <div>
              <div className="text-xs font-semibold">Place Track Debris</div>
              <div className="text-[10px] text-slate-400">
                Triggers IR Break-Beam + RPi 5 Camera
              </div>
            </div>
          </div>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
              faults.debrisActive
                ? 'bg-orange-400/25 text-orange-200'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            {faults.debrisActive ? 'ACTIVE' : 'OFF'}
          </span>
        </button>

        {/* 3. Inject False Single Sensor (1-of-3) */}
        <button
          type="button"
          onClick={onTriggerFalseSingleSensor}
          className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${
            faults.falseSingleSensorActive
              ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
              : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-amber-500/40 hover:bg-slate-900'
          }`}
        >
          <div className="flex items-start gap-2">
            <Radio className={`mt-0.5 h-4 w-4 shrink-0 ${faults.falseSingleSensorActive ? 'text-amber-300' : 'text-amber-400'}`} />
            <div>
              <div className="text-xs font-semibold">Inject False Single Sensor (1-of-3)</div>
              <div className="text-[10px] text-slate-400">
                {faults.falseSingleSensorActive
                  ? `Spike on ${faults.falseSingleSensorTarget} — ${fusion.status === 'SUPPRESSED' ? 'SUPPRESSED (1/3)' : `${fusion.votesCount}/3`}`
                  : 'Triggers ONLY 1 sensor -> 2-of-3 suppresses alarm'}
              </div>
            </div>
          </div>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
              faults.falseSingleSensorActive
                ? 'bg-amber-400/25 text-amber-200'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            {faults.falseSingleSensorActive ? '1/3' : 'OFF'}
          </span>
        </button>

        {/* 4. Jam Turnout Servo */}
        <button
          type="button"
          onClick={onToggleTurnoutJam}
          className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${
            faults.turnoutJamActive
              ? 'border-red-500/80 bg-red-500/20 text-red-100 shadow-[0_0_16px_rgba(239,68,68,0.22)]'
              : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-red-500/40 hover:bg-slate-900'
          }`}
        >
          <div className="flex items-start gap-2">
            <Lock className={`mt-0.5 h-4 w-4 shrink-0 ${faults.turnoutJamActive ? 'text-red-300' : 'text-red-400'}`} />
            <div>
              <div className="text-xs font-semibold">Jam Turnout Servo (Live Fault)</div>
              <div className="text-[10px] text-slate-400">
                Cmd Track B vs Reed stuck Track A -&gt; FAIL-SAFE
              </div>
            </div>
          </div>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
              faults.turnoutJamActive
                ? 'bg-red-500/30 text-red-200'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            {faults.turnoutJamActive ? 'JAMMED' : 'OK'}
          </span>
        </button>

        {/* 5. Cut Local MQTT / Comms Link */}
        <button
          type="button"
          onClick={onToggleCommsDrop}
          className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${
            faults.commsDropped
              ? 'border-red-500/80 bg-red-500/20 text-red-100 shadow-[0_0_16px_rgba(239,68,68,0.22)]'
              : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-red-500/40 hover:bg-slate-900'
          }`}
        >
          <div className="flex items-start gap-2">
            <WifiOff className={`mt-0.5 h-4 w-4 shrink-0 ${faults.commsDropped ? 'text-red-300' : 'text-rose-400'}`} />
            <div>
              <div className="text-xs font-semibold">Cut Local MQTT / Comms Link</div>
              <div className="text-[10px] text-slate-400">
                Drops Mosquitto heartbeat -&gt; immediate FAIL-SAFE
              </div>
            </div>
          </div>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
              faults.commsDropped
                ? 'bg-red-500/30 text-red-200'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            {faults.commsDropped ? 'SEVERED' : 'LIVE'}
          </span>
        </button>

        {/* 6. Clear Hazard & Run Pi Camera Verify */}
        <button
          type="button"
          onClick={onClearAndVerify}
          className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition ${
            faults.piCamVerifyScanActive
              ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-100'
              : hasAnyHazardOrFault
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
                : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-emerald-500/40 hover:bg-slate-900'
          }`}
        >
          <div className="flex items-start gap-2">
            <Camera className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <div className="text-xs font-semibold">Clear Hazard &amp; Run Pi Camera Verify</div>
              <div className="text-[10px] text-slate-400">
                {faults.piCamVerifyScanActive
                  ? 'Pi Camera Module 3 scanning Track A...'
                  : 'Visual clearance verify -> safe Track A recovery'}
              </div>
            </div>
          </div>
          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
            {faults.piCamVerifyScanActive ? 'SCAN' : 'VERIFY'}
          </span>
        </button>
      </div>

      {/* Suppression Callout */}
      {fusion.status === 'SUPPRESSED' && fusion.suppressedReason && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-950/35 p-2.5 text-[11px] text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>{fusion.suppressedReason}</span>
        </div>
      )}
    </aside>
  );
};

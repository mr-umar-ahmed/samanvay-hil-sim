import React from 'react';
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  Cpu,
  ExternalLink,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type { PipelineStage } from '../sim/types';

interface HeaderBarProps {
  activeStage: PipelineStage;
  failSafeTriggered: boolean;
  failSafeReason: string | null;
  targetRoute: string;
}

const PIPELINE_STEPS: Array<{
  stage: Exclude<PipelineStage, 'FAIL-SAFE'>;
  num: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { stage: 'PERCEIVE', num: '1', label: 'PERCEIVE', icon: Activity },
  { stage: 'DECIDE', num: '2', label: 'DECIDE', icon: Cpu },
  { stage: 'ACT', num: '3', label: 'ACT', icon: Zap },
  { stage: 'VERIFY', num: '4', label: 'VERIFY', icon: ShieldCheck },
];

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeStage,
  failSafeTriggered,
  failSafeReason,
  targetRoute,
}) => {
  const isFailSafe = activeStage === 'FAIL-SAFE' || failSafeTriggered;

  return (
    <header className="border-b border-slate-800/90 bg-[#090e17]/95 backdrop-blur">
      <div className="mx-auto max-w-[1600px] px-4 py-3 sm:px-6">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          {/* Brand + Strict TRL Honesty Badge */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-cyan-500/40 bg-cyan-500/15 text-cyan-400">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <h1 className="text-base font-bold tracking-tight text-slate-100 sm:text-lg">
                  SAMANVAY-HIL-Sim{' '}
                  <span className="font-normal text-slate-500">|</span>{' '}
                  <span className="font-medium text-cyan-300">
                    Verified-Actuation Hardware Testbed Simulator
                  </span>
                </h1>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                TRL 3 Simulation
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 rounded border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                TRL 3 — Interactive Hardware-in-the-Loop Simulator (Pre-Hardware Bench Validation)
              </span>
              <span className="hidden text-slate-600 sm:inline">•</span>
              <span className="text-[11px] text-slate-400">
                IIT Bombay Physical AI Hackathon 2026 • Team Code Sapiens
              </span>
            </div>
          </div>

          {/* Right: Closed-Loop Stepper + Core Twin Link */}
          <div className="flex flex-wrap items-center justify-between gap-3 xl:justify-end">
            {/* Closed-Loop Pipeline Stepper */}
            <div
              className={`flex flex-wrap items-center gap-1 rounded-lg border px-2 py-1.5 transition-colors ${
                isFailSafe
                  ? 'border-red-500/60 bg-red-950/40 shadow-[0_0_20px_rgba(239,68,68,0.18)]'
                  : 'border-slate-800 bg-slate-900/90'
              }`}
            >
              {PIPELINE_STEPS.map((step, idx) => {
                const Icon = step.icon;
                const isActive = !isFailSafe && activeStage === step.stage;
                return (
                  <React.Fragment key={step.stage}>
                    <div
                      className={`flex items-center gap-1.5 rounded px-2 py-1 font-mono text-[11px] font-semibold transition-all ${
                        isFailSafe
                          ? 'bg-red-950/30 text-red-400/60'
                          : isActive
                            ? 'border border-cyan-400/50 bg-cyan-500/20 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                            : 'text-slate-400'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>
                        {step.num}. {step.label}
                      </span>
                    </div>
                    {idx < PIPELINE_STEPS.length - 1 && (
                      <span className="font-mono text-xs text-slate-600">-&gt;</span>
                    )}
                  </React.Fragment>
                );
              })}

              {isFailSafe ? (
                <div className="ml-1 flex items-center gap-1.5 rounded border border-red-400/70 bg-red-500/25 px-2.5 py-1 font-mono text-[11px] font-bold text-red-200 animate-pulse">
                  <AlertOctagon className="h-3.5 w-3.5 text-red-400" />
                  <span>FAIL-SAFE</span>
                </div>
              ) : (
                <div className="ml-1 flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  <span>{targetRoute === 'TRACK_B' ? 'REROUTED B' : 'NORMAL A'}</span>
                </div>
              )}
            </div>

            {/* External Core Digital Twin Button */}
            <a
              href="https://samanvay-swart.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-300 transition hover:border-cyan-400 hover:bg-cyan-500/20"
            >
              <span>Open Core Digital Twin Planner</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* Fail-safe alert strip if active */}
        {isFailSafe && failSafeReason && (
          <div className="mt-2.5 flex items-center gap-2 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-1.5 font-mono text-xs text-red-200">
            <AlertOctagon className="h-4 w-4 shrink-0 text-red-400" />
            <span className="font-bold text-red-300">FAIL-SAFE INTERLOCK ENGAGED:</span>
            <span className="truncate">{failSafeReason}</span>
          </div>
        )}
      </div>
    </header>
  );
};

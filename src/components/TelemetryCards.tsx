import React from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  GitCompare,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { HilSnapshot } from '../sim/hilEngine';
import type { MqttTopic } from '../sim/types';

interface TelemetryCardsProps {
  snapshot: HilSnapshot;
  onToggleUnsafePlanTest: () => void;
  onClearMqttLog: () => void;
}

function getTopicBadgeColor(topic: MqttTopic): string {
  switch (topic) {
    case 'samanvay/sensors/esp32_1':
      return 'text-teal-300 bg-teal-500/15 border-teal-500/30';
    case 'samanvay/vision/rpi5':
      return 'text-sky-300 bg-sky-500/15 border-sky-500/30';
    case 'samanvay/cmd/esp32_2':
      return 'text-amber-300 bg-amber-500/15 border-amber-500/30';
    case 'samanvay/feedback/esp32_2':
      return 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30';
    case 'samanvay/system/heartbeat':
      return 'text-slate-300 bg-slate-700/40 border-slate-600/40';
  }
}

export const TelemetryCards: React.FC<TelemetryCardsProps> = ({
  snapshot,
  onToggleUnsafePlanTest,
  onClearMqttLog,
}) => {
  const { esp32_1, rpi5, fusion, plan, invariants, reconciliation, mqttMessages, mqttStats, faults, telemetry } =
    snapshot;

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* CARD 1: ESP32 #1 & RPi 5 Perception + 2-of-3 Voting */}
      <div className="flex flex-col rounded-xl border border-slate-800/90 bg-[#0b111c] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-teal-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              ESP32 #1 &amp; RPi 5 Perception + 2-of-3 Voting
            </h3>
          </div>
          <span
            className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${
              fusion.status === 'CONFIRMED'
                ? 'border-red-500/60 bg-red-500/20 text-red-200'
                : fusion.status === 'SUPPRESSED'
                  ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
            }`}
          >
            Votes: {fusion.votesCount}/{fusion.totalChannels} -&gt; {fusion.status}
          </span>
        </div>

        {/* Raw Sensor Metrics Grid */}
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-2">
            <div className="text-[10px] text-slate-400">HC-SR04 Water</div>
            <div className="font-mono text-sm font-bold text-sky-300">
              {esp32_1.waterLevelCm.toFixed(1)} cm
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-2">
            <div className="text-[10px] text-slate-400">Float Switch</div>
            <div
              className={`font-mono text-sm font-bold ${
                esp32_1.floatSwitch ? 'text-red-300' : 'text-emerald-300'
              }`}
            >
              {esp32_1.floatSwitch ? 'ON (WET)' : 'OFF'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-2">
            <div className="text-[10px] text-slate-400">MPU6050 Vib</div>
            <div
              className={`font-mono text-sm font-bold ${
                esp32_1.vibrationAxesG.rmsG >= 0.25 ? 'text-orange-300' : 'text-slate-200'
              }`}
            >
              {esp32_1.vibrationAxesG.rmsG.toFixed(2)} g
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-2">
            <div className="text-[10px] text-slate-400">IR Break-Beam</div>
            <div
              className={`font-mono text-sm font-bold ${
                esp32_1.irBreakBeam ? 'text-red-300' : 'text-emerald-300'
              }`}
            >
              {esp32_1.irBreakBeam ? 'BLOCKED' : 'CLEAR'}
            </div>
          </div>
          <div className="col-span-2 rounded-lg border border-slate-800 bg-slate-900/75 p-2 sm:col-span-1">
            <div className="text-[10px] text-slate-400">Pi Cam 3 Conf</div>
            <div className="flex items-center justify-between font-mono text-sm font-bold text-cyan-300">
              <span>{Math.round(rpi5.obstacleConfidence * 100)}%</span>
              <span
                className={`rounded px-1 text-[9px] ${
                  rpi5.hazardCleared
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {rpi5.hazardCleared ? 'CLR' : 'LCK'}
              </span>
            </div>
          </div>
        </div>

        {/* 2-of-3 Voting Channels Breakdown */}
        <div className="space-y-2">
          {fusion.channels.map((ch) => (
            <div
              key={ch.id}
              className={`rounded-lg border px-3 py-2 ${
                ch.voted
                  ? 'border-amber-500/50 bg-amber-950/20'
                  : 'border-slate-800/80 bg-slate-900/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      ch.voted ? 'bg-amber-400' : 'bg-slate-600'
                    }`}
                  />
                  <span className="text-xs font-semibold text-slate-200">{ch.label}</span>
                  <span className="font-mono text-[10px] text-slate-500">({ch.sources})</span>
                </div>
                <div className="flex items-center gap-2 font-mono text-xs">
                  <span className={ch.voted ? 'font-bold text-amber-300' : 'text-slate-400'}>
                    {Math.round(ch.confidence * 100)}%
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      ch.voted
                        ? 'bg-amber-500/25 text-amber-200'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {ch.voted ? 'VOTE: YES' : 'NO'}
                  </span>
                </div>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>{ch.detail}</span>
                <span className="font-mono text-[10px] text-slate-500">
                  thr &ge; {Math.round(ch.threshold * 100)}%
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* CARD 2: Decision + Independent Invariant Checker */}
      <div className="flex flex-col rounded-xl border border-slate-800/90 bg-[#0b111c] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-cyan-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Decision + Independent Invariant Checker
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleUnsafePlanTest}
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                faults.unsafePlanTestActive
                  ? 'border-red-400 bg-red-500/25 text-red-200'
                  : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-amber-500/50 hover:text-amber-200'
              }`}
              title="Inject a deliberately unsafe candidate plan to verify the independent invariant checker rejects it"
            >
              {faults.unsafePlanTestActive ? 'Stop Unsafe Plan Test' : 'Test Unsafe Plan Guard'}
            </button>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                invariants.approved
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-red-500/60 bg-red-500/25 text-red-200'
              }`}
            >
              {invariants.approved ? (
                <>
                  <ShieldCheck className="h-3 w-3" />
                  GATE: APPROVED
                </>
              ) : (
                <>
                  <ShieldAlert className="h-3 w-3" />
                  GATE: REJECTED
                </>
              )}
            </span>
          </div>
        </div>

        {/* Simulated Solver & E2E Telemetry vs Targets */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/75 px-3 py-2 text-[11px]">
          <div>
            <span className="font-semibold text-slate-300">Simulated Run Telemetry</span>
            <span className="ml-2 font-mono text-[10px] text-slate-500">({plan.planId})</span>
          </div>
          <div className="flex flex-wrap gap-3 font-mono text-[11px]">
            <span>
              Solver:{' '}
              <strong className="text-cyan-300">{telemetry.solverLatencyMs}ms</strong>{' '}
              <span className="text-slate-500">(Target &lt;400ms solver)</span>
            </span>
            <span>
              E2E:{' '}
              <strong className="text-emerald-300">{telemetry.e2eLatencyMs}ms</strong>{' '}
              <span className="text-slate-500">(Target &lt;1.5s E2E)</span>
            </span>
          </div>
        </div>

        {/* CP-SAT Proposed Plan Box */}
        <div className="mb-3 rounded-lg border border-slate-800/90 bg-[#070b14] p-2.5 text-[11px]">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono font-bold text-cyan-300">
              CP-SAT ROUTE: {plan.targetRoute} | PRIORITY: {plan.reliefPriority}
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              Isolated:{' '}
              {plan.isolatedBlocks.length > 0 ? plan.isolatedBlocks.join(', ') : 'NONE'} | Shadow:{' '}
              {plan.shadowLockedBlocks.length > 0 ? plan.shadowLockedBlocks.join(', ') : 'NONE'}
            </span>
          </div>
          <p className="text-slate-300">{plan.rationale}</p>
        </div>

        {/* Rule-by-rule Independent Invariant Checklist */}
        <div className="space-y-1.5">
          {invariants.checks.map((chk) => (
            <div
              key={chk.id}
              className={`flex items-start justify-between gap-2 rounded-md border px-2.5 py-1.5 text-[11px] ${
                chk.passed
                  ? 'border-slate-800/80 bg-slate-900/45'
                  : 'border-red-500/60 bg-red-950/35'
              }`}
            >
              <div className="flex items-start gap-2">
                {chk.passed ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                )}
                <div>
                  <div className="font-semibold text-slate-200">{chk.name}</div>
                  <div className={chk.passed ? 'text-slate-400' : 'font-medium text-red-200'}>
                    {chk.reason}
                  </div>
                </div>
              </div>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  chk.passed
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-red-500/30 text-red-200'
                }`}
              >
                {chk.passed ? 'PASS' : 'REJECT'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* CARD 3: State Reconciliation Table (The Core Innovation) */}
      <div className="flex flex-col rounded-xl border border-slate-800/90 bg-[#0b111c] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-indigo-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              State Reconciliation Table (Digital Twin vs Hardware)
            </h3>
          </div>
          <span
            className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
              reconciliation.overallStatus === 'FAIL_SAFE'
                ? 'border-red-500/70 bg-red-500/25 text-red-200'
                : reconciliation.overallStatus === 'TRANSITIONING'
                  ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
            }`}
          >
            {reconciliation.overallStatus === 'FAIL_SAFE'
              ? 'DISCREPANCY -> FAIL-SAFE'
              : reconciliation.overallStatus}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-1.5 pr-2">Subsystem</th>
                <th className="py-1.5 pr-2">Commanded / Expected</th>
                <th className="py-1.5 pr-2">Observed Hardware Feedback</th>
                <th className="py-1.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono text-[11px]">
              {reconciliation.rows.map((row) => (
                <tr
                  key={row.id}
                  className={
                    row.status === 'DISCREPANCY' ? 'bg-red-950/30' : 'hover:bg-slate-900/40'
                  }
                >
                  <td className="py-2 pr-2 font-sans font-semibold text-slate-200">
                    <div>{row.subsystem}</div>
                    <div className="text-[10px] font-normal text-slate-500">{row.detail}</div>
                  </td>
                  <td className="py-2 pr-2 text-cyan-200">{row.commandedExpected}</td>
                  <td className="py-2 pr-2 text-slate-200">{row.observedHardware}</td>
                  <td className="py-2 text-right">
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        row.status === 'MATCH'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : row.status === 'TRANSITION'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-red-500/30 text-red-200'
                      }`}
                    >
                      {row.status === 'DISCREPANCY' ? 'DISCREPANCY -> FAIL-SAFE' : row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* CARD 4: Live Local Mosquitto MQTT Bus Log */}
      <div className="flex flex-col rounded-xl border border-slate-800/90 bg-[#0b111c] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-emerald-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Live Local Mosquitto MQTT Bus Log
            </h3>
          </div>
          <div className="flex items-center gap-2 font-mono text-[10px]">
            <span className="text-slate-400">
              DEL:{mqttStats.totalDelivered} | DROP:{mqttStats.totalDropped}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 font-bold ${
                mqttStats.commsDropped
                  ? 'bg-red-500/25 text-red-200'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {mqttStats.commsDropped ? 'LINK DROPPED' : `BROKER OK (~${mqttStats.avgLatencyMs}ms)`}
            </span>
            <button
              type="button"
              onClick={onClearMqttLog}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-slate-300 hover:border-slate-500"
              title="Clear MQTT log buffer"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="terminal-scroll h-[268px] overflow-y-auto rounded-lg border border-slate-800/90 bg-[#05080f] p-2.5 font-mono text-[11px]">
          {mqttMessages.length === 0 ? (
            <div className="py-12 text-center text-slate-500">
              Awaiting MQTT frames on local Mosquitto bus...
            </div>
          ) : (
            <div className="space-y-1.5">
              {mqttMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded border px-2 py-1.5 ${
                    msg.delivered
                      ? 'border-slate-800/70 bg-slate-900/40'
                      : 'border-red-500/50 bg-red-950/30'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-slate-500">{msg.isoTime}</span>
                      <span
                        className={`rounded border px-1.5 py-0.2 text-[10px] font-semibold ${getTopicBadgeColor(
                          msg.topic
                        )}`}
                      >
                        {msg.topic}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <span className="text-slate-500">QoS {msg.qos}</span>
                      {msg.delivered ? (
                        <span className="text-emerald-400">+{msg.simulatedLatencyMs}ms</span>
                      ) : (
                        <span className="font-bold text-red-400">DROPPED</span>
                      )}
                    </div>
                  </div>
                  <div className="mt-1 truncate text-[10.5px] text-slate-300">
                    {JSON.stringify(msg.payload)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

import type { MqttMessage, MqttTopic } from './types';

export type MqttSubscriber = (message: MqttMessage) => void;

export interface MqttBusStats {
  totalPublished: number;
  totalDelivered: number;
  totalDropped: number;
  commsDropped: boolean;
  lastDeliveredHeartbeatMs: number;
  avgLatencyMs: number;
}

const MAX_LOG_ENTRIES = 120;

/**
 * Simulated local Mosquitto MQTT broker (bench broker on localhost/LAN).
 * Models realistic per-topic QoS, stochastic local network latency (ms),
 * and hard comms-drop failure injection where heartbeats and packets fail delivery.
 */
export class SimulatedMqttBroker {
  private messages: MqttMessage[] = [];
  private subscribers = new Map<MqttTopic, Set<MqttSubscriber>>();
  private seq = 0;
  private commsDropped = false;
  private totalPublished = 0;
  private totalDelivered = 0;
  private totalDropped = 0;
  private lastDeliveredHeartbeatMs = 0;
  private latencyWindow: number[] = [];

  constructor(initialTimeMs = 0) {
    this.lastDeliveredHeartbeatMs = initialTimeMs;
  }

  public setCommsDrop(dropped: boolean): void {
    this.commsDropped = dropped;
  }

  public isCommsDropped(): boolean {
    return this.commsDropped;
  }

  public reset(nowMs = 0): void {
    this.messages = [];
    this.seq = 0;
    this.commsDropped = false;
    this.totalPublished = 0;
    this.totalDelivered = 0;
    this.totalDropped = 0;
    this.lastDeliveredHeartbeatMs = nowMs;
    this.latencyWindow = [];
  }

  public subscribe(topic: MqttTopic, callback: MqttSubscriber): () => void {
    let set = this.subscribers.get(topic);
    if (!set) {
      set = new Set<MqttSubscriber>();
      this.subscribers.set(topic, set);
    }
    set.add(callback);
    return () => {
      set?.delete(callback);
    };
  }

  public publish(
    topic: MqttTopic,
    payload: Record<string, unknown>,
    qos: 0 | 1,
    simNowMs: number
  ): MqttMessage {
    this.seq += 1;
    this.totalPublished += 1;

    // Realistic local Mosquitto LAN jitter: 7-22ms depending on topic & QoS
    const baseLatency = qos === 1 ? 11 : 7;
    const jitter = (this.seq * 7 + topic.length * 3) % 12;
    const simulatedLatencyMs = baseLatency + jitter;

    const delivered = !this.commsDropped;
    const msg: MqttMessage = {
      id: this.seq,
      seq: this.seq,
      timestampMs: simNowMs,
      isoTime: new Date().toISOString().slice(11, 23),
      topic,
      qos,
      simulatedLatencyMs: delivered ? simulatedLatencyMs : 0,
      delivered,
      dropReason: delivered ? undefined : 'MOSQUITTO_LINK_LOST (TIMEOUT)',
      payload,
    };

    if (delivered) {
      this.totalDelivered += 1;
      this.latencyWindow.push(simulatedLatencyMs);
      if (this.latencyWindow.length > 20) {
        this.latencyWindow.shift();
      }
      if (topic === 'samanvay/system/heartbeat' || topic === 'samanvay/feedback/esp32_2') {
        this.lastDeliveredHeartbeatMs = simNowMs;
      }
      const subs = this.subscribers.get(topic);
      if (subs) {
        subs.forEach((cb) => cb(msg));
      }
    } else {
      this.totalDropped += 1;
    }

    this.messages.unshift(msg);
    if (this.messages.length > MAX_LOG_ENTRIES) {
      this.messages.length = MAX_LOG_ENTRIES;
    }

    return msg;
  }

  public getMessages(): MqttMessage[] {
    return this.messages;
  }

  public getLastHeartbeatAgeMs(simNowMs: number): number {
    if (this.commsDropped) {
      return Math.max(1600, simNowMs - this.lastDeliveredHeartbeatMs);
    }
    return Math.max(0, simNowMs - this.lastDeliveredHeartbeatMs);
  }

  public getStats(): MqttBusStats {
    const avgLatencyMs =
      this.latencyWindow.length === 0
        ? 12
        : Math.round(
            this.latencyWindow.reduce((sum, v) => sum + v, 0) / this.latencyWindow.length
          );
    return {
      totalPublished: this.totalPublished,
      totalDelivered: this.totalDelivered,
      totalDropped: this.totalDropped,
      commsDropped: this.commsDropped,
      lastDeliveredHeartbeatMs: this.lastDeliveredHeartbeatMs,
      avgLatencyMs,
    };
  }

  public clearLog(): void {
    this.messages = [];
  }
}

export function createMqttBroker(initialTimeMs = 0): SimulatedMqttBroker {
  return new SimulatedMqttBroker(initialTimeMs);
}

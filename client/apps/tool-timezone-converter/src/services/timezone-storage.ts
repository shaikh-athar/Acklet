// apps/tool-timezone-converter/src/services/timezone-storage.ts
import { PersistedTimezoneState } from '../models/timezone.models';
import { isValidIanaZone } from './timezone-engine';

const STORAGE_KEY = 'acklet.timezone-converter.v1';
const memoryFallback = new Map<string, string>();

function readRaw(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Storage disabled / private mode — fall back to memory
  }
  return memoryFallback.get(key) ?? null;
}

function writeRaw(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Storage disabled / quota exceeded — fall back to memory
  }
  memoryFallback.set(key, value);
}

export function loadPersistedTimezoneState(): PersistedTimezoneState | null {
  const raw = readRaw(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PersistedTimezoneState;
    if (!parsed || typeof parsed !== 'object') return null;

    const clean: PersistedTimezoneState = {};
    if (typeof parsed.sourceZone === 'string' && isValidIanaZone(parsed.sourceZone)) {
      clean.sourceZone = parsed.sourceZone;
    }
    if (Array.isArray(parsed.targetZones)) {
      clean.targetZones = parsed.targetZones.filter((z) => typeof z === 'string' && isValidIanaZone(z));
    }
    if (Array.isArray(parsed.worldClockZones)) {
      clean.worldClockZones = parsed.worldClockZones.filter((z) => typeof z === 'string' && isValidIanaZone(z));
    }
    if (Array.isArray(parsed.plannerParticipants)) {
      clean.plannerParticipants = parsed.plannerParticipants
        .filter(
          (p) =>
            p &&
            typeof p.zoneId === 'string' &&
            isValidIanaZone(p.zoneId) &&
            typeof p.startHour === 'number' &&
            typeof p.endHour === 'number'
        )
        .map((p) => ({
          zoneId: p.zoneId,
          startHour: Math.min(23, Math.max(0, Math.floor(p.startHour))),
          endHour: Math.min(24, Math.max(1, Math.floor(p.endHour))),
        }));
    }
    if (parsed.timeFormat === '12h' || parsed.timeFormat === '24h') {
      clean.timeFormat = parsed.timeFormat;
    }
    return clean;
  } catch {
    return null;
  }
}

export function savePersistedTimezoneState(state: PersistedTimezoneState): void {
  try {
    writeRaw(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore serialization edge errors
  }
}

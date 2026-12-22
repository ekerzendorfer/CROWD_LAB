import type {
  ConnectionStatus,
  CrowdPoint,
  EquilibriumPoint,
  SessionConfig,
  TitrationPoint,
} from '../types';

export const ROOM_CODE_REGEX = /^[A-Z0-9-]{4,24}$/;

export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_REGEX.test(code);
}

export function generateRandomRoomCode(): string {
  const num = 1000 + Math.floor(Math.random() * 9000);
  return `CL-${num}`;
}

export function normalizeFirebaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function parseRawPoint(id: string, raw: unknown): CrowdPoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const ts = typeof obj.ts === 'number' && Number.isFinite(obj.ts) ? obj.ts : Date.now();

  if (obj.mode === 'titration') {
    const v = Number(obj.v);
    const ph = Number(obj.ph);
    if (!Number.isFinite(v) || !Number.isFinite(ph)) return null;
    const pt: TitrationPoint = {
      id,
      mode: 'titration',
      v,
      ph,
      ts,
    };
    return pt;
  }

  if (obj.mode === 'equilibrium') {
    const phase = obj.phase === 2 ? 2 : 1;
    const a0 = Number(obj.a0);
    const b0 = Number(obj.b0);
    const aEq = Number(obj.aEq);
    const bEq = Number(obj.bEq);
    if (
      !Number.isFinite(a0) ||
      !Number.isFinite(b0) ||
      !Number.isFinite(aEq) ||
      !Number.isFinite(bEq)
    ) {
      return null;
    }
    const pt: EquilibriumPoint = {
      id,
      mode: 'equilibrium',
      phase,
      a0,
      b0,
      aEq,
      bEq,
      ts,
    };
    return pt;
  }

  return null;
}

export function parsePointsMap(raw: unknown): Record<string, CrowdPoint> {
  const result: Record<string, CrowdPoint> = {};
  if (!raw || typeof raw !== 'object') return result;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = parseRawPoint(key, val);
    if (parsed) result[key] = parsed;
  }
  return result;
}

export function parseSessionConfig(raw: unknown): Partial<SessionConfig> | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const out: Partial<SessionConfig> = {};
  if (obj.mode === 'titration' || obj.mode === 'equilibrium') out.mode = obj.mode;
  if (typeof obj.acidId === 'string') out.acidId = obj.acidId;
  if (typeof obj.scenarioId === 'string') out.scenarioId = obj.scenarioId;
  if (obj.phase === 1 || obj.phase === 2) out.phase = obj.phase;
  if (typeof obj.realLabMode === 'boolean') out.realLabMode = obj.realLabMode;
  if (typeof obj.updatedAt === 'number') out.updatedAt = obj.updatedAt;
  return Object.keys(out).length > 0 ? out : null;
}

export async function putSessionConfig(
  baseUrl: string,
  sessionId: string,
  config: SessionConfig
): Promise<void> {
  const url = `${normalizeFirebaseUrl(baseUrl)}/sessions/${encodeURIComponent(sessionId)}/config.json`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  if (!res.ok) {
    throw new Error(`Firebase PUT config failed (${res.status})`);
  }
}

export async function postMeasurementPoint(
  baseUrl: string,
  sessionId: string,
  payload:
    | { mode: 'titration'; v: number; ph: number; ts: number }
    | {
        mode: 'equilibrium';
        phase: 1 | 2;
        a0: number;
        b0: number;
        aEq: number;
        bEq: number;
        ts: number;
      }
): Promise<string> {
  const url = `${normalizeFirebaseUrl(baseUrl)}/sessions/${encodeURIComponent(sessionId)}/points.json`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Firebase POST point failed (${res.status})`);
  }
  const data = (await res.json()) as { name?: string };
  return data.name ?? `pt-${Date.now()}`;
}

export async function deleteSessionPoints(
  baseUrl: string,
  sessionId: string
): Promise<void> {
  const url = `${normalizeFirebaseUrl(baseUrl)}/sessions/${encodeURIComponent(sessionId)}/points.json`;
  const res = await fetch(url, { method: 'DELETE' });
  if (!res.ok) {
    throw new Error(`Firebase DELETE points failed (${res.status})`);
  }
}

export async function fetchSessionSnapshot(
  baseUrl: string,
  sessionId: string
): Promise<{ config: Partial<SessionConfig> | null; points: Record<string, CrowdPoint> }> {
  const url = `${normalizeFirebaseUrl(baseUrl)}/sessions/${encodeURIComponent(sessionId)}.json`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Firebase GET session failed (${res.status})`);
  }
  const data = (await res.json()) as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') {
    return { config: null, points: {} };
  }
  return {
    config: parseSessionConfig(data.config),
    points: parsePointsMap(data.points),
  };
}

export async function fetchConfigSnapshot(
  baseUrl: string,
  sessionId: string
): Promise<Partial<SessionConfig> | null> {
  const url = `${normalizeFirebaseUrl(baseUrl)}/sessions/${encodeURIComponent(sessionId)}/config.json`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Firebase GET config failed (${res.status})`);
  }
  const data = await res.json();
  return parseSessionConfig(data);
}

interface SessionSubCallbacks {
  onConfig: (config: Partial<SessionConfig>) => void;
  onPointsReplace: (points: Record<string, CrowdPoint>) => void;
  onPointUpsert: (point: CrowdPoint) => void;
  onPointRemove: (id: string) => void;
  onStatusChange: (status: ConnectionStatus) => void;
}

/**
 * Beamer resilient subscription:
 * Primary: native EventSource(`${url}/sessions/${sessionId}.json`) handling `put` and `patch`.
 * Fallback: automatic 2.5s `fetch` polling if SSE fails.
 */
export function subscribeBeamerSession(
  baseUrl: string,
  sessionId: string,
  callbacks: SessionSubCallbacks
): () => void {
  let closed = false;
  let es: EventSource | null = null;
  let pollTimer: number | null = null;
  let consecutivePollFailures = 0;

  const stopPolling = () => {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const startPolling = () => {
    if (closed || pollTimer !== null) return;
    if (es) {
      es.close();
      es = null;
    }
    callbacks.onStatusChange('polling');

    const pollOnce = async () => {
      if (closed) return;
      try {
        const snap = await fetchSessionSnapshot(baseUrl, sessionId);
        consecutivePollFailures = 0;
        callbacks.onStatusChange('polling');
        if (snap.config) callbacks.onConfig(snap.config);
        callbacks.onPointsReplace(snap.points);
      } catch {
        consecutivePollFailures++;
        if (consecutivePollFailures >= 2) {
          callbacks.onStatusChange('local');
        }
      }
    };

    void pollOnce();
    pollTimer = window.setInterval(() => {
      void pollOnce();
    }, 2500);
  };

  const handleEventPayload = (eventType: 'put' | 'patch', rawData: string) => {
    if (closed) return;
    try {
      const msg = JSON.parse(rawData) as { path?: string; data?: unknown };
      const path = msg.path ?? '/';
      const data = msg.data;

      if (path === '/') {
        if (data === null) {
          callbacks.onPointsReplace({});
          return;
        }
        if (typeof data === 'object') {
          const obj = data as Record<string, unknown>;
          if (eventType === 'put') {
            if (obj.config) {
              const cfg = parseSessionConfig(obj.config);
              if (cfg) callbacks.onConfig(cfg);
            }
            callbacks.onPointsReplace(parsePointsMap(obj.points));
          } else {
            if ('config' in obj && obj.config) {
              const cfg = parseSessionConfig(obj.config);
              if (cfg) callbacks.onConfig(cfg);
            }
            if ('points' in obj) {
              if (obj.points === null) {
                callbacks.onPointsReplace({});
              } else {
                const pts = parsePointsMap(obj.points);
                for (const pt of Object.values(pts)) callbacks.onPointUpsert(pt);
              }
            }
          }
        }
        return;
      }

      if (path === '/config' || path.startsWith('/config/')) {
        if (path === '/config') {
          const cfg = parseSessionConfig(data);
          if (cfg) callbacks.onConfig(cfg);
        } else {
          const field = path.slice('/config/'.length);
          const cfg = parseSessionConfig({ [field]: data });
          if (cfg) callbacks.onConfig(cfg);
        }
        return;
      }

      if (path === '/points') {
        if (data === null) {
          callbacks.onPointsReplace({});
        } else if (eventType === 'put') {
          callbacks.onPointsReplace(parsePointsMap(data));
        } else {
          const pts = parsePointsMap(data);
          for (const pt of Object.values(pts)) callbacks.onPointUpsert(pt);
        }
        return;
      }

      if (path.startsWith('/points/')) {
        const rest = path.slice('/points/'.length);
        const pointId = rest.split('/')[0];
        if (!pointId) return;
        if (data === null && !rest.includes('/')) {
          callbacks.onPointRemove(pointId);
        } else if (!rest.includes('/')) {
          const pt = parseRawPoint(pointId, data);
          if (pt) callbacks.onPointUpsert(pt);
        }
      }
    } catch {
      // Ignore malformed SSE keep-alive chunks
    }
  };

  if (typeof EventSource === 'undefined') {
    startPolling();
  } else {
    const url = `${normalizeFirebaseUrl(baseUrl)}/sessions/${encodeURIComponent(sessionId)}.json`;
    try {
      es = new EventSource(url);
      es.addEventListener('open', () => {
        if (!closed) callbacks.onStatusChange('stream');
      });
      es.addEventListener('put', (ev) => {
        if (!closed) {
          callbacks.onStatusChange('stream');
          handleEventPayload('put', (ev as MessageEvent).data);
        }
      });
      es.addEventListener('patch', (ev) => {
        if (!closed) {
          callbacks.onStatusChange('stream');
          handleEventPayload('patch', (ev as MessageEvent).data);
        }
      });
      es.addEventListener('error', () => {
        if (!closed) {
          startPolling();
        }
      });
    } catch {
      startPolling();
    }
  }

  return () => {
    closed = true;
    stopPolling();
    if (es) {
      es.close();
      es = null;
    }
  };
}

/**
 * Participant resilient config subscription:
 * Primary: EventSource(`${url}/sessions/${sessionId}/config.json`)
 * Fallback: 4.0s `fetch` polling.
 */
export function subscribeParticipantConfig(
  baseUrl: string,
  sessionId: string,
  onConfig: (config: Partial<SessionConfig>) => void,
  onStatusChange: (status: ConnectionStatus) => void
): () => void {
  let closed = false;
  let es: EventSource | null = null;
  let pollTimer: number | null = null;
  let pollFailures = 0;

  const stopPolling = () => {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const startPolling = () => {
    if (closed || pollTimer !== null) return;
    if (es) {
      es.close();
      es = null;
    }
    onStatusChange('polling');

    const pollOnce = async () => {
      if (closed) return;
      try {
        const cfg = await fetchConfigSnapshot(baseUrl, sessionId);
        pollFailures = 0;
        onStatusChange('polling');
        if (cfg) onConfig(cfg);
      } catch {
        pollFailures++;
        if (pollFailures >= 2) {
          onStatusChange('local');
        }
      }
    };

    void pollOnce();
    pollTimer = window.setInterval(() => {
      void pollOnce();
    }, 4000);
  };

  const handlePayload = (rawData: string) => {
    if (closed) return;
    try {
      const msg = JSON.parse(rawData) as { path?: string; data?: unknown };
      const path = msg.path ?? '/';
      if (path === '/') {
        const cfg = parseSessionConfig(msg.data);
        if (cfg) onConfig(cfg);
      } else if (path.startsWith('/')) {
        const field = path.slice(1);
        const cfg = parseSessionConfig({ [field]: msg.data });
        if (cfg) onConfig(cfg);
      }
    } catch {
      // ignore
    }
  };

  if (typeof EventSource === 'undefined') {
    startPolling();
  } else {
    const url = `${normalizeFirebaseUrl(baseUrl)}/sessions/${encodeURIComponent(sessionId)}/config.json`;
    try {
      es = new EventSource(url);
      es.addEventListener('open', () => {
        if (!closed) onStatusChange('stream');
      });
      es.addEventListener('put', (ev) => {
        if (!closed) {
          onStatusChange('stream');
          handlePayload((ev as MessageEvent).data);
        }
      });
      es.addEventListener('patch', (ev) => {
        if (!closed) {
          onStatusChange('stream');
          handlePayload((ev as MessageEvent).data);
        }
      });
      es.addEventListener('error', () => {
        if (!closed) startPolling();
      });
    } catch {
      startPolling();
    }
  }

  return () => {
    closed = true;
    stopPolling();
    if (es) {
      es.close();
      es = null;
    }
  };
}

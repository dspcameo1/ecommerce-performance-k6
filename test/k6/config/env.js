function parseNumber(raw, fallback) {
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function parseBool(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  return String(raw).toLowerCase() === 'true';
}

export const ENV = {
  BASE_URL: (__ENV.BASE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  LOAD_PROFILE: (__ENV.LOAD_PROFILE || 'default').toLowerCase(),
  THINK_TIME: parseNumber(__ENV.THINK_TIME, 0.5),
  STRICT_SLO: parseBool(__ENV.STRICT_SLO, true),
  SLO_LATENCY_MS: parseNumber(__ENV.SLO_LATENCY_MS, 400),
  ADMIN_EMAIL: __ENV.ADMIN_EMAIL || 'admin@ecommerce.local',
  ADMIN_PASSWORD: __ENV.ADMIN_PASSWORD || '123456',
};

// Perfis de carga disponíveis via -e LOAD_PROFILE=smoke|default|stress
const LOAD_PROFILES = {
  smoke: {
    closed: {
      startTime: '0s',
      startVUs: 1,
      stages: [
        { duration: '5s', target: 1 },
        { duration: '10s', target: 1 },
        { duration: '5s', target: 0 },
      ],
      gracefulRampDown: '5s',
    },
    open: {
      startTime: '22s',
      startRate: 2,
      timeUnit: '1s',
      preAllocatedVUs: 10,
      maxVUs: 30,
      stages: [
        { duration: '5s', target: 4 },
        { duration: '10s', target: 4 },
        { duration: '5s', target: 0 },
      ],
      gracefulStop: '10s',
    },
  },
  default: {
    closed: {
      startTime: '0s',
      startVUs: 1,
      stages: [
        { duration: '8s', target: 6 },
        { duration: '18s', target: 6 },
        { duration: '6s', target: 0 },
      ],
      gracefulRampDown: '8s',
    },
    open: {
      startTime: '36s',
      startRate: 5,
      timeUnit: '1s',
      preAllocatedVUs: 160,
      maxVUs: 260,
      stages: [
        { duration: '10s', target: 40 },
        { duration: '15s', target: 85 },
        { duration: '15s', target: 115 },
        { duration: '10s', target: 115 },
        { duration: '10s', target: 0 },
      ],
      gracefulStop: '15s',
    },
  },
  stress: {
    closed: {
      startTime: '0s',
      startVUs: 2,
      stages: [
        { duration: '10s', target: 10 },
        { duration: '25s', target: 10 },
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
    open: {
      startTime: '48s',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 200,
      maxVUs: 360,
      stages: [
        { duration: '15s', target: 60 },
        { duration: '20s', target: 130 },
        { duration: '20s', target: 130 },
        { duration: '15s', target: 0 },
      ],
      gracefulStop: '20s',
    },
  },
};

export function getLoadProfile() {
  return LOAD_PROFILES[ENV.LOAD_PROFILE] || LOAD_PROFILES.default;
}

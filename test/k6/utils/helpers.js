import { sleep } from 'k6';
import { ENV } from '../config/env.js';

// Pausa entre ações do usuário com variação de +-20% sobre THINK_TIME
export function thinkTime(multiplier = 1) {
  const base = ENV.THINK_TIME * multiplier;
  if (base <= 0) return;
  const jitter = 0.8 + Math.random() * 0.4;
  sleep(Number((base * jitter).toFixed(3)));
}

export function buildHeaders(token = null) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function buildParams({
  token = null,
  endpoint,
  domain,
  healthy = true,
  model = 'closed',
}) {
  return {
    headers: buildHeaders(token),
    tags: {
      name: endpoint,
      endpoint,
      domain,
      endpoint_group: healthy ? 'healthy' : 'degraded',
      model,
    },
  };
}

export function safeJson(res) {
  if (!res || !res.body) return null;
  try {
    return res.json();
  } catch {
    return null;
  }
}

export function toQueryString(params = {}) {
  const entries = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  return entries.length ? `?${entries.join('&')}` : '';
}

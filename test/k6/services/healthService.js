import http from 'k6/http';
import { check } from 'k6';
import { ENV } from '../config/env.js';
import { buildParams, safeJson } from '../utils/helpers.js';
import { getStatusDuration, recordResponseMetrics } from '../utils/metrics.js';

export function getStatus(model = 'closed') {
  const endpoint = 'GET /status';
  const params = buildParams({ endpoint, domain: 'health', healthy: true, model });
  const res = http.get(`${ENV.BASE_URL}/status`, params);

  recordResponseMetrics(res, getStatusDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'GET /status retorna 200': (r) => r.status === 200,
      'GET /status retorna status ok': () => body?.status === 'ok',
      'GET /status retorna timestamp': () => Boolean(body?.timestamp),
    },
    params.tags
  );

  return { res, body, ok };
}

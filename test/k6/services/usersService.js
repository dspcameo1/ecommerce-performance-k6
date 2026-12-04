import http from 'k6/http';
import { check } from 'k6';
import { ENV } from '../config/env.js';
import { buildParams, safeJson } from '../utils/helpers.js';
import { usersMeDuration, recordResponseMetrics } from '../utils/metrics.js';

export function getUserMe(token, model = 'closed') {
  const endpoint = 'GET /users/me';
  const params = buildParams({ token, endpoint, domain: 'users', healthy: true, model });
  const res = http.get(`${ENV.BASE_URL}/users/me`, params);

  recordResponseMetrics(res, usersMeDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'GET /users/me retorna 200': (r) => r.status === 200,
      'GET /users/me retorna perfil válido': () =>
        typeof body?.id === 'number' && typeof body?.email === 'string',
    },
    params.tags
  );

  return { res, body, ok };
}

export function updateUserMe(token, payload, model = 'closed') {
  const endpoint = 'PATCH /users/me';
  const params = buildParams({ token, endpoint, domain: 'users', healthy: true, model });
  const res = http.patch(`${ENV.BASE_URL}/users/me`, JSON.stringify(payload), params);

  recordResponseMetrics(res, usersMeDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'PATCH /users/me retorna 200': (r) => r.status === 200,
      'PATCH /users/me atualiza nome do perfil': () =>
        !payload.name || body?.name === payload.name,
    },
    params.tags
  );

  return { res, body, ok };
}

import http from 'k6/http';
import { check } from 'k6';
import { ENV } from '../config/env.js';
import { buildParams, safeJson } from '../utils/helpers.js';
import {
  postAuthRegisterDuration,
  postAuthLoginDuration,
  getAuthMeDuration,
  usersRegisteredTotal,
  recordResponseMetrics,
} from '../utils/metrics.js';

export function registerUser(payload, model = 'closed') {
  const endpoint = 'POST /auth/register';
  const params = buildParams({ endpoint, domain: 'auth', healthy: true, model });
  const res = http.post(`${ENV.BASE_URL}/auth/register`, JSON.stringify(payload), params);

  recordResponseMetrics(res, postAuthRegisterDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'POST /auth/register retorna 201': (r) => r.status === 201,
      'POST /auth/register retorna user.id': () => typeof body?.user?.id === 'number',
      'POST /auth/register confirma e-mail cadastrado': () =>
        body?.user?.email === payload.email.toLowerCase(),
    },
    params.tags
  );

  if (ok) {
    usersRegisteredTotal.add(1);
  }

  return { res, body, user: body?.user || null, ok };
}

export function loginUser(email, password, model = 'closed') {
  const endpoint = 'POST /auth/login';
  const params = buildParams({ endpoint, domain: 'auth', healthy: true, model });
  const res = http.post(
    `${ENV.BASE_URL}/auth/login`,
    JSON.stringify({ email, password }),
    params
  );

  recordResponseMetrics(res, postAuthLoginDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'POST /auth/login retorna 200': (r) => r.status === 200,
      'POST /auth/login retorna token JWT': () => typeof body?.token === 'string' && body.token.length > 20,
      'POST /auth/login retorna dados do usuário': () => typeof body?.user?.id === 'number',
    },
    params.tags
  );

  return { res, body, token: body?.token || null, user: body?.user || null, ok };
}

export function getAuthMe(token, model = 'closed') {
  const endpoint = 'GET /auth/me';
  const params = buildParams({ token, endpoint, domain: 'auth', healthy: true, model });
  const res = http.get(`${ENV.BASE_URL}/auth/me`, params);

  recordResponseMetrics(res, getAuthMeDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'GET /auth/me retorna 200': (r) => r.status === 200,
      'GET /auth/me retorna usuário autenticado': () =>
        typeof body?.user?.id === 'number' && typeof body?.user?.email === 'string',
    },
    params.tags
  );

  return { res, body, ok };
}

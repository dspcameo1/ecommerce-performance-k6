import http from 'k6/http';
import { check } from 'k6';
import { ENV } from '../config/env.js';
import { buildParams, safeJson } from '../utils/helpers.js';
import { categoriesDuration, recordResponseMetrics } from '../utils/metrics.js';

export function listCategories(model = 'closed') {
  const endpoint = 'GET /categories';
  const params = buildParams({ endpoint, domain: 'categories', healthy: true, model });
  const res = http.get(`${ENV.BASE_URL}/categories`, params);

  recordResponseMetrics(res, categoriesDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'GET /categories retorna 200': (r) => r.status === 200,
      'GET /categories retorna array items não vazio': () =>
        Array.isArray(body?.items) && body.items.length > 0,
    },
    params.tags
  );

  return { res, body, items: body?.items || [], ok };
}

export function getCategoryById(categoryId, model = 'closed') {
  const endpoint = 'GET /categories/:id';
  const params = buildParams({ endpoint, domain: 'categories', healthy: true, model });
  const res = http.get(`${ENV.BASE_URL}/categories/${categoryId}`, params);

  recordResponseMetrics(res, categoriesDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'GET /categories/:id retorna 200': (r) => r.status === 200,
      'GET /categories/:id retorna id correspondente': () => body?.id === Number(categoryId),
    },
    params.tags
  );

  return { res, body, ok };
}

export function createCategory(token, payload, model = 'closed') {
  const endpoint = 'POST /categories';
  const params = buildParams({ token, endpoint, domain: 'categories', healthy: true, model });
  const res = http.post(`${ENV.BASE_URL}/categories`, JSON.stringify(payload), params);

  recordResponseMetrics(res, categoriesDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'POST /categories retorna 201': (r) => r.status === 201,
      'POST /categories retorna id numérico': () => typeof body?.id === 'number',
      'POST /categories preserva nome enviado': () => body?.name === payload.name,
    },
    params.tags
  );

  return { res, body, ok };
}

import http from 'k6/http';
import { check } from 'k6';
import { ENV } from '../config/env.js';
import { buildParams, safeJson, toQueryString } from '../utils/helpers.js';
import {
  getProductsDuration,
  getProductDetailDuration,
  getProductStockDuration,
  getSearchProductsDuration,
  adminProductCrudDuration,
  getProductsSloViolationRate,
  getSearchProductsSloViolationRate,
  recordResponseMetrics,
} from '../utils/metrics.js';

// Rota com perfil gradual-latency na API (50ms -> 200ms -> 800ms -> 2500ms)
export function listProducts(query = {}, model = 'closed') {
  const endpoint = 'GET /products';
  const params = buildParams({ endpoint, domain: 'products', healthy: false, model });
  const qs = toQueryString(query);
  const res = http.get(`${ENV.BASE_URL}/products${qs}`, params);

  recordResponseMetrics(res, getProductsDuration, false);
  getProductsSloViolationRate.add(res.timings.duration > ENV.SLO_LATENCY_MS);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'GET /products retorna 200': (r) => r.status === 200,
      'GET /products retorna paginação válida': () =>
        Array.isArray(body?.items) && typeof body?.total === 'number' && typeof body?.totalPages === 'number',
    },
    params.tags
  );

  return { res, body, items: body?.items || [], ok };
}

// Rota com perfil abrupt-latency na API (50ms até 60 req/s, 2000ms acima)
export function searchProducts(query = {}, model = 'closed') {
  const endpoint = 'GET /search/products';
  const params = buildParams({ endpoint, domain: 'search', healthy: false, model });
  const qs = toQueryString(query);
  const res = http.get(`${ENV.BASE_URL}/search/products${qs}`, params);

  recordResponseMetrics(res, getSearchProductsDuration, false);
  getSearchProductsSloViolationRate.add(res.timings.duration > ENV.SLO_LATENCY_MS);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'GET /search/products retorna 200': (r) => r.status === 200,
      'GET /search/products retorna estrutura paginada': () =>
        Array.isArray(body?.items) && typeof body?.total === 'number',
    },
    params.tags
  );

  return { res, body, items: body?.items || [], ok };
}

export function getProductById(productId, model = 'closed') {
  const endpoint = 'GET /products/:id';
  const params = buildParams({ endpoint, domain: 'products', healthy: true, model });
  const res = http.get(`${ENV.BASE_URL}/products/${productId}`, params);

  recordResponseMetrics(res, getProductDetailDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'GET /products/:id retorna 200': (r) => r.status === 200,
      'GET /products/:id retorna produto correspondente': () =>
        body?.id === Number(productId) && typeof body?.price === 'number',
    },
    params.tags
  );

  return { res, body, ok };
}

export function getProductStock(productId, model = 'closed') {
  const endpoint = 'GET /products/:id/stock';
  const params = buildParams({ endpoint, domain: 'products', healthy: true, model });
  const res = http.get(`${ENV.BASE_URL}/products/${productId}/stock`, params);

  recordResponseMetrics(res, getProductStockDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'GET /products/:id/stock retorna 200': (r) => r.status === 200,
      'GET /products/:id/stock retorna estoque numérico': () =>
        body?.productId === Number(productId) && typeof body?.stock === 'number',
    },
    params.tags
  );

  return { res, body, ok };
}

export function createProduct(token, payload, model = 'closed') {
  const endpoint = 'POST /products';
  const params = buildParams({ token, endpoint, domain: 'products', healthy: true, model });
  const res = http.post(`${ENV.BASE_URL}/products`, JSON.stringify(payload), params);

  recordResponseMetrics(res, adminProductCrudDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'POST /products retorna 201': (r) => r.status === 201,
      'POST /products retorna produto criado com id': () =>
        typeof body?.id === 'number' && body?.name === payload.name,
    },
    params.tags
  );

  return { res, body, ok };
}

export function updateProduct(token, productId, payload, model = 'closed') {
  const endpoint = 'PATCH /products/:id';
  const params = buildParams({ token, endpoint, domain: 'products', healthy: true, model });
  const res = http.patch(`${ENV.BASE_URL}/products/${productId}`, JSON.stringify(payload), params);

  recordResponseMetrics(res, adminProductCrudDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'PATCH /products/:id retorna 200': (r) => r.status === 200,
      'PATCH /products/:id retorna id atualizado': () => body?.id === Number(productId),
    },
    params.tags
  );

  return { res, body, ok };
}

export function deleteProduct(token, productId, model = 'closed') {
  const endpoint = 'DELETE /products/:id';
  const params = buildParams({ token, endpoint, domain: 'products', healthy: true, model });
  const res = http.del(`${ENV.BASE_URL}/products/${productId}`, null, params);

  recordResponseMetrics(res, adminProductCrudDuration, true);

  const ok = check(
    res,
    {
      'DELETE /products/:id retorna 204': (r) => r.status === 204,
    },
    params.tags
  );

  return { res, ok };
}

import http from 'k6/http';
import { check } from 'k6';
import { ENV } from '../config/env.js';
import { buildParams, safeJson, toQueryString } from '../utils/helpers.js';
import {
  postOrdersDuration,
  getOrdersDuration,
  orderDetailStatusDuration,
  postOrdersErrorRate,
  getOrdersErrorRate,
  ordersCreatedTotal,
  ordersPost503Total,
  ordersGet200Total,
  ordersGet503Total,
  recordResponseMetrics,
} from '../utils/metrics.js';

// Rota com perfil abrupt-errors na API (90% HTTP 503 acima de 10 req/s)
export function createOrder(token, model = 'closed') {
  const endpoint = 'POST /orders';
  const params = buildParams({ token, endpoint, domain: 'orders', healthy: false, model });
  const res = http.post(`${ENV.BASE_URL}/orders`, null, params);

  recordResponseMetrics(res, postOrdersDuration, false);
  const isError = res.status >= 400;
  postOrdersErrorRate.add(isError);

  if (res.status === 201) {
    ordersCreatedTotal.add(1);
  } else if (res.status === 503) {
    ordersPost503Total.add(1);
  }

  const body = safeJson(res);
  const ok = check(
    res,
    {
      'POST /orders retorna 201': (r) => r.status === 201,
      'POST /orders retorna id, total e status PENDING': () =>
        typeof body?.id === 'number' && typeof body?.total === 'number' && body?.status === 'PENDING',
    },
    params.tags
  );

  return { res, body, orderId: body?.id || null, ok };
}

// Rota com perfil gradual-errors na API (15% / 30% / 80% HTTP 503 conforme RPS)
export function listOrders(token, query = {}, model = 'closed') {
  const endpoint = 'GET /orders';
  const params = buildParams({ token, endpoint, domain: 'orders', healthy: false, model });
  const qs = toQueryString(query);
  const res = http.get(`${ENV.BASE_URL}/orders${qs}`, params);

  recordResponseMetrics(res, getOrdersDuration, false);
  const isError = res.status >= 400;
  getOrdersErrorRate.add(isError);

  if (res.status === 200) {
    ordersGet200Total.add(1);
  } else if (res.status === 503) {
    ordersGet503Total.add(1);
  }

  const body = safeJson(res);
  const ok = check(
    res,
    {
      'GET /orders retorna 200': (r) => r.status === 200,
      'GET /orders retorna lista items': () => Array.isArray(body?.items),
    },
    params.tags
  );

  return { res, body, items: body?.items || [], ok };
}

export function getOrderById(token, orderId, model = 'closed') {
  const endpoint = 'GET /orders/:id';
  const params = buildParams({ token, endpoint, domain: 'orders', healthy: true, model });
  const res = http.get(`${ENV.BASE_URL}/orders/${orderId}`, params);

  recordResponseMetrics(res, orderDetailStatusDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'GET /orders/:id retorna 200': (r) => r.status === 200,
      'GET /orders/:id retorna pedido correspondente': () => body?.id === Number(orderId),
    },
    params.tags
  );

  return { res, body, ok };
}

export function updateOrderStatus(token, orderId, status = 'PAID', model = 'closed') {
  const endpoint = 'PATCH /orders/:id/status';
  const params = buildParams({ token, endpoint, domain: 'orders', healthy: true, model });
  const res = http.patch(
    `${ENV.BASE_URL}/orders/${orderId}/status`,
    JSON.stringify({ status }),
    params
  );

  recordResponseMetrics(res, orderDetailStatusDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'PATCH /orders/:id/status retorna 200': (r) => r.status === 200,
      'PATCH /orders/:id/status confirma novo status': () => body?.status === status,
    },
    params.tags
  );

  return { res, body, ok };
}

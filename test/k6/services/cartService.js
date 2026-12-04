import http from 'k6/http';
import { check } from 'k6';
import { ENV } from '../config/env.js';
import { buildParams, safeJson } from '../utils/helpers.js';
import { cartOperationsDuration, recordResponseMetrics } from '../utils/metrics.js';

export function getCart(token, model = 'closed') {
  const endpoint = 'GET /cart';
  const params = buildParams({ token, endpoint, domain: 'cart', healthy: true, model });
  const res = http.get(`${ENV.BASE_URL}/cart`, params);

  recordResponseMetrics(res, cartOperationsDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'GET /cart retorna 200': (r) => r.status === 200,
      'GET /cart retorna array items': () => Array.isArray(body?.items),
    },
    params.tags
  );

  return { res, body, ok };
}

export function addCartItem(token, productId, quantity = 1, model = 'closed') {
  const endpoint = 'POST /cart/items';
  const params = buildParams({ token, endpoint, domain: 'cart', healthy: true, model });
  const res = http.post(
    `${ENV.BASE_URL}/cart/items`,
    JSON.stringify({ productId, quantity }),
    params
  );

  recordResponseMetrics(res, cartOperationsDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'POST /cart/items retorna 201': (r) => r.status === 201,
      'POST /cart/items contém item adicionado': () =>
        Array.isArray(body?.items) && body.items.some((item) => item.productId === Number(productId)),
    },
    params.tags
  );

  return { res, body, ok };
}

export function updateCartItem(token, productId, quantity, model = 'closed') {
  const endpoint = 'PATCH /cart/items/:productId';
  const params = buildParams({ token, endpoint, domain: 'cart', healthy: true, model });
  const res = http.patch(
    `${ENV.BASE_URL}/cart/items/${productId}`,
    JSON.stringify({ quantity }),
    params
  );

  recordResponseMetrics(res, cartOperationsDuration, true);
  const body = safeJson(res);

  const ok = check(
    res,
    {
      'PATCH /cart/items/:productId retorna 200': (r) => r.status === 200,
      'PATCH /cart/items/:productId atualiza quantidade': () =>
        Array.isArray(body?.items) &&
        body.items.some((item) => item.productId === Number(productId) && item.quantity === quantity),
    },
    params.tags
  );

  return { res, body, ok };
}

export function removeCartItem(token, productId, model = 'closed') {
  const endpoint = 'DELETE /cart/items/:productId';
  const params = buildParams({ token, endpoint, domain: 'cart', healthy: true, model });
  const res = http.del(`${ENV.BASE_URL}/cart/items/${productId}`, null, params);

  recordResponseMetrics(res, cartOperationsDuration, true);

  const ok = check(
    res,
    {
      'DELETE /cart/items/:productId retorna 204': (r) => r.status === 204,
    },
    params.tags
  );

  return { res, ok };
}

export function clearCart(token, model = 'closed') {
  const endpoint = 'DELETE /cart';
  const params = buildParams({ token, endpoint, domain: 'cart', healthy: true, model });
  const res = http.del(`${ENV.BASE_URL}/cart`, null, params);

  recordResponseMetrics(res, cartOperationsDuration, true);

  const ok = check(
    res,
    {
      'DELETE /cart retorna 204': (r) => r.status === 204,
    },
    params.tags
  );

  return { res, ok };
}

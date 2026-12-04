import { ENV } from './env.js';

// Separa thresholds das rotas saudáveis e das 4 rotas com degradação sob carga.
// Com STRICT_SLO=false valida apenas as rotas saudáveis e dropped_iterations.
export function buildThresholds() {
  const sloMs = ENV.SLO_LATENCY_MS;

  const healthyThresholds = {
    'http_req_duration{endpoint_group:healthy}': [`p(95)<${sloMs}`, `p(99)<${sloMs * 1.5}`],
    'http_req_failed{endpoint_group:healthy}': ['rate<0.01'],
    'checks{endpoint_group:healthy}': ['rate>0.99'],
    healthy_endpoint_duration: [`p(95)<${sloMs}`],
    healthy_slo_400ms_violation_rate: ['rate<0.05'],
    dropped_iterations: ['count<10'],
  };

  const degradedThresholds = {
    'http_req_duration{endpoint:GET /products}': [`p(95)<${sloMs}`],
    'http_req_duration{endpoint:GET /search/products}': [`p(95)<${sloMs}`],
    endpoint_get_products_duration: [`p(95)<${sloMs}`],
    endpoint_get_search_products_duration: [`p(95)<${sloMs}`],
    'http_req_failed{endpoint:POST /orders}': ['rate<0.05'],
    'http_req_failed{endpoint:GET /orders}': ['rate<0.05'],
    post_orders_error_rate: ['rate<0.05'],
    get_orders_error_rate: ['rate<0.05'],
  };

  if (ENV.STRICT_SLO) {
    return { ...healthyThresholds, ...degradedThresholds };
  }

  return healthyThresholds;
}

import { Trend, Rate, Counter } from 'k6/metrics';
import { ENV } from '../config/env.js';

// Latência por endpoint/grupo
export const healthyEndpointDuration = new Trend('healthy_endpoint_duration', true);
export const getStatusDuration = new Trend('endpoint_get_status_duration', true);
export const postAuthRegisterDuration = new Trend('endpoint_post_auth_register_duration', true);
export const postAuthLoginDuration = new Trend('endpoint_post_auth_login_duration', true);
export const getAuthMeDuration = new Trend('endpoint_get_auth_me_duration', true);
export const usersMeDuration = new Trend('endpoint_users_me_duration', true);
export const categoriesDuration = new Trend('endpoint_categories_duration', true);
export const getProductsDuration = new Trend('endpoint_get_products_duration', true);
export const getProductDetailDuration = new Trend('endpoint_get_product_detail_duration', true);
export const getProductStockDuration = new Trend('endpoint_get_product_stock_duration', true);
export const getSearchProductsDuration = new Trend('endpoint_get_search_products_duration', true);
export const adminProductCrudDuration = new Trend('endpoint_admin_product_crud_duration', true);
export const cartOperationsDuration = new Trend('endpoint_cart_operations_duration', true);
export const postOrdersDuration = new Trend('endpoint_post_orders_duration', true);
export const getOrdersDuration = new Trend('endpoint_get_orders_duration', true);
export const orderDetailStatusDuration = new Trend('endpoint_order_detail_status_duration', true);

// Taxas de violação de SLO e erros
export const globalSloViolationRate = new Rate('slo_400ms_violation_rate');
export const healthySloViolationRate = new Rate('healthy_slo_400ms_violation_rate');
export const getProductsSloViolationRate = new Rate('get_products_slo_violation_rate');
export const getSearchProductsSloViolationRate = new Rate('get_search_products_slo_violation_rate');
export const postOrdersErrorRate = new Rate('post_orders_error_rate');
export const getOrdersErrorRate = new Rate('get_orders_error_rate');
export const businessFlowSuccessRate = new Rate('business_flow_success_rate');

// Contadores
export const usersRegisteredTotal = new Counter('users_registered_total');
export const completedShoppingJourneysTotal = new Counter('completed_shopping_journeys_total');
export const openModelIterationsTotal = new Counter('open_model_iterations_total');
export const ordersCreatedTotal = new Counter('orders_created_total');
export const ordersPost503Total = new Counter('orders_post_503_total');
export const ordersGet200Total = new Counter('orders_get_200_total');
export const ordersGet503Total = new Counter('orders_get_503_total');

export function recordResponseMetrics(res, trendMetric, isHealthyEndpoint = true) {
  if (!res || !res.timings) return;

  const duration = res.timings.duration;
  const violatedSlo = duration > ENV.SLO_LATENCY_MS;

  if (trendMetric) {
    trendMetric.add(duration);
  }
  globalSloViolationRate.add(violatedSlo);

  if (isHealthyEndpoint) {
    healthyEndpointDuration.add(duration);
    healthySloViolationRate.add(violatedSlo);
  }
}

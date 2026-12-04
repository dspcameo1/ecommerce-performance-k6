import { ENV, getLoadProfile } from './config/env.js';
import { buildThresholds } from './config/thresholds.js';
import { generateUniqueProduct } from './utils/dataGenerator.js';
import { getStatus } from './services/healthService.js';
import { loginUser } from './services/authService.js';
import { listCategories } from './services/categoriesService.js';
import { createProduct, deleteProduct } from './services/productsService.js';
import { runClosedShoppingJourney } from './scenarios/closedShoppingJourney.js';
import { runOpenLoadProbe } from './scenarios/openLoadProbe.js';

const profile = getLoadProfile();

export const options = {
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
  scenarios: {
    // Modelo Fechado (VUs com think time)
    closed_shopping_journey: {
      executor: 'ramping-vus',
      exec: 'closedShoppingScenario',
      startTime: profile.closed.startTime,
      startVUs: profile.closed.startVUs,
      stages: profile.closed.stages,
      gracefulRampDown: profile.closed.gracefulRampDown,
      tags: { scenario_model: 'closed' },
    },

    // Modelo Aberto (taxa de chegada independente da latência da API)
    open_load_probe: {
      executor: 'ramping-arrival-rate',
      exec: 'openLoadScenario',
      startTime: profile.open.startTime,
      startRate: profile.open.startRate,
      timeUnit: profile.open.timeUnit,
      preAllocatedVUs: profile.open.preAllocatedVUs,
      maxVUs: profile.open.maxVUs,
      stages: profile.open.stages,
      gracefulStop: profile.open.gracefulStop,
      tags: { scenario_model: 'open' },
    },
  },
  thresholds: buildThresholds(),
};

// Preparação inicial: valida saúde, autentica admin, busca categorias e cria produto com estoque alto
export function setup() {
  const health = getStatus('setup');
  if (!health.ok) {
    throw new Error(
      `API indisponível em ${ENV.BASE_URL}/status (status=${health.res?.status}). Verifique se a API está rodando.`
    );
  }

  const adminLogin = loginUser(ENV.ADMIN_EMAIL, ENV.ADMIN_PASSWORD, 'setup');
  if (!adminLogin.ok || !adminLogin.token) {
    throw new Error(`Falha no login admin (${ENV.ADMIN_EMAIL}) no setup()`);
  }

  const categoriesRes = listCategories('setup');
  const categoryIds = categoriesRes.items.slice(0, 10).map((cat) => cat.id);
  if (categoryIds.length === 0) {
    throw new Error('GET /categories não retornou categorias no setup().');
  }

  const loadProductPayload = generateUniqueProduct(categoryIds[0], 1000000);
  const createdProduct = createProduct(adminLogin.token, loadProductPayload, 'setup');
  if (!createdProduct.ok || !createdProduct.body?.id) {
    throw new Error(`Erro ao criar produto auxiliar no setup() (status=${createdProduct.res?.status})`);
  }

  return {
    adminToken: adminLogin.token,
    categoryIds,
    loadTestProductId: createdProduct.body.id,
    startedAt: new Date().toISOString(),
  };
}

export function closedShoppingScenario(data) {
  runClosedShoppingJourney(data);
}

export function openLoadScenario(data) {
  runOpenLoadProbe(data);
}

export function teardown(data) {
  if (data?.adminToken && data?.loadTestProductId) {
    deleteProduct(data.adminToken, data.loadTestProductId, 'teardown');
  }
}

import exec from 'k6/execution';
import { searchQueries, seededUsers } from '../data/dataLoader.js';
import { generateUniqueUser } from '../utils/dataGenerator.js';
import { openModelIterationsTotal } from '../utils/metrics.js';
import { getStatus } from '../services/healthService.js';
import { registerUser, loginUser, getAuthMe } from '../services/authService.js';
import { getUserMe } from '../services/usersService.js';
import { listCategories, getCategoryById } from '../services/categoriesService.js';
import {
  listProducts,
  searchProducts,
  getProductById,
  getProductStock,
} from '../services/productsService.js';
import { getCart, addCartItem, clearCart } from '../services/cartService.js';
import { createOrder, listOrders } from '../services/ordersService.js';

// Estado local por VU para evitar conflito de carrinho entre VUs em POST /orders
let vuCheckoutToken = null;
let vuHasCartItem = false;

function ensureVuCheckoutToken() {
  if (vuCheckoutToken) {
    return vuCheckoutToken;
  }

  // Usa contas seed (bcrypt custo 4) para os primeiros 99 VUs
  if (__VU >= 1 && __VU <= seededUsers.length) {
    const account = seededUsers[__VU - 1];
    const login = loginUser(account.email, account.password, 'open');
    if (login.ok && login.token) {
      // Zera eventual carrinho sobrando de execuções anteriores
      clearCart(login.token, 'open');
      vuCheckoutToken = login.token;
      vuHasCartItem = false;
      return vuCheckoutToken;
    }
  }

  // Para VUs acima de 99, cria usuário exclusivo
  const uniqueUser = generateUniqueUser('open_vu');
  const reg = registerUser(uniqueUser, 'open');
  if (reg.ok) {
    const login = loginUser(uniqueUser.email, uniqueUser.password, 'open');
    if (login.ok && login.token) {
      vuCheckoutToken = login.token;
      return vuCheckoutToken;
    }
  }

  return null;
}

// Mix ponderado de requisições executado no Modelo Aberto (ramping-arrival-rate)
export function runOpenLoadProbe(data) {
  const model = 'open';
  const iterIndex = exec.scenario.iterationInTest;
  const slot = iterIndex % 100;
  const queryItem = searchQueries[iterIndex % searchQueries.length];
  const sampleProductId = (iterIndex % 4500) + 1;
  const sampleCategoryId = data.categoryIds[iterIndex % data.categoryIds.length] || 1;

  openModelIterationsTotal.add(1);

  if (slot < 20) {
    // 20%: GET /products (gradual-latency: 50 / 200 / 800 / 2500 ms)
    listProducts(
      {
        category: queryItem.category,
        minPrice: queryItem.minPrice,
        maxPrice: queryItem.maxPrice,
        page: queryItem.page,
        limit: queryItem.limit,
      },
      model
    );
  } else if (slot < 40) {
    // 20%: GET /search/products (abrupt-latency: 50 ms -> 2000 ms acima de 60 req/s)
    searchProducts(
      {
        q: queryItem.q,
        category: queryItem.category,
        minPrice: queryItem.minPrice,
        maxPrice: queryItem.maxPrice,
        page: 1,
        limit: queryItem.limit,
      },
      model
    );
  } else if (slot < 55) {
    // 15%: GET /orders (gradual-errors: 0% / 15% / 30% / 80% de HTTP 503)
    listOrders(data.adminToken, {}, model);
  } else if (slot < 70) {
    // 15%: POST /orders (abrupt-errors: 0% <=10 req/s -> 90% de HTTP 503 acima de 10 req/s)
    const token = ensureVuCheckoutToken();
    if (!token) return;

    if (!vuHasCartItem) {
      const added = addCartItem(token, data.loadTestProductId, 1, model);
      if (!added.ok) return;
      vuHasCartItem = true;
    }

    const orderRes = createOrder(token, model);
    // Somente limpa o flag se o pedido foi criado (201), pois no 503 a API preserva o carrinho
    if (orderRes.res.status === 201) {
      vuHasCartItem = false;
    }
  } else if (slot < 76) {
    // 6%: GET /status (endpoint saudável de controle)
    getStatus(model);
  } else if (slot < 82) {
    // 6%: GET /categories ou GET /categories/:id (saudável)
    if (iterIndex % 2 === 0) {
      listCategories(model);
    } else {
      getCategoryById(sampleCategoryId, model);
    }
  } else if (slot < 88) {
    // 6%: GET /products/:id (saudável)
    getProductById(sampleProductId, model);
  } else if (slot < 94) {
    // 6%: GET /products/:id/stock (saudável)
    getProductStock(sampleProductId, model);
  } else {
    // 6%: Rotas autenticadas saudáveis (GET /auth/me, GET /users/me, GET /cart)
    const mod = iterIndex % 3;
    if (mod === 0) {
      getAuthMe(data.adminToken, model);
    } else if (mod === 1) {
      getUserMe(data.adminToken, model);
    } else {
      getCart(data.adminToken, model);
    }
  }
}

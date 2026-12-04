import { group } from 'k6';
import { searchQueries } from '../data/dataLoader.js';
import {
  generateUniqueUser,
  generateUniqueProfileUpdate,
  generateUniqueCategory,
  generateUniqueProduct,
} from '../utils/dataGenerator.js';
import { thinkTime } from '../utils/helpers.js';
import {
  businessFlowSuccessRate,
  completedShoppingJourneysTotal,
} from '../utils/metrics.js';
import { getStatus } from '../services/healthService.js';
import { registerUser, loginUser, getAuthMe } from '../services/authService.js';
import { getUserMe, updateUserMe } from '../services/usersService.js';
import { listCategories, getCategoryById, createCategory } from '../services/categoriesService.js';
import {
  listProducts,
  searchProducts,
  getProductById,
  getProductStock,
  createProduct,
  updateProduct,
  deleteProduct,
} from '../services/productsService.js';
import {
  getCart,
  addCartItem,
  updateCartItem,
  removeCartItem,
  clearCart,
} from '../services/cartService.js';
import {
  createOrder,
  listOrders,
  getOrderById,
  updateOrderStatus,
} from '../services/ordersService.js';

// Fluxo E2E de compra executado no cenário de Modelo Fechado (ramping-vus)
export function runClosedShoppingJourney(data) {
  const model = 'closed';
  const queryItem = searchQueries[(__VU + __ITER) % searchQueries.length];
  let journeySucceeded = true;

  // 1. Saúde e descoberta de categorias (correlação categoryId)
  group('01_health_and_categories', () => {
    const health = getStatus(model);
    const categories = listCategories(model);
    const targetCategoryId = categories.items[0]?.id || data.categoryIds[0] || 1;
    const categoryDetail = getCategoryById(targetCategoryId, model);

    journeySucceeded = journeySucceeded && health.ok && categories.ok && categoryDetail.ok;
    thinkTime(0.5);
  });

  // 2. Cadastro único + Login + Correlação do JWT + Perfil
  let userToken = null;
  group('02_register_login_and_profile', () => {
    const newUser = generateUniqueUser('buyer');
    const reg = registerUser(newUser, model);
    if (!reg.ok) {
      journeySucceeded = false;
      return;
    }

    const login = loginUser(newUser.email, newUser.password, model);
    if (!login.ok || !login.token) {
      journeySucceeded = false;
      return;
    }
    userToken = login.token;

    const authMe = getAuthMe(userToken, model);
    const userMe = getUserMe(userToken, model);
    const profilePatch = updateUserMe(
      userToken,
      { name: generateUniqueProfileUpdate().name },
      model
    );

    journeySucceeded = journeySucceeded && authMe.ok && userMe.ok && profilePatch.ok;
    thinkTime(0.8);
  });

  if (!userToken) {
    businessFlowSuccessRate.add(false);
    return;
  }

  // 3. Navegação de catálogo e busca (Data-Driven via SharedArray + correlação de productId)
  let correlatedProductId = data.loadTestProductId;
  group('03_catalog_browse_and_search', () => {
    const listed = listProducts(
      {
        category: queryItem.category,
        minPrice: queryItem.minPrice,
        maxPrice: queryItem.maxPrice,
        page: queryItem.page,
        limit: queryItem.limit,
      },
      model
    );

    if (listed.items.length > 0) {
      correlatedProductId = listed.items[0].id;
    }

    const detail = getProductById(correlatedProductId, model);
    const stock = getProductStock(correlatedProductId, model);

    const searched = searchProducts(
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

    journeySucceeded = journeySucceeded && listed.ok && detail.ok && stock.ok && searched.ok;
    thinkTime(1.0);
  });

  // 4. Carrinho de compras (adicionar, consultar, atualizar quantidade, remover item auxiliar)
  group('04_cart_management', () => {
    const addMain = addCartItem(userToken, data.loadTestProductId, 1, model);
    const cartRead = getCart(userToken, model);
    const patchQty = updateCartItem(userToken, data.loadTestProductId, 2, model);

    // Item auxiliar adicionado e removido antes do checkout para cobrir DELETE /cart/items/:productId
    const tempProductId = ((__VU * 37 + __ITER * 13) % 4500) + 1;
    const addTemp = addCartItem(userToken, tempProductId, 1, model);
    const removeTemp = removeCartItem(userToken, tempProductId, model);

    journeySucceeded =
      journeySucceeded && addMain.ok && cartRead.ok && patchQty.ok && addTemp.ok && removeTemp.ok;
    thinkTime(0.8);
  });

  // 5. Checkout e acompanhamento de pedido (correlação orderId)
  group('05_checkout_and_orders', () => {
    const createdOrder = createOrder(userToken, model);
    const listedOrders = listOrders(userToken, {}, model);

    if (createdOrder.ok && createdOrder.orderId) {
      const orderDetail = getOrderById(userToken, createdOrder.orderId, model);
      const statusUpdate = updateOrderStatus(userToken, createdOrder.orderId, 'PAID', model);
      journeySucceeded = journeySucceeded && orderDetail.ok && statusUpdate.ok;
    } else {
      // Quando POST /orders sofre HTTP 503 sob carga (>10 req/s), o pedido não é concluído
      journeySucceeded = false;
    }

    // Limpeza garantida do carrinho (cobre DELETE /cart -> 204)
    const cleared = clearCart(userToken, model);
    journeySucceeded = journeySucceeded && listedOrders.ok && cleared.ok;
    thinkTime(0.5);
  });

  // 6. Ciclo administrativo de catálogo (a cada 3 iterações por VU, reutilizando adminToken do setup())
  if (__ITER % 3 === 0 && data.adminToken) {
    group('06_admin_catalog_crud', () => {
      const cat = createCategory(data.adminToken, generateUniqueCategory(), model);
      const createdCatId = cat.body?.id || data.categoryIds[0] || 1;

      const prod = createProduct(
        data.adminToken,
        generateUniqueProduct(createdCatId, 50),
        model
      );
      if (prod.ok && prod.body?.id) {
        const patched = updateProduct(
          data.adminToken,
          prod.body.id,
          { price: 499.9, stock: 75 },
          model
        );
        const deleted = deleteProduct(data.adminToken, prod.body.id, model);
        journeySucceeded = journeySucceeded && cat.ok && patched.ok && deleted.ok;
      } else {
        journeySucceeded = false;
      }
    });
  }

  businessFlowSuccessRate.add(journeySucceeded);
  completedShoppingJourneysTotal.add(1);
}

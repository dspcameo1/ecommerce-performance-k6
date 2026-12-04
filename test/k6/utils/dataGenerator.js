// Gera sufixos únicos combinando VU, iteração, contador local, timestamp e entropia
// para evitar erro 409 de e-mail duplicado em execuções paralelas.

let seq = 0;

function uniqueToken() {
  seq += 1;
  const vu = typeof __VU !== 'undefined' ? __VU : 0;
  const iter = typeof __ITER !== 'undefined' ? __ITER : 0;
  const entropy = Math.random().toString(36).slice(2, 10);
  return `vu${vu}_it${iter}_s${seq}_${Date.now()}_${entropy}`;
}

export function generateUniqueUser(prefix = 'perf_user') {
  const token = uniqueToken();
  return {
    name: `User ${token.slice(0, 18)}`,
    email: `${prefix}.${token}@k6test.local`,
    password: `Pass#${token.slice(-8)}`,
  };
}

export function generateUniqueProfileUpdate() {
  const token = uniqueToken();
  return {
    name: `Updated ${token.slice(0, 16)}`,
    email: `updated.${token}@k6test.local`,
  };
}

export function generateUniqueCategory() {
  const token = uniqueToken();
  return {
    name: `Cat-${token.slice(-14)}`,
  };
}

export function generateUniqueProduct(categoryId = 1, stock = 250) {
  const token = uniqueToken();
  return {
    name: `Product ${token.slice(-14)}`,
    description: `Produto criado no teste de carga (${token})`,
    categoryId,
    price: Number((99.9 + Math.random() * 1900).toFixed(2)),
    stock,
  };
}

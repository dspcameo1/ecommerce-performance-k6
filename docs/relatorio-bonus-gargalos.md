# Relatório de Evidências (Bônus) - Gargalos e Erros Encontrados no Teste de Carga

Documento técnico de evidências coletadas na execução do teste de performance com **Grafana k6** sobre a API `ecommerce_performance_lab_api` rodando localmente em `http://localhost:3000`.

- **Data/hora da execução**: `2026-12-07 13:18:46` (duração total: `1m35.8s`)
- **Comando executado**:
  ```powershell
  $env:K6_WEB_DASHBOARD="true"
  $env:K6_WEB_DASHBOARD_EXPORT="docs/k6-web-dashboard.html"
  k6 run test/k6/main.js
  ```
- **Volume gerado**: `6.273` requisições HTTP (`65,46 req/s` médio, pico de `115 iters/s`), `4.450` iterações completas, `0` iterações descartadas (`dropped_iterations = 0`), pico de `127 VUs` ativos.
- **SLO de referência**: latência máxima de **400 ms** (`p(95) < 400 ms`) e taxa de erro abaixo de **5%** (`< 1%` em rotas saudáveis).
- **Relatório HTML interativo da mesma execução**: [`docs/k6-web-dashboard.html`](./k6-web-dashboard.html)

---

## 1. Resumo Executivo dos Problemas Encontrados

Enquanto o conjunto de **rotas saudáveis** (`endpoint_group:healthy`, `2.941` requisições) manteve **0,00% de erros** e **`p(95) = 35,67 ms`** (`0,00%` de violações acima de 400 ms), **4 endpoints** falharam de forma clara nos critérios de performance e disponibilidade sob carga:

| # | Endpoint | Tipo de Problema | Métrica Real Observada | Critério Esperado (SLO) |
|---|---|---|---|---|
| 1 | `GET /products` | Lentidão gradual severa | `p(95) = 2.507,91 ms`, `avg = 1.543,21 ms` (**85,79%** > 400 ms) | `p(95) < 400 ms` |
| 2 | `GET /search/products` | Queda abrupta de latência | `p(95) = 2.013,19 ms`, `avg = 1.647,97 ms` (**81,65%** > 400 ms) | `p(95) < 400 ms` |
| 3 | `POST /orders` | Taxa crítica de erro `HTTP 503` | **91,00% de falha** (`658` erros `503` em `723` requisições) | Taxa de erro `< 5%` |
| 4 | `GET /orders` | Taxa elevada de erro `HTTP 503` | **49,79% de falha** (`360` erros `503` em `723` requisições) | Taxa de erro `< 5%` |

---

## 2. Evidências Visuais (Prints do k6 Web Dashboard)

### 2.1 Visão Geral (Overview)

No gráfico **HTTP Performance overview** e em **HTTP Request Duration** é possível acompanhar os dois cenários executados:
1. Entre `13:18:46` e `13:19:25`: cenário fechado (`6 VUs`), com `p(95)` baixo e um pico pontual próximo a `800 ms`.
2. A partir de `13:19:25`: cenário aberto (`ramping-arrival-rate` de `5` até `115 iters/s`), onde a curva de latência sobe abruptamente para o patamar de **`2,0 s`** (`GET /search/products`) e em seguida para **`2,5 s`** (`GET /products`), acompanhada pela subida contínua da curva de erros (`Request Failed`).

![Visão Geral do k6 Web Dashboard](./evidencias/01-dashboard-overview.png)

### 2.2 Timings e Taxa de Falhas

Nos gráficos de **Timings**, observa-se que `Request Waiting` (`http_req_waiting`) replica exatamente o perfil de `Request Duration`, enquanto `Request Sending` e `TLS handshaking` permanecem próximos de `0 ms`. Isso descarta gargalo de rede ou cliente e confirma que o atraso ocorre integralmente no processamento interno do servidor. Ao lado, `Request Failed Rate` cresce progressivamente acima de `20%` no consolidado global conforme o `Request Rate` sobe.

![Timings e Request Failed Rate no k6 Web Dashboard](./evidencias/02-dashboard-timings.png)

### 2.3 Sumário Consolidado de Métricas (Summary)

A tabela de **Trends**, **Counters** e **Rates** do dashboard evidencia o contraste direto entre as rotas problemáticas e as rotas saudáveis (`healthy_endpoint_duration`: `avg = 7 ms`, `p(95) = 35 ms`, `healthy_slo_400ms_violation_rate = 0.0%`):

![Sumário de Métricas no k6 Web Dashboard](./evidencias/03-dashboard-summary.png)

---

## 3. Evidência do Terminal k6 (Thresholds e Métricas)

Trecho real do resumo impresso pelo k6 na execução que gerou o dashboard acima:

```text
  █ THRESHOLDS

    checks{endpoint_group:healthy}
    ✓ 'rate>0.99' rate=100.00%

    dropped_iterations
    ✓ 'count<10' count=0

    endpoint_get_products_duration
    ✗ 'p(95)<400' p(95)=2.5s

    endpoint_get_search_products_duration
    ✗ 'p(95)<400' p(95)=2.01s

    get_orders_error_rate
    ✗ 'rate<0.05' rate=49.79%

    healthy_endpoint_duration
    ✓ 'p(95)<400' p(95)=35.66ms

    healthy_slo_400ms_violation_rate
    ✓ 'rate<0.05' rate=0.00%

    http_req_duration{endpoint_group:healthy}
    ✓ 'p(95)<400' p(95)=35.66ms
    ✓ 'p(99)<600' p(99)=94.07ms

    http_req_duration{endpoint:GET /products}
    ✗ 'p(95)<400' p(95)=2.5s

    http_req_duration{endpoint:GET /search/products}
    ✗ 'p(95)<400' p(95)=2.01s

    http_req_failed{endpoint_group:healthy}
    ✓ 'rate<0.01' rate=0.00%

    http_req_failed{endpoint:GET /orders}
    ✗ 'rate<0.05' rate=49.79%

    http_req_failed{endpoint:POST /orders}
    ✗ 'rate<0.05' rate=91.00%

    post_orders_error_rate
    ✗ 'rate<0.05' rate=91.00%
```

---

## 4. Detalhamento Técnico por Endpoint Problemático

### 4.1 Endpoint 1: `GET /products`

- **Problema identificado**: latência muito acima do SLO de `400 ms` sob carga moderada/alta, chegando a `2,5 s`.
- **Request realizada no teste**:
  ```http
  GET /products?category=Electronics&minPrice=40&maxPrice=5000&page=1&limit=10 HTTP/1.1
  Host: localhost:3000
  Content-Type: application/json
  Accept: application/json
  ```
- **Exemplo de resposta HTTP recebida (`200 OK`, porém com tempo de resposta até `2.544 ms`)**:
  ```json
  {
    "items": [
      {
        "id": 1,
        "name": "Notebook Pro 15 1",
        "description": "Produto de qualidade da categoria Electronics",
        "categoryId": 1,
        "price": 49.9,
        "stock": 20,
        "createdAt": "2026-12-07T16:18:38.494Z"
      }
    ],
    "page": 1,
    "limit": 10,
    "total": 100,
    "totalPages": 10
  }
  ```
- **Trecho do código-fonte do teste (`test/k6/services/productsService.js`)**:
  ```js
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
  ```
- **Métricas reais coletadas (`943` requisições)**:

  | Avg | Med | p(90) | p(95) | p(99) | Max | Violações > 400 ms | Erros HTTP |
  |---:|---:|---:|---:|---:|---:|---:|---:|
  | `1.543,21 ms` | `823,60 ms` | `2.506,60 ms` | **`2.507,91 ms`** | `2.519,88 ms` | `2.544,72 ms` | **85,79% (`809/943`)** | `0,00%` (`943x 200`) |

- **Diagnóstico (código da API)**: em `src/app.js` (linha 39), a rota chama `await applyProfile('gradual-latency')`. Em `src/utils/performance.js` (linha 5), o atraso aumenta por faixa de RPS global monitorado em janela de 1 segundo (`src/services/requestRateMonitor.js`): `50 ms` (`<=30 req/s`), `200 ms` (`<=60 req/s`), **`800 ms`** (`<=100 req/s`, refletido na mediana de `823,60 ms`) e **`2.500 ms`** (`>100 req/s`, refletido no `p(90)/p(95)` de `2,50 s`). Além disso, `filterProducts()` percorre linearmente os 5.000 produtos em memória.

---

### 4.2 Endpoint 2: `GET /search/products`

- **Problema identificado**: salto abrupto de latência (*latency cliff*) para `2,0 s` acima de `60 req/s`, excedendo em 5x o SLO de `400 ms`.
- **Request realizada no teste**:
  ```http
  GET /search/products?q=Notebook&category=Electronics&minPrice=40&maxPrice=5000&page=1&limit=10 HTTP/1.1
  Host: localhost:3000
  Content-Type: application/json
  Accept: application/json
  ```
- **Trecho do código-fonte do teste (`test/k6/services/productsService.js`)**:
  ```js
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
  ```
- **Métricas reais coletadas (`943` requisições)**:

  | Avg | Med | p(90) | p(95) | p(99) | Max | Violações > 400 ms | Erros HTTP |
  |---:|---:|---:|---:|---:|---:|---:|---:|
  | `1.647,97 ms` | `2.002,64 ms` | `2.009,50 ms` | **`2.013,19 ms`** | `2.024,55 ms` | `2.042,01 ms` | **81,65% (`770/943`)** | `0,00%` (`943x 200`) |

- **Diagnóstico (código da API)**: em `src/app.js` (linha 45), a rota chama `await applyProfile('abrupt-latency')`. Em `src/utils/performance.js` (linha 6), responde em `50 ms` até `60 req/s` e salta abruptamente para **`2.000 ms`** assim que o RPS global ultrapassa `60 req/s` — comportamento visível tanto no gráfico `Request Duration` quanto na mediana (`2.002,64 ms`) e no `p(95)` (`2.013,19 ms`).

---

### 4.3 Endpoint 3: `POST /orders`

- **Problema identificado**: indisponibilidade crítica (`HTTP 503 Service Unavailable`) em **91,00%** das tentativas de fechamento de pedido.
- **Request realizada no teste** (com item previamente inserido no carrinho isolado do VU via `POST /cart/items`):
  ```http
  POST /orders HTTP/1.1
  Host: localhost:3000
  Authorization: Bearer <JWT_DO_USUARIO>
  Content-Type: application/json
  Accept: application/json
  ```
- **Resposta retornada sob carga (`HTTP 503`)**:
  ```json
  {
    "error": "Falha temporária ao processar a solicitação"
  }
  ```
- **Trecho do código-fonte do teste (`test/k6/services/ordersService.js`)**:
  ```js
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
  ```
- **Métricas reais coletadas (`723` requisições)**:

  | Avg | Med | p(90) | p(95) | Max | HTTP 201 (OK) | HTTP 503 (Erro) | Taxa de Erro |
  |---:|---:|---:|---:|---:|---:|---:|---:|
  | `60,34 ms` | `55,47 ms` | `72,52 ms` | `82,16 ms` | `201,57 ms` | `65` | **`658`** | **91,00%** |

- **Diagnóstico (código da API)**: em `src/app.js` (linha 51), a rota chama `await applyProfile('abrupt-errors')` antes de validar carrinho e estoque. Em `src/utils/performance.js` (linhas 8 e 10), assim que o tráfego global passa de **`10 req/s`**, a chance de lançar erro `503` salta de `0%` para **`90%`**. Esse comportamento derrubou a conclusão ponta a ponta da jornada de compra no cenário fechado (`business_flow_success_rate = 6,34%`, apenas `4` de `63` jornadas concluídas sem erro no checkout).

---

### 4.4 Endpoint 4: `GET /orders`

- **Problema identificado**: taxa elevada de falhas `HTTP 503` que cresce progressivamente com o aumento de carga, chegando a **49,79%** no consolidado da execução.
- **Request realizada no teste**:
  ```http
  GET /orders HTTP/1.1
  Host: localhost:3000
  Authorization: Bearer <JWT_DO_USUARIO>
  Content-Type: application/json
  Accept: application/json
  ```
- **Resposta retornada sob carga (`HTTP 503`)**:
  ```json
  {
    "error": "Falha temporária ao processar a solicitação"
  }
  ```
- **Trecho do código-fonte do teste (`test/k6/services/ordersService.js`)**:
  ```js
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
  ```
- **Métricas reais coletadas (`723` requisições)**:

  | Avg | Med | p(90) | p(95) | Max | HTTP 200 (OK) | HTTP 503 (Erro) | Taxa de Erro |
  |---:|---:|---:|---:|---:|---:|---:|---:|
  | `55,96 ms` | `54,42 ms` | `61,65 ms` | `65,02 ms` | `89,87 ms` | `363` | **`360`** | **49,79%** |

- **Diagnóstico (código da API)**: em `src/app.js` (linha 52), a rota chama `await applyProfile('gradual-errors')`. Em `src/utils/performance.js` (linhas 7 e 10), a probabilidade de erro `503` sobe gradualmente por faixa de RPS: `0%` (`<=30 req/s`), `15%` (`<=60 req/s`), `30%` (`<=100 req/s`) e **`80%`** (`>100 req/s`).

---

## 5. Comparativo com Rotas Saudáveis (Controle)

Para comprovar que os problemas acima são específicos dos 4 endpoints identificados — e não limitação da máquina de teste ou saturação do gerador k6 —, o mesmo teste executou `2.941` requisições nas demais rotas da API sob a mesma rampa de carga:

| Grupo / Endpoint Saudável | Requisições | Avg | p(95) | Max | Erros |
|---|---:|---:|---:|---:|---:|
| **Consolidado (`endpoint_group:healthy`)** | **2.941** | **7,26 ms** | **35,67 ms** | **318,08 ms** | **0,00%** |
| `POST /auth/register` *(custo CPU `bcryptjs` rounds=8)* | 127 | 52,79 ms | 193,85 ms | 318,08 ms | 0,00% |
| `POST /auth/login` | 223 | 29,30 ms | 72,59 ms | 195,60 ms | 0,00% |
| `GET /status` | 328 | 5,20 ms | 28,94 ms | 141,19 ms | 0,00% |
| Operações de carrinho (`/cart*`) | 762 | 4,87 ms | 27,66 ms | 126,50 ms | 0,00% |
| `GET /auth/me` | 149 | 2,61 ms | 5,91 ms | 61,39 ms | 0,00% |
| CRUD Admin Produtos (`POST`/`PATCH`/`DELETE /products*`) | 71 | 2,87 ms | 4,63 ms | 29,77 ms | 0,00% |
| Perfil (`GET`/`PATCH /users/me`) | 212 | 2,08 ms | 2,77 ms | 34,09 ms | 0,00% |
| Categorias (`/categories*`) | 414 | 2,21 ms | 2,48 ms | 109,56 ms | 0,00% |
| `GET /orders/:id` e `PATCH /orders/:id/status` | 8 | 1,68 ms | 2,35 ms | 2,47 ms | 0,00% |
| `GET /products/:id` | 326 | 1,27 ms | 1,79 ms | 44,76 ms | 0,00% |
| `GET /products/:id/stock` | 321 | 1,02 ms | 1,63 ms | 2,82 ms | 0,00% |

---

## 6. Como Reproduzir as Evidências

1. Subir a API `ecommerce_performance_lab_api` (`npm start` na porta `3000`).
2. Executar a bateria padrão exportando o Web Dashboard:
   - **PowerShell (Windows)**:
     ```powershell
     $env:K6_WEB_DASHBOARD="true"
     $env:K6_WEB_DASHBOARD_EXPORT="docs/k6-web-dashboard.html"
     k6 run test/k6/main.js
     ```
   - **Bash (Linux/macOS)**:
     ```bash
     K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT=docs/k6-web-dashboard.html k6 run test/k6/main.js
     ```
3. Abrir o arquivo gerado `docs/k6-web-dashboard.html` no navegador e conferir os thresholds impressos no terminal.

# Testes de Performance com k6 - E-commerce Performance Lab API

Suíte de testes de performance em **Grafana k6** voltada para a API [`ecommerce_performance_lab_api`](https://github.com/tiagotaq/ecommerce_performance_lab_api), cobrindo o fluxo completo de e-commerce, os 13 conceitos solicitados na disciplina e a investigação de gargalos frente ao SLO de **400 ms**.

---

## 1. Visão Geral e Estrutura

Os scripts ficam em `test/k6/` separados por responsabilidade (configuração, massa de dados, utilitários, serviços por domínio e cenários). A execução padrão combina dois cenários no mesmo teste (`test/k6/main.js`):

- **`closed_shopping_journey` (Modelo Fechado - `ramping-vus`)**: percorre a jornada completa de compra (status, categorias, cadastro de usuário, login JWT, perfil, catálogo, busca, carrinho, checkout, consulta/status do pedido e CRUD admin) usando *Think Time* entre as etapas.
- **`open_load_probe` (Modelo Aberto - `ramping-arrival-rate`)**: inicia em `36s` (após o término do cenário fechado) e sobe a taxa de chegada de `5` até `115 iterações/s` para pressionar a API acima dos patamares de `10`, `30`, `60` e `100 req/s`, comparando rotas saudáveis e rotas degradadas sob o mesmo volume de tráfego.

```text
.
├── .gitignore
├── README.md
└── test/
    └── k6/
        ├── main.js                          # Entrada principal (options, scenarios, thresholds, setup e teardown)
        ├── config/
        │   ├── env.js                       # Leitura de __ENV com defaults e perfis smoke/default/stress
        │   └── thresholds.js                # Critérios de SLO (400 ms) e taxa de erro por grupo/endpoint
        ├── data/
        │   ├── dataLoader.js                # SharedArray carregado no init context
        │   ├── searchQueries.json           # Massa de filtros de catálogo e busca
        │   └── seededUsers.json             # Contas cliente1..cliente99 criadas pelo seed da API
        ├── utils/
        │   ├── dataGenerator.js             # Geração de dados únicos (evita HTTP 409)
        │   ├── helpers.js                   # Think time, headers, tags, parse JSON e query string
        │   └── metrics.js                   # Métricas customizadas (Trend, Rate e Counter)
        ├── services/
        │   ├── healthService.js             # GET /status
        │   ├── authService.js               # POST /auth/register, POST /auth/login, GET /auth/me
        │   ├── usersService.js              # GET /users/me, PATCH /users/me
        │   ├── categoriesService.js         # GET /categories, GET /categories/:id, POST /categories
        │   ├── productsService.js           # CRUD /products, /products/:id/stock e /search/products
        │   ├── cartService.js               # GET/DELETE /cart e CRUD de /cart/items
        │   └── ordersService.js             # POST/GET /orders, GET /orders/:id e PATCH /orders/:id/status
        └── scenarios/
            ├── closedShoppingJourney.js     # Fluxo E2E do Modelo Fechado
            └── openLoadProbe.js             # Mix de requisições do Modelo Aberto
```

---

## 2. Como Executar

### Pré-requisitos

- **Node.js 18+** e **npm** (para rodar a API localmente)
- **Git**
- **Grafana k6** instalado localmente (ou via Docker com a imagem `grafana/k6`)

### 1. Subir a API alvo localmente

Clone a API em uma pasta separada deste repositório (para manter o projeto de testes limpo):

```bash
git clone https://github.com/tiagotaq/ecommerce_performance_lab_api.git
cd ecommerce_performance_lab_api
npm install
npm start
```

> No PowerShell do Windows, se houver bloqueio de script no `npm.ps1`, use `npm.cmd install` e `node src/server.js`.

Para confirmar que a API subiu em `http://localhost:3000`:

```bash
curl http://localhost:3000/status
```

### 2. Rodar os testes k6

Na raiz deste repositório:

```bash
# Execução padrão (perfil default, ~1m36s)
k6 run test/k6/main.js
```

> **Sobre o resultado dos thresholds**: na execução padrão (`STRICT_SLO=true`), todos os thresholds das rotas saudáveis (`endpoint_group:healthy`, `checks{endpoint_group:healthy}`, `dropped_iterations`) passam, enquanto os thresholds dos 4 endpoints com degradação proposital (`GET /products`, `GET /search/products`, `POST /orders` e `GET /orders`) falham como esperado, fazendo o k6 encerrar com código `99`.

Para sobrescrever variáveis de ambiente via `-e`:

```bash
# Exemplo alterando BASE_URL, perfil e Think Time
k6 run -e BASE_URL=http://localhost:3000 -e LOAD_PROFILE=default -e THINK_TIME=0.8 test/k6/main.js

# Execução rápida (smoke) validando apenas os endpoints saudáveis (exit code 0)
k6 run -e BASE_URL=http://localhost:3000 -e LOAD_PROFILE=smoke -e THINK_TIME=0.8 -e STRICT_SLO=false test/k6/main.js

# Perfil de carga mais pesada
k6 run -e LOAD_PROFILE=stress test/k6/main.js
```

### Variáveis de ambiente (`__ENV`)

| Variável | Padrão | Uso |
|---|---|---|
| `BASE_URL` | `http://localhost:3000` | Endereço da API alvo |
| `LOAD_PROFILE` | `default` | Perfil de estágios (`smoke`, `default` ou `stress`) |
| `THINK_TIME` | `0.5` | Pausa base em segundos para `sleep()` (variação de ±20%) |
| `STRICT_SLO` | `true` | Quando `false`, avalia thresholds apenas nos endpoints saudáveis e `dropped_iterations` |
| `SLO_LATENCY_MS` | `400` | Limite de latência do SLO em milissegundos |
| `ADMIN_EMAIL` | `admin@ecommerce.local` | E-mail usado no login do `setup()` |
| `ADMIN_PASSWORD` | `123456` | Senha usada no login do `setup()` |

---

## 3. Mapeamento dos 13 Conceitos

| # | Conceito | Arquivo(s) | Função / Trecho | Como foi aplicado |
|---|---|---|---|---|
| 1 | **Ramp-up e Ramp-down (`stages`)** | `test/k6/config/env.js`<br>`test/k6/main.js` | `LOAD_PROFILES` / `getLoadProfile()` (`env.js`);<br>`options.scenarios.closed_shopping_journey.stages` e `options.scenarios.open_load_probe.stages` (`main.js`) | Configura subida gradual, sustentação e descida de carga nos dois cenários. No perfil `default`, o cenário fechado vai de `1` a `6 VUs` (`8s`), mantém `18s` e reduz para `0` (`6s`); o aberto sobe `5 -> 40 -> 85 -> 115 iters/s`, sustenta `10s` e desce a `0` (`10s`). |
| 2 | **Think Time (`sleep`)** | `test/k6/utils/helpers.js`<br>`test/k6/scenarios/closedShoppingJourney.js` | `thinkTime(multiplier)` (`helpers.js`);<br>chamadas em `runClosedShoppingJourney(data)` (`closedShoppingJourney.js`) | Pausa entre etapas da jornada de compra usando `sleep()` baseado em `ENV.THINK_TIME`, com pequena variação aleatória (±20%) para simular navegação real. |
| 3 | **Checks (`check`)** | `test/k6/services/healthService.js`<br>`test/k6/services/authService.js`<br>`test/k6/services/usersService.js`<br>`test/k6/services/categoriesService.js`<br>`test/k6/services/productsService.js`<br>`test/k6/services/cartService.js`<br>`test/k6/services/ordersService.js` | `check(res, { ... }, params.tags)` em todas as funções de serviço (`getStatus`, `registerUser`, `loginUser`, `getAuthMe`, `getUserMe`, `updateUserMe`, `listCategories`, `getCategoryById`, `createCategory`, `listProducts`, `searchProducts`, `getProductById`, `getProductStock`, `createProduct`, `updateProduct`, `deleteProduct`, `getCart`, `addCartItem`, `updateCartItem`, `removeCartItem`, `clearCart`, `createOrder`, `listOrders`, `getOrderById`, `updateOrderStatus`) | Valida status HTTP (`200`, `201`, `204`) e campos esperados no JSON de resposta (token JWT, IDs, arrays paginados, estoque e status do pedido). As tags passadas no 3º parâmetro permitem acompanhar `checks{endpoint_group:healthy}` separadamente. |
| 4 | **Thresholds (`thresholds`)** | `test/k6/config/thresholds.js`<br>`test/k6/main.js` | `buildThresholds()` (`thresholds.js`);<br>`options.thresholds` (`main.js`) | Define o SLO de `p(95) < 400 ms` e taxa de erro, separando por tags (`endpoint_group:healthy` vs cada rota degradada) e pelas métricas customizadas. |
| 5 | **Geração dinâmica de dados únicos** | `test/k6/utils/dataGenerator.js`<br>`test/k6/scenarios/closedShoppingJourney.js`<br>`test/k6/scenarios/openLoadProbe.js`<br>`test/k6/main.js` | `uniqueToken()`, `generateUniqueUser()`, `generateUniqueProfileUpdate()`, `generateUniqueCategory()`, `generateUniqueProduct()` (`dataGenerator.js`) | Combina `__VU`, `__ITER`, contador sequencial local (`seq`), `Date.now()` e string aleatória para evitar colisão de e-mails únicos em `POST /auth/register` e `PATCH /users/me` (0 erros 409 em 130 cadastros). |
| 6 | **Reaproveitamento de dados (Correlação)** | `test/k6/scenarios/closedShoppingJourney.js`<br>`test/k6/scenarios/openLoadProbe.js`<br>`test/k6/main.js` | `runClosedShoppingJourney(data)` (`closedShoppingJourney.js`);<br>`ensureVuCheckoutToken()` (`openLoadProbe.js`);<br>`setup()` (`main.js`) | Reutiliza dados entre chamadas: e-mail/senha do cadastro no login; `token` JWT no header `Authorization: Bearer` das rotas protegidas; `items[0].id` de `GET /products` em `/products/:id` e `/stock`; `orderId` de `POST /orders` em `GET /orders/:id` e `PATCH /orders/:id/status`; IDs de categoria e produto no CRUD admin. |
| 7 | **Variáveis de ambiente (`__ENV`)** | `test/k6/config/env.js`<br>`test/k6/config/thresholds.js`<br>`test/k6/utils/helpers.js`<br>`test/k6/utils/metrics.js` | Objeto `ENV`, `parseNumber()` e `parseBool()` (`env.js`) | Lê `BASE_URL`, `LOAD_PROFILE`, `THINK_TIME`, `STRICT_SLO`, `SLO_LATENCY_MS`, `ADMIN_EMAIL` e `ADMIN_PASSWORD` de `__ENV`, mantendo defaults funcionais para execução sem flags. |
| 8 | **Data-Driven Test com `SharedArray`** | `test/k6/data/dataLoader.js`<br>`test/k6/data/searchQueries.json`<br>`test/k6/data/seededUsers.json`<br>`test/k6/scenarios/closedShoppingJourney.js`<br>`test/k6/scenarios/openLoadProbe.js` | `searchQueries = new SharedArray(...)` e `seededUsers = new SharedArray(...)` (`dataLoader.js`) | Carrega dois arquivos JSON externos no init context via `SharedArray` (`k6/data`), compartilhando a massa em memória somente-leitura entre todos os VUs (filtros de busca e contas seed para o Modelo Aberto). |
| 9 | **Uso da função `setup()`** | `test/k6/main.js` | `export function setup()` e `export function teardown(data)` (`main.js`) | Roda uma vez antes dos cenários: checa `/status`, faz login do admin, busca `categoryIds` e cria um produto auxiliar com `stock: 1000000` (evitando erro 409 por falta de estoque durante o checkout sob carga). O `teardown()` remove esse produto ao final. |
| 10 | **Métricas customizadas (`k6/metrics`)** | `test/k6/utils/metrics.js`<br>`test/k6/services/*.js`<br>`test/k6/scenarios/*.js` | `Trend` (`healthyEndpointDuration`, `getProductsDuration`, `getSearchProductsDuration`, `postOrdersDuration`, `getOrdersDuration`, etc.);<br>`Rate` (`globalSloViolationRate`, `healthySloViolationRate`, `getProductsSloViolationRate`, `getSearchProductsSloViolationRate`, `postOrdersErrorRate`, `getOrdersErrorRate`, `businessFlowSuccessRate`);<br>`Counter` (`usersRegisteredTotal`, `completedShoppingJourneysTotal`, `openModelIterationsTotal`, `ordersCreatedTotal`, `ordersPost503Total`, `ordersGet200Total`, `ordersGet503Total`);<br>`recordResponseMetrics()` (`metrics.js`) | Acompanha latência individual por rota (`Trend`), percentual de violações do SLO de 400 ms e de erros (`Rate`) e volume de operações/respostas 200, 201 e 503 (`Counter`). |
| 11 | **Modelo Fechado (Closed Model)** | `test/k6/main.js`<br>`test/k6/scenarios/closedShoppingJourney.js`<br>`test/k6/config/env.js` | `options.scenarios.closed_shopping_journey` (`executor: 'ramping-vus'`, `exec: 'closedShoppingScenario'`) em `main.js` e `runClosedShoppingJourney(data)` | Baseado em quantidade de VUs simultâneos (até 6 VUs). Cada VU aguarda a resposta e o `thinkTime` antes de iniciar a próxima chamada, vinculando o throughput ao tempo de resposta da API. |
| 12 | **Modelo Aberto (Open Model)** | `test/k6/main.js`<br>`test/k6/scenarios/openLoadProbe.js`<br>`test/k6/config/env.js` | `options.scenarios.open_load_probe` (`executor: 'ramping-arrival-rate'`, `timeUnit: '1s'`, `preAllocatedVUs: 160`, `maxVUs: 260`, `exec: 'openLoadScenario'`) em `main.js` e `runOpenLoadProbe(data)` | Baseado em taxa de chegada (até `115 iters/s`), independente da latência da API. Mesmo com respostas de `2s–2,5s`, o k6 mantém o ritmo de requisições usando o pool de VUs pré-alocados (pico de 126 VUs e `0 dropped_iterations`). |
| 13 | **Modularização de testes** | `test/k6/main.js`<br>`test/k6/config/*`<br>`test/k6/data/*`<br>`test/k6/utils/*`<br>`test/k6/services/*`<br>`test/k6/scenarios/*` | Separação em `config/`, `data/`, `utils/`, `services/`, `scenarios/` e `main.js` | Facilita manutenção e reaproveitamento dos mesmos serviços HTTP nos dois modelos de carga. |

### Modelo Fechado vs. Modelo Aberto na prática

- No **Modelo Fechado (`ramping-vus`)**, o número de usuários concorrentes é limitado (no caso, 6 VUs com `sleep`). Se alguma rota ficar lenta, os VUs ficam ocupados esperando e a taxa de requisições por segundo cai junto (efeito de *coordinated omission*). É ótimo para testar fluxos completos com estado e correlação, mas não consegue empurrar a taxa global da API acima de certos patamares de RPS.
- No **Modelo Aberto (`ramping-arrival-rate`)**, definimos diretamente quantas iterações entram por segundo (até `115 iters/s`). Pela relação de Little (`VUs ativos ≈ taxa * tempo médio`), quando `GET /products` sobe para `2,5 s` e `GET /search/products` sobe para `2 s`, o k6 absorve a fila usando até 126 VUs simultâneos sem reduzir a taxa de chegada. Como a API monitora o RPS global em janela deslizante de 1 segundo (`src/services/requestRateMonitor.js`), o Modelo Aberto permite atravessar todas as faixas (`>10`, `>30`, `>60` e `>100 req/s`) de forma controlada.

---

## 4. Bônus - Endpoints Problemáticos e Violação de SLO (400 ms)

A bateria padrão (`k6 run test/k6/main.js`, duração `1m35.8s`, **6.320 requisições HTTP**, **4.452 iterações** e **0 `dropped_iterations`**) identificou **4 endpoints** que violam o SLO de 400 ms ou apresentam taxa elevada de erros `HTTP 503`.

### 4.1 Comparativo de Resultados por Endpoint

| Endpoint / Grupo | Métrica | Avg | Med | p(90) | p(95) | Max | Erros | Status Codes | Resultado vs SLO |
|---|---|---:|---:|---:|---:|---:|---:|---|---|
| **`GET /products`** | `endpoint_get_products_duration` | 1.651,75 ms | 2.501,70 ms | 2.507,59 ms | **2.509,85 ms** | 2.551,23 ms | 0,00% (0/945) | `200` (945) | **Falha SLO latência** (86,03% > 400 ms) |
| **`GET /search/products`** | `endpoint_get_search_products_duration` | 1.663,54 ms | 2.002,81 ms | 2.009,73 ms | **2.012,89 ms** | 2.055,47 ms | 0,00% (0/945) | `200` (945) | **Falha SLO latência** (82,43% > 400 ms) |
| **`POST /orders`** | `endpoint_post_orders_duration` / `post_orders_error_rate` | 61,69 ms | 55,70 ms | 74,25 ms | 91,65 ms | 282,09 ms | **91,03% (660/725)** | `201` (65), `503` (660) | **Falha SLO erros** |
| **`GET /orders`** | `endpoint_get_orders_duration` / `get_orders_error_rate` | 56,39 ms | 54,43 ms | 62,13 ms | 66,91 ms | 88,13 ms | **49,65% (360/725)** | `200` (365), `503` (360) | **Falha SLO erros** |
| **Consolidado Saudáveis (`endpoint_group:healthy`)** | `healthy_endpoint_duration` | 10,80 ms | 1,23 ms | 28,08 ms | **52,51 ms** | 432,33 ms | **0,00% (0/2.980)** | `200`/`201`/`204` | **OK** (0,06% > 400 ms) |
| `POST /auth/register` | `endpoint_post_auth_register_duration` | 74,79 ms | 31,21 ms | 184,43 ms | 296,62 ms | 432,33 ms | 0,00% (0/130) | `201` (130) | OK em p(95); p(99)=402,50 ms (`bcryptjs`) |
| `POST /auth/login` | `endpoint_post_auth_login_duration` | 40,83 ms | 26,45 ms | 100,83 ms | 174,47 ms | 258,04 ms | 0,00% (0/226) | `200` (226) | OK |
| `GET /status` | `endpoint_get_status_duration` | 8,70 ms | 0,92 ms | 20,75 ms | 39,43 ms | 182,34 ms | 0,00% (0/330) | `200` (330) | OK |
| Carrinho (`/cart*`) | `endpoint_cart_operations_duration` | 6,93 ms | 1,45 ms | 8,82 ms | 33,29 ms | 182,34 ms | 0,00% (0/773) | `200`/`201`/`204` | OK |
| `GET /auth/me` | `endpoint_get_auth_me_duration` | 3,95 ms | 1,23 ms | 2,76 ms | 24,81 ms | 87,26 ms | 0,00% (0/151) | `200` (151) | OK |
| Categorias (`/categories*`) | `endpoint_categories_duration` | 4,82 ms | 0,88 ms | 1,85 ms | 16,95 ms | 153,35 ms | 0,00% (0/419) | `200`/`201` | OK |
| CRUD Admin Produtos (`POST`/`PATCH`/`DELETE /products*`) | `endpoint_admin_product_crud_duration` | 3,01 ms | 1,79 ms | 3,27 ms | 4,26 ms | 31,52 ms | 0,00% (0/74) | `200`/`201`/`204` | OK |
| Perfil (`GET`/`PATCH /users/me`) | `endpoint_users_me_duration` | 2,61 ms | 1,29 ms | 2,40 ms | 3,97 ms | 48,60 ms | 0,00% (0/216) | `200` (216) | OK |
| `GET /products/:id` | `endpoint_get_product_detail_duration` | 3,06 ms | 1,06 ms | 1,72 ms | 2,79 ms | 96,79 ms | 0,00% (0/328) | `200` (328) | OK |
| `GET /products/:id/stock` | `endpoint_get_product_stock_duration` | 1,82 ms | 1,06 ms | 1,72 ms | 2,66 ms | 55,72 ms | 0,00% (0/323) | `200` (323) | OK |
| `GET /orders/:id` e `PATCH /orders/:id/status` | `endpoint_order_detail_status_duration` | 1,43 ms | 1,43 ms | 1,69 ms | 1,85 ms | 2,01 ms | 0,00% (0/10) | `200` (10) | OK |

### 4.2 Trecho do Output do k6 (`k6 run test/k6/main.js`)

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
    ✗ 'rate<0.05' rate=49.65%

    healthy_endpoint_duration
    ✓ 'p(95)<400' p(95)=52.5ms

    healthy_slo_400ms_violation_rate
    ✓ 'rate<0.05' rate=0.06%

    http_req_duration{endpoint_group:healthy}
    ✓ 'p(95)<400' p(95)=52.5ms
    ✓ 'p(99)<600' p(99)=163.34ms

    http_req_duration{endpoint:GET /products}
    ✗ 'p(95)<400' p(95)=2.5s

    http_req_duration{endpoint:GET /search/products}
    ✗ 'p(95)<400' p(95)=2.01s

    http_req_failed{endpoint_group:healthy}
    ✓ 'rate<0.01' rate=0.00%

    http_req_failed{endpoint:GET /orders}
    ✗ 'rate<0.05' rate=49.65%

    http_req_failed{endpoint:POST /orders}
    ✗ 'rate<0.05' rate=91.03%

    post_orders_error_rate
    ✗ 'rate<0.05' rate=91.03%

  █ TOTAL RESULTS

    CUSTOM
    endpoint_get_orders_duration.............: avg=56.39ms  min=50.05ms  med=54.42ms max=88.13ms  p(90)=62.12ms  p(95)=66.91ms  p(99)=81.93ms
    endpoint_get_products_duration...........: avg=1.65s    min=51.27ms  med=2.5s    max=2.55s    p(90)=2.5s     p(95)=2.5s     p(99)=2.52s
    endpoint_get_search_products_duration....: avg=1.66s    min=50.51ms  med=2s      max=2.05s    p(90)=2s       p(95)=2.01s    p(99)=2.03s
    endpoint_post_orders_duration............: avg=61.68ms  min=50.2ms   med=55.7ms  max=282.08ms p(90)=74.24ms  p(95)=91.64ms  p(99)=151.35ms
    get_orders_error_rate....................: 49.65% 360 out of 725
    get_products_slo_violation_rate..........: 86.03% 813 out of 945
    get_search_products_slo_violation_rate...: 82.43% 779 out of 945
    healthy_endpoint_duration................: avg=10.79ms  min=0s       med=1.23ms  max=432.32ms p(90)=28.08ms  p(95)=52.5ms   p(99)=163.34ms
    healthy_slo_400ms_violation_rate.........: 0.06%  2 out of 2980
    orders_created_total.....................: 65     0.678471/s
    orders_get_200_total.....................: 365    3.809878/s
    orders_get_503_total.....................: 360    3.757688/s
    orders_post_503_total....................: 660    6.889095/s
    post_orders_error_rate...................: 91.03% 660 out of 725

    HTTP
    http_req_failed..........................: 16.13% 1020 out of 6320
      { endpoint_group:healthy }.............: 0.00%  0 out of 2980
      { endpoint:GET /orders }...............: 49.65% 360 out of 725
      { endpoint:POST /orders }..............: 91.03% 660 out of 725
    http_reqs................................: 6320   65.968305/s

    EXECUTION
    dropped_iterations.......................: 0      0/s
    iterations...............................: 4452   46.470078/s
    vus......................................: 0      min=0            max=126
```

### 4.3 Diagnóstico de Causa Raiz (Código-fonte da API)

A API registra todas as requisições no middleware `src/middlewares/requestRate.js` via `src/services/requestRateMonitor.js` (`getRequestsPerSecond()`, janela deslizante de 1 segundo). Quatro handlers em `src/app.js` aplicam os perfis de `src/utils/performance.js` (`applyProfile`):

1. **`GET /products` - Latência gradual acima de 400 ms**
   - **Métricas**: `avg=1.651,75 ms`, `med=2.501,70 ms`, `p(90)=2.507,59 ms`, `p(95)=2.509,85 ms`, `max=2.551,23 ms`, `0%` de erro (`945x 200`), com `86,03%` (813/945) acima de 400 ms.
   - **Causa raiz**: `src/app.js` (linha 39) chama `applyProfile('gradual-latency')`. Em `src/utils/performance.js` (linha 5), o delay sobe por faixas de RPS global: `50 ms` (`<=30 req/s`), `200 ms` (`<=60 req/s`), `800 ms` (`<=100 req/s`) e `2.500 ms` (`>100 req/s`). Além disso, `filterProducts()` faz filtragem linear sobre os 5.000 produtos em memória.

2. **`GET /search/products` - Queda abrupta de latência (> 400 ms)**
   - **Métricas**: `avg=1.663,54 ms`, `med=2.002,81 ms`, `p(90)=2.009,73 ms`, `p(95)=2.012,89 ms`, `max=2.055,47 ms`, `0%` de erro (`945x 200`), com `82,43%` (779/945) acima de 400 ms.
   - **Causa raiz**: `src/app.js` (linha 45) chama `applyProfile('abrupt-latency')`. Em `src/utils/performance.js` (linha 6), o tempo fica em `50 ms` até `60 req/s` e salta direto para `2.000 ms` acima de `60 req/s`. Também executa busca textual linear em `filterProducts()`.

3. **`POST /orders` - Erros HTTP 503 abruptos**
   - **Métricas**: `avg=61,69 ms`, `p(95)=91,65 ms`, **erro de `91,03%`** (`660x HTTP 503` contra apenas `65x HTTP 201`).
   - **Causa raiz**: `src/app.js` (linha 51) chama `applyProfile('abrupt-errors')` antes de processar o carrinho. Em `src/utils/performance.js` (linhas 8 e 10), ao passar de `10 req/s` globais, a chance de retornar `HTTP 503 ("Falha temporária ao processar a solicitação")` sobe de `0%` para `90%`. No cenário fechado, isso derrubou a conclusão ponta a ponta (`business_flow_success_rate = 7,69%`).

4. **`GET /orders` - Erros HTTP 503 graduais**
   - **Métricas**: `avg=56,39 ms`, `p(95)=66,91 ms`, **erro de `49,65%`** (`360x HTTP 503` e `365x HTTP 200`).
   - **Causa raiz**: `src/app.js` (linha 52) chama `applyProfile('gradual-errors')`. Em `src/utils/performance.js` (linhas 7 e 10), a taxa de `HTTP 503` cresce conforme o RPS: `0%` (`<=30 req/s`), `15%` (`<=60 req/s`), `30%` (`<=100 req/s`) e `80%` (`>100 req/s`).

**Nota sobre `POST /auth/register`**: embora dentro do SLO em `p(95)` (`296,62 ms`), o `p(99)` chegou a `402,50 ms` (`max=432,33 ms`, 2 chamadas > 400 ms em 130). Em `src/app.js` (linha 31), o cadastro usa `bcrypt.hash(password, 8)` via `bcryptjs` (JS puro) na thread principal do Node.js, enquanto o seed usa custo 4. Sob picos altos de cadastro concorrente, tende a ser o primeiro ponto de contenção de CPU fora dos perfis simulados.

### 4.4 Validação com `STRICT_SLO=false`

Também foi validada a reexecução consecutiva (sem reiniciar a API) com `k6 run -e BASE_URL=http://localhost:3000 -e LOAD_PROFILE=smoke -e THINK_TIME=0.8 -e STRICT_SLO=false test/k6/main.js`, finalizando com **exit code 0**, `business_flow_success_rate = 100,00% (7/7)`, `0,00%` de erros nas rotas saudáveis (`0/170`), `p(95) = 24,96 ms` e `0 dropped_iterations`.

# Warehouse Pro

Складской учёт и заказы на уровне «middle»: слоистая архитектура, JWT и роли, PostgreSQL, Alembic, резервы склада, история статусов, идемпотентные оплаты, пагинация, Docker и CI.

MVP-версия осталась в `~/projects/warehouse` как черновик. Это — переработка.

## Демо

**GitHub Pages:** https://lunora2.github.io/warehouse-pro/

Демо полностью статическое: данные живут в `localStorage` браузера, backend не нужен. Полная версия — FastAPI + PostgreSQL, запускается локально или через Docker Compose.

Демо-доступ: `admin@demo.local` / `secret123` (или кнопка «Войти с демо-доступом»).

Что есть в демо: заказы (создание, позиции, статусы, оплаты) и склад (детали, приход,
инвентаризация, поиск), работы, отчёты — выручка по дням за 7/14/30 дней с разбивкой
по способам оплаты и складская сводка с низкими остатками. Данные демо стартуют с
набором из 12 заказов, 8 деталей и 5 работ с датами относительно текущего дня.

## Стек

- **FastAPI** — API, OpenAPI.
- **SQLAlchemy 2.0** — модели, сессии, `SELECT ... FOR UPDATE`.
- **PostgreSQL 16** — прод-БД; SQLite — для тестов и локального запуска.
- **Alembic** — миграции.
- **Pydantic v2 + pydantic-settings** — схемы и конфиг.
- **JWT (PyJWT) + PBKDF2** — аутентификация, без внешних auth-сервисов.
- **pytest + httpx** — тесты.
- **Ruff** — линт.
- **Docker Compose** — app + Postgres.
- **GitHub Actions** — lint + tests.

## Архитектура

```
app/
  main.py              приложение, middleware, exception handlers
  db.py                engine, SessionLocal, Base, get_session
  models.py            SQLAlchemy-модели
  schemas.py           Pydantic-схемы и Page[T]
  core/
    config.py          Settings из .env
    security.py        PBKDF2 + JWT
    exceptions.py      DomainError и наследники
    logging.py         настройка логов
  api/
    deps.py            get_current_user, require_roles, pagination
    router.py          сборка /api/v1
    routers/
      auth.py          bootstrap, login, me
      users.py         управление пользователями (admin)
      parts.py         детали и склад
      works.py         работы
      orders.py        заказы, статусы, оплаты
      reports.py       отчёт по складу
  services/
    users.py           аутентификация и пользователи
    parts.py           складские операции
    orders.py          доменная логика заказов
    utils.py           Decimal-хелперы
migrations/            Alembic
tests/                 pytest
```

Правила слоёв:

- роутеры — HTTP, зависимости, роли;
- сервисы — бизнес-логика и инварианты, без FastAPI;
- модели — данные и связи;
- ошибки домена — `DomainError` → единый JSON `{"detail", "code"}`.

## ERD

```mermaid
erDiagram
    users ||--o{ orders : creates
    users ||--o{ payments : accepts
    users ||--o{ stock_movements : makes
    users ||--o{ order_status_history : changes

    parts ||--o{ order_items : used_in
    parts ||--o{ stock_movements : has
    works ||--o{ order_items : used_in

    orders ||--o{ order_items : contains
    orders ||--o{ payments : paid_by
    orders ||--o{ stock_movements : affects
    orders ||--o{ order_status_history : has
```

## Роли

| Роль | Может |
|---|---|
| `admin` | всё |
| `manager` | детали, работы, заказы, статусы |
| `warehouse` | приход, инвентаризация, чтение |
| `cashier` | оплаты, чтение |

Все эндпоинты, кроме `/health`, `/ready`, `/auth/bootstrap`, `/auth/login`, требуют JWT.

## Статусы и склад

```
draft ──confirm──> confirmed ──start──> in_progress ──ready──> ready ──pay──> paid
  │                    │                     │                   │
  └────cancel──────────┴─────cancel──────────┴─────cancel────────┘
```

| Переход | Склад |
|---|---|
| `draft → confirmed` | проверка `stock_qty - reserved_qty`, `reserved_qty += qty`, движение `reserve` |
| `confirmed → in_progress` | без изменений |
| `in_progress → ready` | `reserved_qty -= qty`, `stock_qty -= qty`, движение `issue` |
| `cancelled` из `confirmed/in_progress` | `reserved_qty -= qty`, движение `release` |
| `cancelled` из `ready` | `stock_qty += qty`, движение `return` |
| `paid` | запрещён, если оплачено не полностью; отмена запрещена |

Оплата:

- разрешена в `confirmed`, `in_progress`, `ready`;
- не может превысить сумму заказа;
- идемпотентна по `idempotency_key`;
- в `ready` при полной оплате заказ сам становится `paid`.

## Эндпоинты

| Метод | Путь | Роль |
|---|---|---|
| POST | `/api/v1/auth/bootstrap` | публично, один раз |
| POST | `/api/v1/auth/login` | публично |
| GET | `/api/v1/auth/me` | any |
| POST/GET | `/api/v1/users` | admin |
| POST | `/api/v1/parts` | admin, manager |
| GET | `/api/v1/parts?query=&limit=&offset=` | any |
| GET | `/api/v1/parts/low-stock` | any |
| GET | `/api/v1/parts/{id}` | any |
| POST | `/api/v1/parts/{id}/receipt` | admin, warehouse |
| POST | `/api/v1/parts/{id}/adjust` | admin, warehouse |
| POST/GET | `/api/v1/works` | manager / any |
| POST | `/api/v1/orders` | admin, manager |
| GET | `/api/v1/orders?status=&limit=&offset=` | any |
| GET | `/api/v1/orders/{id}` | any |
| POST | `/api/v1/orders/{id}/items` | admin, manager |
| DELETE | `/api/v1/orders/{id}/items/{item_id}` | admin, manager |
| POST | `/api/v1/orders/{id}/status` | admin, manager |
| POST | `/api/v1/orders/{id}/payments` | admin, cashier |
| GET | `/api/v1/reports/stock` | any |
| GET | `/api/v1/reports/revenue?days=14` | any |

## Быстрый старт (Docker + PostgreSQL)

```bash
cp .env.example .env
# отредактируй SECRET_KEY
docker compose up --build
```

Приложение поднимется на `http://127.0.0.1:8000`, миграции применятся автоматически.

Swagger: `http://127.0.0.1:8000/docs`

## Локальный запуск (SQLite)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

export DATABASE_URL=sqlite:///./warehouse_pro.db
export SECRET_KEY=local-secret-key-with-at-least-32-bytes

alembic upgrade head
uvicorn app.main:app --reload
```

## Первый администратор

```bash
curl -X POST http://127.0.0.1:8000/api/v1/auth/bootstrap \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"secret123","role":"admin"}'
```

Логин:

```bash
TOKEN=$(curl -s -X POST http://127.0.0.1:8000/api/v1/auth/login \
  -d 'username=admin@example.com&password=secret123' \
  | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')
```

Дальше:

```bash
curl http://127.0.0.1:8000/api/v1/auth/me -H "Authorization: Bearer $TOKEN"
```

## Сценарий заказа

1. Создать деталь (`POST /parts`) с начальным остатком.
2. Создать работу (`POST /works`).
3. Создать заказ (`POST /orders`).
4. Добавить деталь и работу (`POST /orders/{id}/items`).
5. `confirmed` → резерв.
6. `in_progress` → в работе.
7. `ready` → списание остатка.
8. Оплата (`POST /orders/{id}/payments`), при полной оплате — `paid`.

## Тесты и линт

```bash
.venv/bin/pytest -q
.venv/bin/ruff check .
```

Покрыто:

- bootstrap/login/me, неверный пароль, отсутствие токена;
- матрица ролей: manager/warehouse/cashier;
- приход, инвентаризация, запрет остатка ниже резерва;
- резерв при подтверждении, списание при готовности, возврат при отмене;
- нехватка доступного остатка;
- оплата, переплата, идемпотентность;
- блокировка позиций после подтверждения;
- пагинация и поиск;
- история статусов и отчёт по складу;
- отчёт по выручке: итоги, средний платёж, разбивка по способам оплаты и по дням.

## Решения и компромиссы

- **Резерв вместо списания при подтверждении.** Деталь физически списывается в `ready`; до этого она зарезервирована. Так видно доступный остаток.
- **`Decimal`, не `float`.** Деньги и количества не теряют точность.
- **`SELECT ... FOR UPDATE`.** Защита от одновременного резерва/списания в PostgreSQL; в SQLite блокировка игнорируется.
- **Идемпотентность оплат.** Повтор с тем же `idempotency_key` не создаёт второй платёж.
- **История статусов.** Отдельная таблица, кто и когда менял статус.
- **JWT без refresh-токенов.** Для MVP-middle достаточно; refresh и logout — следующий шаг.
- **PBKDF2 вместо bcrypt.** Без внешних зависимостей; параметры фиксированы.
- **SQLite в тестах.** Быстро и без Docker; прод — PostgreSQL.

## Ограничения

- нет UI (Swagger — временный интерфейс);
- нет возвратов/кредит-нот: отмена при оплате требует ручного возврата;
- нет закупок, поставщиков и приходных накладных;
- нет партий, серийников и нескольких складов;
- нет rate limiting и аудита всех действий, кроме статусов и склада;
- нет фоновых задач и уведомлений.

## Что дальше

1. UI: склад, заказ, оплата.
2. Возвраты и кредит-ноты.
3. Закупки/поставщики.
4. Партии и серийники.
5. Refresh-токены и logout.
6. Rate limiting, аудит, метрики.
7. E2E-тесты на PostgreSQL в CI.

## Как объяснить на собеседовании

> «Это склад и заказы на FastAPI + SQLAlchemy + PostgreSQL. Слои: роутеры, сервисы, модели. JWT и роли: manager, warehouse, cashier. Заказ — конечный автомат. При подтверждении деталь резервируется, при готовности списывается, при отмене резерв снимается или остаток возвращается. Оплаты идемпотентны, сумма не превышается. Есть история статусов, движения склада, пагинация, единый формат ошибок. Миграции Alembic, Docker Compose, CI с ruff и pytest».

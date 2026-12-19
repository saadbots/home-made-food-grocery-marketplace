# Home-Made Food & Grocery Marketplace

A university project for a marketplace connecting Customers with home Chefs. The current application has Customer and Chef experiences, a Django REST API, PostgreSQL-backed marketplace data, and optional AI and browser voice features. Supplier and separate marketplace Admin panels are outside the current application scope; Django Admin is available to staff for operational tasks.

## Technology

- Frontend: Next.js 16.5.1 App Router, React 19, TypeScript, and Tailwind CSS 4.
- Backend: Django 6.1, Django REST Framework, SimpleJWT, and `django-cors-headers`.
- Database and binary file storage: PostgreSQL through Django's ORM and Psycopg 3. Product images and private medical reports are stored in PostgreSQL; they do not use an external object-storage service.
- AI: Optional Gemini integration called by Django. Its key belongs only in the backend environment.
- Voice: Browser SpeechRecognition and SpeechSynthesis APIs where supported by the browser.

Exact package versions and scripts are in `package.json` / `package-lock.json` and `backend/requirements.txt`.

## Architecture

```text
Customer or Chef browser
        │ Next.js pages, React components, TypeScript
        ▼
Django REST API
        │ authentication, role/ownership checks, validation, business logic
        ▼
PostgreSQL
        │ models, marketplace data, orders, product images, private reports
        └──────── API response ────────► Next.js renders updated state
```

The frontend API base is `NEXT_PUBLIC_API_URL`, defaulting to `http://localhost:8000/api`. The browser sends short-lived JWT access tokens to protected API routes and uses an HttpOnly refresh-token cookie for session refresh. Backend permissions and querysets enforce roles and record ownership; frontend route checks are not the security boundary.

## Implemented features

### Customer

- Browse and search approved Chefs, published food, and available grocery products; open food and grocery details.
- Use a PostgreSQL-backed cart, update quantities, and remove items.
- Place Cash on Delivery orders with server-side price, availability, and stock validation; view order history, status timeline, and Chef responses.
- Send custom food requests to approved Chefs and view their responses and proposed prices.
- Manage Customer profile and dietary fields; privately upload, download, replace, delete, and request analysis of medical reports.
- View dietary insights, product reviews, and use the global marketplace assistant. Gemini calls are optional and subject to backend privacy and consent rules.

### Chef

- View assigned Customer orders, filter/search them, and perform allowed order status transitions with reasons and status history.
- Create and manage owned food and grocery listings, including publication, availability, stock, and product images.
- Browse the grocery marketplace without modifying central catalog products or another Chef's listings.
- Manage ingredient and meal-capacity inventory separately from grocery listings.
- Respond to custom food requests with a proposed price, preparation details, or rejection reason.
- View reviews and marketplace insights available to the Chef account.

### Shared and staff operations

- Customer and Chef registration/login, JWT sessions, role checks, and local demo login when explicitly enabled for development.
- Django Admin supports Chef approval and staff management of central grocery fulfillment. There is no separate marketplace Admin or Supplier frontend.
- AI assistant and voice controls are mounted in the shared application layout. Voice features depend on browser speech API support. Gemini is not required for deterministic local voice commands.

## Local development (Windows PowerShell)

Use the official worktree for both terminals:

```powershell
# Terminal 1: Next.js frontend
Set-Location 'E:\vs code workplace\.worktrees\home-food-orders-next-security'
npm run dev
```

```powershell
# Terminal 2: Django backend
Set-Location 'E:\vs code workplace\.worktrees\home-food-orders-next-security\backend'
& .\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000
```

Open `http://localhost:3000`. The Django API is at `http://127.0.0.1:8000/api/`, and Django Admin is at `http://127.0.0.1:8000/admin/`.

The commands above use the worktree's existing Python virtual environment. If it is absent, create it and install the listed backend requirements:

```powershell
Set-Location 'E:\vs code workplace\.worktrees\home-food-orders-next-security\backend'
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Install frontend packages from the project root when needed with `npm ci`.

### Environment configuration

Django loads `backend/.env`. If it is missing, copy `backend/.env.example` to `backend/.env` and fill in local values there. Do not replace an existing `.env`; keep it private. The example contains placeholders, not working database credentials.

Backend environment variable names:

- PostgreSQL: `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`.
- Django: `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`, `DJANGO_ALLOWED_HOSTS`, `ENVIRONMENT`.
- Local demo login: `DEMO_LOGIN_ENABLED` (enable only for a local demonstration; demo accounts are not exposed in production).
- Optional AI: `GEMINI_API_KEY`, `GEMINI_MODEL`.

Frontend environment variable:

- `NEXT_PUBLIC_API_URL`: Django API base URL; defaults to `http://localhost:8000/api` for local development. It is public frontend configuration and must not contain secrets.

The local Django CORS allowlist includes `http://localhost:3000` and `http://127.0.0.1:3000`. Do not put secrets in `NEXT_PUBLIC_*` variables.

### Database and migrations

The source tree contains Django migrations `orders.0001_initial` through `orders.0014_medicalreport_health_fields`, plus Django/SimpleJWT migrations provided by dependencies. This documents files in the repository only; it does **not** assert that any particular database has all migrations applied.

Before applying schema changes to a database, confirm the configured target and inspect its migration state:

```powershell
Set-Location 'E:\vs code workplace\.worktrees\home-food-orders-next-security\backend'
& .\.venv\Scripts\python.exe manage.py showmigrations
```

Apply pending migrations only when intended for that database:

```powershell
& .\.venv\Scripts\python.exe manage.py migrate
```

This project uses PostgreSQL as its application database. `config.test_settings` selects an in-memory SQLite database for the automated Django test suite only.

### Accounts and Django Admin

The application retains Django's built-in User model. Customers can register at `/register`. Chef applications begin pending; a Django staff user can approve Chef profiles through Django Admin. Chef business APIs require an approved Chef and scope private records to their owner.

Create a Django staff/superuser account using the normal Django management command if one is needed:

```powershell
& .\.venv\Scripts\python.exe manage.py createsuperuser
```

Then sign in at `http://127.0.0.1:8000/admin/`. Do not put administrator credentials in source files or this README.

For a local presentation only, demo accounts can be enabled with `DEMO_LOGIN_ENABLED=true` while `DJANGO_DEBUG=true` and `ENVIRONMENT=development`; then run `manage.py ensure_demo_accounts`. The command is repeatable and does not print or reset existing demo passwords. Keep demo login disabled outside local development.

## API route groups

config/urls.py mounts orders.urls under /api/; /api/customer/, /api/chef/, /api/assistant/ are nested, not top-level.

- `/api/auth/` — Customer/Chef registration, login, refresh, logout, current user, and guarded demo login.
- `/api/v1/` — approved Chef directory and customer-facing food/grocery listings, categories, details, images, and product reviews.
- `/api/chef/` — Chef food and grocery management, inventory, Chef orders and order status, custom-request responses, marketplace browsing, and reviews.
- `/api/customer/` — profile and health records, dietary insights, cart, checkout, Customer orders, reviews, and custom food requests.
- `/api/assistant/` — assistant status and chat; synthetic/private report-analysis operations are under Customer health routes.

The precise route definitions are in `backend/orders/auth_urls.py`, `v1_urls.py`, `grocery_urls.py`, and `urls.py`. All private endpoints rely on backend authentication, permissions, validation, and ownership-scoped querysets.

## Important database models

Models are currently defined in `backend/orders/models.py`:

- Accounts: Django `User`, `AccountProfile`, `CustomerProfile`, and `ChefProfile`.
- Catalog: `MenuItem`, `GroceryProduct`, and `ProductImage`.
- Customer health: `MedicalReport`, stored privately in PostgreSQL and separate from public product images.
- Cart and checkout: `Cart`, `CartItem`, `CustomerOrder`, `ChefOrder`, `CheckoutOrderItem`, and `ChefOrderStatusHistory`.
- Central catalog operations: `CentralFulfillment`.
- Chef operations: `InventoryItem` and `CustomRequest`.
- Reviews: `ProductReview`.

The older `Order` model remains alongside checkout-era order models for compatibility with the existing Chef Orders API. Do not infer that the older records have verified ownership unless database or project evidence confirms it.

## Checks and tests

Run commands from the official worktree. Backend tests use the dedicated test settings so they do not target the configured development PostgreSQL database:

```powershell
Set-Location 'E:\vs code workplace\.worktrees\home-food-orders-next-security\backend'
& .\.venv\Scripts\python.exe manage.py check --settings=config.test_settings
& .\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run --settings=config.test_settings
& .\.venv\Scripts\python.exe manage.py test --settings=config.test_settings
```

Available frontend checks:

```powershell
Set-Location 'E:\vs code workplace\.worktrees\home-food-orders-next-security'
npx tsc --noEmit
npm run lint
npm run build
```

There is no general frontend `test` script in `package.json`. The three Node built-in voice test files can be run with a Node version that supports importing the project's TypeScript test dependencies:

```powershell
node --test src/app/components/voice-commands.test.mjs src/app/components/voice-control.test.mjs src/app/components/voice-session.test.mjs
```

## Current deployment status

Online deployment is **not configured in this branch**. The current settings and documented local CORS origins are for local development. Production hosting, production environment values, and deployment automation must be reviewed and configured separately before deployment.

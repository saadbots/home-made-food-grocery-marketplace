# Home-Made Food & Grocery Marketplace

A university software engineering project for a marketplace connecting customers with home chefs. The application has Next.js Customer and Chef panels backed by a Django REST API. The current project focus is those two panels; other marketplace roles and panels are future work.

## Current technology

- Frontend: Next.js App Router, React, TypeScript, Tailwind CSS.
- Backend: Django, Django REST Framework, Gunicorn, WhiteNoise, `django-cors-headers`, and `python-dotenv`.
- Database: PostgreSQL through Django's ORM and the Psycopg 3 driver.

The frontend dependencies and scripts are defined in `package.json` and locked in `package-lock.json`. Backend dependencies are listed in `backend/requirements.txt`.

## Frontend setup

From the project root:

```powershell
npm ci
npm run dev
```

Open `http://localhost:3000`. The production build and server commands are `npm run build` and `npm start`; `npm run lint` runs ESLint.

By default, the frontend sends API requests to `http://localhost:8000/api`. Set `NEXT_PUBLIC_API_URL` to change this local API base URL.

## Backend setup

In a second terminal:

```powershell
cd backend
py -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

The backend settings load environment values from `backend/.env`. If that file does not exist, copy `backend/.env.example` to `backend/.env`, then set the PostgreSQL connection values. Keep any existing `.env` file and its secrets private; do not replace it with the example file.

Create the PostgreSQL database named in `DB_NAME`, then run:

```powershell
python manage.py migrate
python manage.py runserver
```

The API is served at `http://localhost:8000/api/`; the Django admin is at `http://localhost:8000/admin/`. The local CORS allowlist includes `localhost:3000` and `127.0.0.1:3000`.

### Accounts and local demo access

The app retains Django's built-in User model. Customer registration is available at `/register`; Chef applications start pending and must be approved in Django admin under Chef Profiles. Chef business endpoints require an approved Chef account and only return records owned by that Chef.

For a local university demo, set `DJANGO_DEBUG=true`, `ENVIRONMENT=development`, and `DEMO_LOGIN_ENABLED=true` in `backend/.env`, then run:

```powershell
python manage.py migrate
python manage.py ensure_demo_accounts
python manage.py seed_grocery_catalog
```

The command is repeatable, generates random password hashes for newly created accounts, and never prints or resets their passwords. It does not infer or assign ownership of existing records. The login page displays Customer and Chef demo buttons only while the backend demo setting is enabled. Demo login is disabled unless the environment is explicitly development/local and Django debug mode is on.

The refresh token is held in a path-scoped HttpOnly cookie; the short-lived access token remains in frontend memory. Logout blacklists the refresh token. Access tokens last five minutes; refresh tokens last seven days and rotate.

## Current Chef features

- Orders dashboard with status filters, search, summaries, completed revenue, five-second order polling, and new-order notifications.
- Order status updates through New, Accepted, Preparing, Ready for pickup, and Completed; cancellation is supported for New and Accepted orders.
- Menu item listing, creation, editing, publishing, and pausing.
- Inventory tracking for meal capacity and ingredients, including quantity and low-stock thresholds.
- Custom request entry, quotes, status changes, search, and filters.
- Grocery Marketplace for browsing central catalog items and other approved Chef listings.
- My Grocery Listings for managing the signed-in Chef's own products; grocery listings remain separate from ingredient inventory.

Menu, inventory, and custom-request pages use browser `localStorage` as a fallback alongside API requests. The sidebar also displays placeholder entries for features that are not implemented.

## Customer panel and future scope

The Customer panel includes food and grocery marketplaces, a PostgreSQL-backed cart, Cash on Delivery checkout, order tracking, custom food requests, reviews, a profile with private medical report management, and dietary recommendations. AI assistant features depend on backend provider configuration and explicit consent for external calls. English voice features use browser capabilities. Supplier and separate administrator marketplace panels are outside the current implementation scope.

## Known limitations

- Online payments, delivery-provider integration, and email notifications are not implemented.
- Menu, inventory, and custom-request API failures are largely suppressed by the shared frontend API client, so local state can differ from server data.
- Production builds require `NEXT_PUBLIC_API_URL` pointing to the deployed Django `/api` endpoint. Production Django requires a PostgreSQL `DATABASE_URL`, generated `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=false`, and explicit CORS and CSRF frontend origins. Demo access is disabled in production.
- The Next.js security workflow upgraded the project from 16.4.3 to 16.5.1 on the isolated security branch; the production build and development server were verified there.
- Email notifications are not currently part of the implemented marketplace workflows.
- Legacy marketplace records with no verified Chef owner remain unassigned.

## Production deployment on Render

The root `render.yaml` defines two **Free Web Services**: a Django API and the Next.js Node server. PostgreSQL is hosted separately on Neon Free. Product images and private medical reports continue to be stored in PostgreSQL; no object storage is used. The Django settings require a PostgreSQL `DATABASE_URL`, enforce TLS in production, require explicit CORS and CSRF origins, enable HTTPS security, and do not load local `.env` files in production.

### Set up Neon PostgreSQL

1. Create a PostgreSQL project on the Neon Free plan. Choose a region near the Render services.
2. In Neon, open the project's connection details and copy a PostgreSQL connection string for the database. Use the direct connection string for this single Django service; it must be kept private. The Django production settings force `sslmode=require`.
3. Back up important demo data separately. Neon Free provides limited restore history and a manual snapshot, not scheduled backups.

### Deploy the Render Blueprint

1. Push the reviewed project branch containing `render.yaml` to GitHub.
2. In Render, choose **New → Blueprint**, connect `saadbots/home-made-food-grocery-marketplace`, and select that branch.
3. During Blueprint setup, provide the prompted values listed below. With the service names in `render.yaml`, use `https://home-food-marketplace-web.onrender.com` for both Django origin settings and `https://home-food-marketplace-api.onrender.com/api` for the frontend API URL. If Render requires different service names, use the corresponding actual hostnames. If the resulting URLs differ, update all three values in the Render dashboard and redeploy the frontend.
4. Apply the Blueprint. Both web services use the `free` compute plan. The Django start command runs `python manage.py migrate --noinput` before Gunicorn starts. This replaces Render's paid-only pre-deploy migration command. Migrations run at each process start and are a no-op when the database is current; do not add database reset or seed commands.
5. After the first successful deploy, Render Free does not provide Shell access. To create a Django admin user, run `python manage.py createsuperuser` from a trusted local backend environment whose process environment is securely configured with the production database URL and the required production Django settings. Do not put the database URL in source control, chat, or a committed script.

### Render environment variables

The Blueprint generates `DJANGO_SECRET_KEY` and sets `DJANGO_DEBUG`, `ENVIRONMENT`, `PYTHON_VERSION`, and `DEMO_LOGIN_ENABLED`. Enter these prompted values in the Render dashboard when creating the Blueprint:

| Service | Variable | Value |
| --- | --- | --- |
| Django API | `DATABASE_URL` | Neon PostgreSQL connection string; secret, backend only |
| Django API | `CORS_ALLOWED_ORIGINS` | Frontend origin, e.g. `https://<web-service>.onrender.com` |
| Django API | `CSRF_TRUSTED_ORIGINS` | Same HTTPS frontend origin |
| Next.js web | `NEXT_PUBLIC_API_URL` | `https://<api-service>.onrender.com/api` |

`DATABASE_URL` is a credential, not a public API URL. `DJANGO_ALLOWED_HOSTS` is not needed for the default Render hostname because Render provides it automatically; add custom API domains there if used. Gemini is optional: leave `GEMINI_API_KEY` unset for fallback responses, or add it as a secret to the Django service environment when enabling Gemini. `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite` and can be overridden in the backend service settings.

`NEXT_PUBLIC_API_URL` is public and compiled into the browser bundle; it must never contain credentials. Never define the Gemini key with a `NEXT_PUBLIC_` name. Do not copy values from local `backend/.env` into production.

### Free-tier limits

Render Free services sleep after 15 minutes without traffic and may take about a minute to wake. The two services share 750 free instance-hours per workspace each month. The Hobby workspace includes 500 build-pipeline minutes and 5 GB of outbound bandwidth; exceeding limits can suspend services or builds when no payment method is configured. Neon Free provides 1 GB of database storage, 100 CU-hours, and 5 GB of public network transfer per project per month; its compute sleeps after five idle minutes. Keep demo images small and take manual backups. These free tiers are intended for classroom demonstrations, not guaranteed always-on production availability. Check current provider quotas before deployment because free plans can change.

# Home-Made Food & Grocery Marketplace

A university software engineering project for a marketplace connecting customers with home chefs. The application has Next.js Customer and Chef panels backed by a Django REST API. The current project focus is those two panels; other marketplace roles and panels are future work.

## Current technology

- Frontend: Next.js App Router, React, TypeScript, Tailwind CSS.
- Backend: Django, Django REST Framework, `django-cors-headers`, and `python-dotenv`.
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

The Customer panel includes a home page, food marketplace and details, plus grocery browsing and product details. Cart, checkout, customer order history, profile, and customer responses to Chef quotes remain future work. Supplier and separate administrator marketplace panels are outside the current implementation scope. AI and English voice-first functionality remain future requirements.

## Known limitations

- Customer cart, checkout, ordering, and the future AI/voice workflows are not implemented yet.
- Orders contain customer and food names as text rather than links to customer accounts or menu items.
- Menu, inventory, and custom-request API failures are largely suppressed by the shared frontend API client, so local state can differ from server data.
- The frontend API host and Django CORS origin are hardcoded for local development.
- Production must provide `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=false`, and the appropriate `DJANGO_ALLOWED_HOSTS`. Demo access is not available when debug is off or the environment is production.
- The Next.js security workflow upgraded the project from 16.4.3 to 16.5.1 on the isolated security branch; the production build and development server were verified there.
- The settings define `MAILERS`; Django expects `EMAIL_BACKEND` for email configuration, so the current console email setting is not wired as intended.
- Reviews and insights, category requests, payments, grocery ordering, delivery workflows, AI features, and deployment are not implemented in this application.

Migration `orders.0003_accountprofile_chefprofile_customrequest_chef_and_more` and the SimpleJWT blacklist migrations have been applied to the configured PostgreSQL database. Legacy records with no verified Chef owner remain unassigned.

# ServeIQ

ServeIQ is a full-stack restaurant ordering and management platform. Customers
scan a table QR code, browse a digital menu, chat with an AI assistant, and
place orders without downloading an app. Restaurant teams manage orders,
kitchen operations, menus, tables, and settings from authenticated dashboards.

## Live demo

- App: <https://iq-serve.vercel.app/>
- Customer menu: <https://iq-serve.vercel.app/empire?table=t1>
- Admin login: `empire` / `Empire#Demo2026!`
- Kitchen login: `empire-kitchen` / `Kitchen#Demo2026!`

## Features

- QR-code menu access for restaurant tables
- Contactless cart and order placement
- AI assistant named Jarvis for menu questions and recommendations
- Admin dashboard for orders, menus, tables, themes, and account settings
- Kitchen dashboard for processing active orders
- Responsive interface with light and dark themes
- Multi-restaurant data model backed by MongoDB

## Tech stack

- Next.js 16 and React 19
- TypeScript and SCSS
- MongoDB with Mongoose
- NextAuth.js credentials authentication
- Vercel AI SDK with OpenAI-compatible providers
- pnpm

## Getting started

### Prerequisites

- Node.js `24` or newer (see [`.nvmrc`](./.nvmrc))
- pnpm `10` or newer
- MongoDB — local via Docker, or a MongoDB Atlas connection string
- Docker (optional, for the local MongoDB container)
- API keys for any AI providers you want to enable (chat works without them)

### Install

```bash
pnpm install
```

### Configure environment variables

Create `.env.local` in the project root:

```dotenv
MONGODB_URI=mongodb://localhost:27017/serveiq?replicaSet=rs0
NEXTAUTH_SECRET=replace-with-a-long-random-secret
NEXTAUTH_URL=http://localhost:3000
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# Add the providers you want to use.
AI_GROQ_KEY=
AI_CEREBRAS_KEY=
AI_GOOGLE_KEY=
AI_SILICONFLOW_KEY=
```

`MONGODB_URI` and `NEXTAUTH_SECRET` are required. Generate the secret with
`openssl rand -base64 32`. `NEXTAUTH_URL` and `NEXT_PUBLIC_SITE_URL` should both
point at your local URL; `NEXT_PUBLIC_SITE_URL` defaults to a placeholder if
omitted, so set it for correct metadata, robots, and sitemap links. Never commit
`.env.local` — it is git-ignored.

### Start MongoDB locally

```bash
docker compose up -d
```

This starts MongoDB as a single-node replica set (`rs0`, required for transactions), so your local `.env.local` `MONGODB_URI` must include `?replicaSet=rs0`. Warning: `docker compose down -v` destroys the local database volume and all data. Alternatively, point `MONGODB_URI` at a MongoDB Atlas cluster.

### Run in development

```bash
pnpm dev
```

The app is available at [http://localhost:3000](http://localhost:3000). `pnpm play`
is an alias kept for older documentation. If your team uses Doppler, run
`pnpm dev:doppler` instead (it uses port 3050).

### Load demo data

```bash
pnpm db:seed
```

This creates one demo restaurant (`empire` by default) with menus, tables,
orders, staff and inventory. Demo logins: `empire` / `Empire#Demo2026!` (admin) and
`empire-kitchen` / `Kitchen#Demo2026!` (kitchen). Use `scripts/reset-demo.mjs` (see
below) to restore only the `empire` restaurant to its clean baseline. Do
**not** run `scripts/restore-demo.mjs` against a database you care about — it
deletes orders, inventory, reviews, expenses and staff before restoring a
subset.

### Database scripts

Run these from the project root with `.env.local`; they change the database
selected by `MONGODB_URI`:

```bash
# Export every collection to backups/<timestamp>/<collection>.json (git-ignored)
node --env-file=.env.local scripts/backup-db.mjs

# Preview and reset ONLY the empire demo restaurant
# (deletes existing empire data; restores tables t1-t8, menu, admin + kitchen logins)
node --env-file=.env.local scripts/reset-demo.mjs --dry-run
node --env-file=.env.local scripts/reset-demo.mjs

# Preview and link existing tables to their restaurant accounts
node --env-file=.env.local scripts/backfill-table-links.mjs --dry-run
node --env-file=.env.local scripts/backfill-table-links.mjs
```

`reset-demo.mjs` never modifies other restaurants. `backups/` is git-ignored.
Never point these scripts at production without a fresh verified backup.

### Build for production

```bash
pnpm build
pnpm start
```

Run the checks before opening a pull request:

```bash
pnpm test
pnpm check
pnpm exec tsc --noEmit
```

## Using ServeIQ

### Customer experience

1. Open `/scan` to scan a table QR code, or open a restaurant menu directly:
   `/<restaurant>?table=1`.
2. Browse the menu, add items to the cart, and place an order.
3. Enter the requested customer details when prompted.

### Restaurant experience

1. Open the home page and sign in with an administrator account.
2. Use `/dashboard` to manage orders, menus, themes, and settings.
3. Use `/kitchen` to view and process active kitchen orders.

## Screenshots

<p align="center">
  <img src="public/screenshots/restaurant_banner.jpg" width="49%" alt="ServeIQ restaurant landing page">
  <img src="public/screenshots/restaurant_menu.png" width="49%" alt="ServeIQ digital menu">
</p>
<p align="center">
  <img src="public/screenshots/restaurant_cart.png" width="49%" alt="ServeIQ shopping cart">
  <img src="public/screenshots/restaurant_qrcode_light.png" width="49%" alt="ServeIQ table QR code">
</p>
<p align="center">
  <img src="public/screenshots/dashboard_requests.png" width="49%" alt="ServeIQ order requests dashboard">
  <img src="public/screenshots/dashboard_active.png" width="49%" alt="ServeIQ active orders dashboard">
</p>

## Project structure

```text
src/app/        Pages, dashboards, API routes, and customer flows
src/components/ Shared React components
src/utils/      Database, authentication, AI, SEO, and helper modules
public/         Images and other static assets
```

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) for setup,
branch naming, commit style and the pull-request process. Please report
security issues privately as described in [SECURITY.md](./SECURITY.md), and
follow the [Code of Conduct](./CODE_OF_CONDUCT.md). The
[system audit](./SYSTEM_AUDIT_REPORT.md) lists known issues and good first
contributions.

## License

MIT — see [LICENSE](./LICENSE).

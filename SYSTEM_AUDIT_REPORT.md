# ServeIQ System Audit

**Audit date:** 2026-12-10
**Scope:** Current tracked application, API, database, test, and deployment files. No implementation code was changed.
**Assessment:** **Not production-ready.** The app builds and its tests pass, but customer authentication can be impersonated, AI requests cross tenant boundaries, local Docker cannot support the order transaction, and stock release is not atomic with order updates.

## Feature inventory

| Feature | Status | Issues | Required Fix |
|---|---|---|---|
| QR scanning and public restaurant menu | Complete | `src/app/scan/ScannerClient.tsx` validates same-host URLs and table parameters; `src/app/[restaurant]/_components/Menu/OrderPage.tsx` implements search, category filtering, and cart controls. Browser/database behavior was not runtime-tested. | No source fix indicated; verify against a configured database and mobile browsers before release. |
| Customer identity and sign-in | Broken | `src/utils/helper/authHelper.ts` customer `authorize` issues a JWT based on an unverified phone number, name, restaurant, and table. `src/app/[restaurant]/_components/Menu/UserLogin.tsx` calls its second step `signOTP` but collects no OTP. A known phone number can impersonate its customer and access their order/reviews. | Verify phone ownership before issuing a customer session; bind customer identity to the restaurant and do not auto-create/authorize before validating the restaurant and table. |
| Cart and order placement | Partial | `src/app/[restaurant]/_components/Menu/CartPage.tsx` shows “Proceed to Pay” when there are no selected products, but invokes `placeOrder([])`; `src/app/api/order/place/route.ts` rejects an empty cart. No payment flow/provider exists. In addition, `docker-compose.yml` starts standalone MongoDB while this route requires replica-set transactions. | Remove/disable the dead payment action unless an existing payment flow is supplied. Configure the local MongoDB service as a replica set and document initialization, or the documented local order path will fail. |
| Customer order tracking and cancellation | Partial | `src/app/api/order/cancel/route.ts` releases stock and saves the canceled state as separate operations. If saving fails after release, the active order remains while its stock is restored. The cart’s “Order History” in `CartPage.tsx` is only the current active order’s products. | Make stock release and order state changes one MongoDB transaction. Rename the active-order section or connect it to an existing historical-order API. |
| Reviews | Complete | `src/app/api/[restaurant]/reviews/route.ts` scopes writes to the authenticated restaurant/customer; route tests exist. No live database/browser check was run. | No source fix indicated; validate with a real test database before release. |
| Admin dashboard and order actions | Partial | `src/app/api/admin/order/action/route.ts` validates action names and tenant ownership but does not enforce valid state transitions; e.g. terminal orders can be changed by later actions. `src/utils/helper/common.ts` `fetcher` returns JSON for non-2xx responses instead of throwing, so SWR callers can treat API errors as data. | Enforce allowed transitions atomically against the current order state. Make `fetcher` throw on failed responses and render error states in `src/components/context/Admin.tsx` and other SWR callers. |
| Kitchen display | Partial | `src/app/kitchen/KitchenDisplay.tsx` supports ticket updates and polling, but relies on the permissive order-action API. Its low-stock initial fetch silently converts failed responses to an empty list. | Enforce server-side transition rules; surface failed alert loads rather than reporting an empty alert list. |
| Menu administration | Partial | `src/app/dashboard/_components/Settings/MenuEditor/MenuEditor.tsx` supports add/edit/hide, but has no delete or category management controls; `src/app/api/admin/menu/route.ts` only supports POST. | Complete only the menu operations already intended for this editor; otherwise clarify that hidden items/categories cannot be permanently removed or edited. |
| Tables, profile, avatar, and theme | Complete | CRUD and settings routes exist (`src/app/api/admin/table/route.ts`, `profile/route.ts`, `avatar/route.ts`, `theme/route.ts`) with scoped admin checks; profile/avatar tests exist. No live database verification. | No source fix indicated; validate the routes against a test database. |
| Inventory and recipes | Partial | Ingredient stock and recipe writes are tenant-scoped in `src/app/api/admin/inventory/route.ts`. `src/app/dashboard/_components/Settings/InventoryEditor.tsx` receives `recipes` but never renders them, so saved recipes cannot be inspected from the UI. | Display saved recipe mappings and their quantities in the existing editor; preserve tenant checks on updates. |
| Staff and finance | Partial | `src/app/api/admin/finance/route.ts` subtracts the full active monthly payroll for every selected range, including today/week/all-time, so “Net profit” is not period-correct. `Finance.tsx` has no catch/toast for network failures in add/delete expense handlers; failed loads can also be misread through the shared `fetcher`. | Define period-aware payroll treatment (or stop labeling the value net profit); catch and report expense request failures and show finance load errors. |
| AI chat and menu suggestions | Partial | `src/app/api/chat/route.ts` accepts a caller-supplied `restaurantId` without matching it to the session, then loads that restaurant’s full menu, including hidden items. `src/utils/ai/switcher.ts` fails when no provider key is configured, contrary to `README.md` saying chat works without keys. | Derive/validate tenant from the authenticated session, exclude hidden menu items, and cap/rate-limit chat inputs. Correct README setup instructions to require one configured provider (no no-key fallback exists). |
| Realtime updates | Partial | `src/utils/realtime/bus.ts` is an in-process map; events are not shared across multiple app instances. Polling eventually refreshes some views but is not real-time across instances. | Use shared pub/sub for multi-instance deployment, or explicitly constrain deployment to one instance and rely on polling. |
| SEO and installable app metadata | Partial | `src/utils/seo/constants.ts` defaults `SITE_URL` to `https://YOUR_SITE_URL`; `src/app/manifest.ts` references `/icon-192.png` and `/icon-512.png`, absent from tracked `public/` assets. | Set `NEXT_PUBLIC_SITE_URL` to the production origin and add the referenced icons or remove the broken manifest entries. |
| Demo restore utility | Partial | `scripts/restore-demo.mjs` deletes kitchens by username without a `restaurantID` filter, although `src/utils/database/models/kitchen.ts` permits the same username in different tenants. Restoring a demo can therefore delete another restaurant’s kitchen account. | Remove the redundant global username deletion or scope it to the selected `restaurantID`s. |
| Automated quality gates | Partial | `pnpm check` reports **819 errors** and exits non-zero; `.github/workflows/ci.yml` marks lint informational with `continue-on-error: true`. Tests are unit/route-level only; there is no end-to-end or live Mongo integration suite. | Resolve lint diagnostics and make lint a required CI check. Add integration coverage for transaction-dependent ordering and tenant boundaries before treating CI as a production gate. |

## Working and incomplete areas

- **Implemented in source and build-tested:** QR validation, menu browse/search/filter, cart quantity controls, admin/table/profile settings, order/kitchen flows, inventory stock reservation, and review routes.
- **Partially implemented:** order lifecycle and cancellation, inventory recipe visibility, finance calculations/error handling, multi-instance events, SEO assets/configuration, and the menu editor’s available operations.
- **Broken or misleading:** customer identity verification, the “Proceed to Pay” action, local Docker order placement, cross-tenant AI menu access, and demo restore’s cross-tenant kitchen deletion.
- **Security/data integrity priorities:** customer session impersonation; AI tenant boundary bypass (including hidden menu items); non-atomic stock release on cancellation/rejection; unsafe demo restore deletion; missing rate limits on credential/chat abuse paths; password changes do not revoke existing JWT sessions (`src/app/api/admin/password/change/route.ts`).

## Prioritized fix checklist

1. **P0 — Fix customer identity:** add real phone ownership verification before JWT issuance; bind customer records/session data to their restaurant.
2. **P0 — Enforce AI tenant isolation:** validate the requested restaurant against the authenticated session, filter hidden menus, and bound/rate-limit requests.
3. **P1 — Restore reliable ordering:** configure local MongoDB as a replica set; run stock release and order-state updates in one transaction for cancel/reject.
4. **P1 — Protect order history integrity:** reject invalid state transitions server-side and condition updates on the expected current state.
5. **P1 — Prevent destructive cross-tenant restore:** scope every delete in `scripts/restore-demo.mjs` to selected tenant IDs.
6. **P1 — Make failures visible:** change shared `fetcher` to reject non-2xx responses; add caller error states and catch expense/alert failures.
7. **P1 — Correct finance reporting:** make payroll costs period-aware before presenting range-specific net profit.
8. **P2 — Remove misleading/incomplete UI and docs:** fix the no-op payment button, expose saved recipes, correct AI provider setup, and fix manifest URL/icons.
9. **P2 — Production gates:** clear the current lint failure, make lint blocking in CI, and add Mongo-backed transaction/tenant tests plus browser E2E checks for scan→order→kitchen.
10. **P2 — Session lifecycle:** revoke or invalidate existing JWT sessions after password changes.

## Verification and limits

- `pnpm test`: **passed**, 14 files / 42 tests.
- `pnpm exec tsc --noEmit`: **passed**.
- `pnpm build`: **passed** with isolated local MongoDB/NextAuth environment overrides.
- `pnpm check`: **failed**, 819 diagnostics.
- No live MongoDB, real provider credentials, deployed URL, or shared browser page was available; no live integration, visual/responsive, or accessibility run was performed. Tracked environment/credential filenames included only `.env.example`; untracked local environment contents were not read.

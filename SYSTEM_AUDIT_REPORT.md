# ServeIQ System Audit

**Audit date:** 2026-12-13
**Assessment:** **Not production-ready.** The remaining problems below are the only ones still open. Several earlier issues are now fixed and removed from this report.

## Already working (no action needed)

- QR menu, search, cart, and order placement.
- Admin dashboard, order actions, kitchen display, tables, profile, avatar, and theme.
- Orders, stock, and kitchen updates are saved together, so a failed step cannot leave stock or order state half-changed.
- AI chat is locked to the signed-in restaurant and rate-limited.
- Reviews are limited to the signed-in customer and restaurant.
- Dashboard and finance screens now show a clear message when loading fails, and finance keeps showing the last good data instead of going blank.
- Kitchen screen now shows a visible message when low-stock alerts fail to load.
- An empty or non-JSON success response from the server no longer crashes the dashboard.
- Automated tests pass (see Verification).

## Remaining fixes

Priority: **P0** = must fix before launch, **P1** = fix before relying on the system, **P2** = cleanup and hardening.

| Priority | Problem in plain language | Why it matters | What to do | Where |
|---|---|---|---|---|
| P0 | Anyone can sign in as a customer by typing a phone number they do not own. There is no real verification code step. | A stranger can open another customer's orders and reviews. | Ask for a real one-time code sent to the phone before creating the customer session. | `src/utils/helper/authHelper.ts`, `src/app/[restaurant]/_components/Menu/UserLogin.tsx` |
| P1 | Resetting demo data deletes kitchen accounts by username across all restaurants. | Resetting one demo can delete another restaurant's kitchen login. | Only delete records that belong to the selected restaurant. | `scripts/restore-demo.mjs` |
| P1 | "Net profit" subtracts a full month of payroll even when the selected range is today, this week, or all time. | The profit number is wrong for most ranges and can mislead decisions. | Make payroll match the selected period, or stop calling the number net profit. | `src/app/api/admin/finance/route.ts` |
| P1 | Some admin screens still fail silently when their data cannot load (staff and inventory settings). | The screen looks empty but the user is not told anything is wrong. | Show a clear error message and keep any data already on screen. | `src/app/dashboard/_components/Settings/StaffEditor.tsx`, `InventoryEditor.tsx` |
| P1 | Changing a password does not sign out other devices that are already logged in. | A stolen session keeps working after the password is changed. | Invalidate old sessions when the password changes. | `src/app/api/admin/password/change/route.ts` |
| P2 | "Proceed to Pay" takes the customer nowhere useful; there is no payment step. | It looks like a payment option but does nothing. | Remove or disable the button until a real payment flow exists. | `src/app/[restaurant]/_components/Menu/CartPage.tsx` |
| P2 | Saved recipes cannot be seen in the inventory editor, even though they are saved. | Staff cannot review or trust recipe quantities. | Show saved recipe rows and quantities in the existing editor. | `src/app/dashboard/_components/Settings/InventoryEditor.tsx` |
| P2 | The menu editor can add, edit, and hide items, but cannot delete items or manage categories. | Old items and categories cannot be cleaned up. | Add delete/category controls, or clearly limit the editor to hide-only. | `src/app/dashboard/_components/Settings/MenuEditor/MenuEditor.tsx`, `src/app/api/admin/menu/route.ts` |
| P2 | Setup instructions say AI chat works without an API key, but it does not. | New installs get a broken chat with a confusing failure. | Update the setup guide to require one AI provider key. | `README.md`, `src/utils/ai/switcher.ts` |
| P2 | Live updates only work inside a single running server instance. | With more than one server, some users will not see updates until they refresh. | Use a shared event channel, or state clearly that one instance is required. | `src/utils/realtime/bus.ts` |
| P2 | Public site address and app icons are not configured; the app manifest points to missing image files. | Sharing and installing the app can show broken links/icons. | Set the production site address and add the icons, or remove them from the manifest. | `src/utils/seo/constants.ts`, `src/app/manifest.ts`, `public/` |
| P2 | Code-quality checks still fail (821 style/lint errors), and CI treats lint as optional. There are no tests against a real database or a real browser. | Problems can reach production unnoticed. | Fix lint errors, make lint required in CI, and add database and scan-to-kitchen browser tests. | `pnpm check`, `.github/workflows/ci.yml` |

## Fixed since the last audit (removed from the checklist)

- AI chat could be used across restaurants unchecked; it is now locked to the signed-in restaurant and rate-limited.
- Stock release and order state changes were not all-or-nothing; cancel/reject now update together in one transaction.
- Invalid order actions could move orders backwards or out of finished states; these are now rejected.
- Failed dashboard/finance loads were silent or blanked the screen; errors are now shown and cached finance data stays visible.
- Kitchen low-stock alert failures were silent; they now appear on screen.
- Empty or non-JSON success responses could crash the dashboard; they now fall back safely.

## Verification (2026-12-13)

- `pnpm test`: **passed**, 15 files / 57 tests.
- `npx tsc --noEmit`: **passed**.
- `pnpm check`: **failed**, 821 errors.

Not checked: live MongoDB/Docker replica-set run, real browser walkthroughs, accessibility, production deploy, and real AI provider keys. These checks are still required before launch.

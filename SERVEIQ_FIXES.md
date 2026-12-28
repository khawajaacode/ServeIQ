# ServeIQ fix plan

You are fixing a Next.js 16 (App Router, TypeScript, SCSS, Mongoose, next-auth v4) restaurant app.

## Rules

1. Do ONE phase at a time. After each phase, stop, report what changed, and wait for approval.
2. Before fixing, open the file and confirm the problem still exists. Line numbers may have shifted. If a finding is wrong, say so and skip it.
3. For each Critical and High fix, write a failing test first, then fix it.
4. Never delete or weaken a test to make it pass. If a fix changes intended behavior (H4, H7, H8, H9), update that test and say which one and why.
5. After each phase run `pnpm test`, `npx tsc --noEmit` and `pnpm check`. All must pass, or explain what failed before you started.
6. Keep changes small. No unrelated refactors and no new dependencies without asking.
7. One commit per finding ID, e.g. `fix(C2): remove automatic order cancel`.
8. Never run scripts or migrations against a production database.
9. Check `scripts/` (seed, reset, restore) after any schema change.

All paths are under `src/`.

---

## Phase 1: stop customer harm

### C2. Automatic cancel and sign-out
File: `app/[restaurant]/_components/Menu/CartPage.tsx`
- Delete the `useEffect` containing `cancelAndSignout`, and the unused `signOut` import.
- If `order.table` and the `table` query value both exist and differ (compare lowercase), show a notice: "Your open order is at table X". Do not cancel anything.

File: `app/_homepage/LoginSection.tsx`
- "open restaurant menu" must push `/${restaurant.username}?table=${restaurant.table}`.

Test: missing, uppercase or different `?table` never calls `/api/order/cancel`.

### C1 + H1. Credentials and customer identity
File: `utils/helper/authHelper.ts`
- Read every credential through a type check before any query:
  ```ts
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  ```
  Apply to `username`, `kitchen`, `restaurant`, `table`, `phone`, `fname`, `lname`. Passwords must be `typeof === "string"` but NOT trimmed.
- Cap names at 50 characters. Normalize phone to `+923XXXXXXXXX` on the server and reject anything else.
- Do not use `sanitizeFilter` globally; it breaks the existing `$in` and `$gte` queries.

Interim identity (until OTP exists):
- Remove `Customers.findOne({ phone })`. Create a new customer record per sign-in.
- In `models/customer.ts` remove `unique`, `sparse` and `index` from `phone`.
- In `utils/database/connect.ts` add `customers: ["phone_1"]` to `legacyIndexesToDrop`.
- Known tradeoff: after signing out, a guest cannot recover an earlier order. Tell me this in your report.
- Do NOT add an SMS/OTP provider without asking which one.

Tests: `{"$ne": null}` is rejected for every field; a second sign-in with the same phone gets a different customer ID.

---

## Phase 2: authentication

### H2. Rate limit logins
- Create `utils/helper/rateLimit.ts`, based on `isRateLimited` in `app/api/chat/route.ts`.
- Limit restaurant login and `api/admin/password/check` by identifier and by IP (`authorize(cred, req)` gives `req.headers["x-forwarded-for"]`). Suggested: 5 failures per 15 minutes per identifier, 30 per IP.
- Raise the minimum password length to 8 for new passwords only.
- Note in a comment that an in-memory limit covers one instance only.

### H3. Revoke sessions
- Add `tokenVersion: { type: Number, default: 0 }` to Accounts and Kitchens.
- Put `accountID`, `kitchenID` (kitchen only) and `tokenVersion` into the JWT at sign-in.
- In the `jwt` callback, on later requests, reload the record. If it is missing or the version differs, set `token.user = {}` so every role check fails. Tokens without these fields are invalid too. This covers all `getServerSession` callers.
- Increment the version on admin or kitchen password change and kitchen username change.
- Client: sign out after changing your own password, and treat a session with no role as signed out.
- Update the delete-kitchen confirmation text in `StaffEditor.tsx`.

---

## Phase 3: order integrity

Define once in `models/order.ts`: `OPEN_STATES = ["active", "preparing", "ready"]`.

### H4. Cancel after accept
`app/api/order/cancel/route.ts`: if any item has `adminApproved`, throw `{ status: 409 }`.

### H5 + H7. One open order per customer
- `api/order/place`: find the existing order with `state: { $in: OPEN_STATES }` and append to it. Keep its state.
- `api/admin/order/action`: allow `accept` from any open state. If accepting new items on a `ready` order, set it to `preparing`.
- `components/context/Admin.tsx`: Requests = open orders with unapproved items. Active = open orders with approved items. History = `complete`, `reject`, `cancel` only.

### H6. Duplicate orders
- Add a unique index on `{ restaurantID: 1, customer: 1 }` with `partialFilterExpression: { state: { $in: OPEN_STATES }, customer: { $exists: true } }`.
- In `api/order/place`, on error code 11000 retry the whole transaction once.
- WARNING: existing duplicate open orders make index creation fail, and `connectDB` then throws on startup. Write a dry-run script that lists duplicates, and ask me before changing data.

### H8. Stale admin detail pane
- `OrderList.tsx`, `OrderHistory.tsx`: keep only the selected ID in state; derive the order from the list on each render.
- `accept` and `reject` must send `productIDs` (the line `_id`s on screen). The server requires them and changes only those lines. Update `orderAction` in `Admin.tsx`.

### H9. Billing unapproved items
`complete` must return 409 if any line is unapproved.

### H10. Restore exactly what was reserved
- Add to each order line: `reserved: { type: [{ ingredientID: ObjectId, quantity: Number }], default: undefined }`. `default: undefined` matters, so old orders can be told apart.
- When placing, store each line's requirement. When cancelling or rejecting, release the stored values.
- Only for old lines with no `reserved` field on orders with `stockReserved: true`, fall back to the recipe calculation.

### M3 + M4. Order input
- Max 50 lines, quantity 1 to 99, merge duplicate IDs, load menu items with one `$in` query.
- Confirm the session's table still exists on every order. Block table delete or rename while it has open orders.

Tests (real replica set if possible): parallel placement, reorder while preparing, cancel after accept, complete with unapproved items, recipe edit then cancel.

---

## Phase 4: inventory, menu, chat

### H11 + H12. Inventory
`api/admin/inventory/route.ts` and `InventoryEditor.tsx`:
- With `id`: `findOneAndUpdate({ _id: id, restaurantID, stock: expectedStock }, ..., { upsert: false })`. The client sends `expectedStock` (the value it was showing). No match returns 409, or 404 if the ingredient doesn't exist.
- Without `id`: `create()`. A duplicate name returns 409.
- Clear the row's draft from `values` after a successful save or a 409, then refetch.
- Validate `body` is an object and `name`/`unit` are strings.

### H13. Hidden items get published
`api/admin/menu/route.ts`: on update, change `hidden` only if the request included it. New items keep the default `false`.

### H14. AI invents facts
`utils/ai/prompt.ts`: remove rule 5 and the forbidden-phrases list. Replace with: answer only from the menu data given; never state ingredients, allergens or nutrition that are not listed; tell the customer to confirm allergies with staff.

### H15. Chat breaks after a few messages
`utils/hooks/useChat.ts`: before sending, drop error and empty messages, cut each to 2000 characters, and keep only the last 10 (including the new one).
Test: 15 exchanges plus a recommendation-only reply still works.

---

## Phase 5: data exposure and errors

- M1 `api/menu`: return an explicit allow-list (`username`, `profile`, visible `menus`). No email or timestamps. Do not return the table list; validate one table with `?table=` and return a boolean, then update `OrderPage.tsx`.
- M2 `api/events`: customers get only `order.*` events for their own order. No inventory events. Add `customerID` to the published payload for filtering and don't forward it.
- M7 `utils/helper/common.ts`: return the message only for errors the app threw with a `status`. Duplicate key is 409, CastError and ValidationError are 400, anything else is a generic 500 logged on the server. Change thrown strings in `passwordHelper.ts` and `throw new Error` in `models/menu.ts` to `{ message, status: 400 }`. Validate IDs and body types in every admin route.
- M13 chat: add per-IP and per-restaurant limits.
- M15 `utils/realtime/bus.ts`: wrap each listener in try/catch. Leave a comment that multi-instance deploys need shared pub/sub.

## Phase 6: UI and accessibility

`xtreme-ui` facts (checked in its source): `Button` drops `aria-label` and renders no HTML `type`; `Textfield` drops `aria-label` and `required`.
- M8: in `StaffEditor`, `TableEditor` and `Finance` modals, make cancel a native `<button type="button">`. Test that Enter saves.
- M9: icon-only and inventory controls need accessible names. Use native elements or a small wrapper.
- M10: replace clickable `div`/`p` elements with buttons in `NavSideBar`, `NavTopBar`, `OrdersCard`, `MenuEditor`, `Collapsible`, `MenuCard`.
- M11 `[restaurant]/_components/PageContainer.tsx`: check `response.ok` and `Array.isArray` before `setReviews`.
- M12 `MenuCard.tsx`: use `clsx(classList, !inView && "blank")`.
- M6 `CartPage.tsx`: show the "waiting for approval" status without hiding newly selected items.

## Phase 7: remaining items

- M5: "Proceed to Pay" submits an empty order. ASK me whether to build payment or relabel it "Ask for bill".
- M14: covered by phone normalization in Phase 1; confirm.
- M16: block a second salary expense for the same staff member and month (unique index).
- M17: `netProfit = sales - expenseTotal`; show tax separately. Update the finance test.
- M18 `KitchenDisplay.tsx`: beep when a newly approved item appears, not on order creation.
- Kitchen username: lowercase at login. Redirect by session role, not leftover input.
- Login: clear the looked-up profile when the email changes.
- `Finance.tsx` `today()`: use the `Asia/Karachi` date.
- Admin order list: paginate history; send the kitchen no customer phone or email.
- Reviews: paginate; require a completed order.
- `api/baseProfile`: rate limit.
- `OrderPage.tsx`: ask before signing out a customer who visits another restaurant.
- `logout/page.tsx`: redirect home if already signed out.
- `seo/constants.ts`: fail the production build if `NEXT_PUBLIC_SITE_URL` is unset.

## Final report
List every finding ID as fixed, skipped (with reason) or waiting on my decision.

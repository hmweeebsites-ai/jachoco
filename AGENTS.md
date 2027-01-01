<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Storefront pages read through public server functions in `src/lib/store.functions.ts`; the dashboard under `src/routes/_authenticated/admin*` is browser-only and reads/writes with the signed-in Supabase client, so row-level security is the access check. Why: admin tables have admin-only policies, and this keeps one enforcement point.
- Prices and totals are computed only by the `price_order` database function, and orders are written by `create_order` through `place_order`; keep `unitPrice` in `src/lib/pricing.ts` (display only) in step. Why: anyone with the public key can call the functions, so no price may come from outside, and stock, discount use and the order change together. A retry before payment updates the same order, matched by the browser's private `checkout_key` (rule in `src/lib/checkout-retry.ts`), never by phone alone, so nobody can take over another person's order.
- Every user-facing string is written with `tr(english, arabic)` from `useLang()`; data has `_en`/`_ar` column pairs read with `pick()`. Why: the whole site is bilingual with RTL.
- Shop pictures live in the private `media` bucket (`products`, `categories`, `home`, `brand`), where a storage policy lets the publishable key fetch a file but not list folders, served through `/api/public/media/*`; built-in artwork is imported from `src/assets`. Why: public buckets are blocked, and hosts outside Lovable lack the service role key and `/__l5e` addresses.
- No dark theme; colours come from the brand tokens in `src/styles.css`.
- Files a customer uploads (tray logos) go through the `uploadCustomerLogo` server function into `media/customer-logos/`, are type-checked by their first bytes and stored under a one-time approved name, are never served by `/api/public/media/*`, and are opened by the admin through a signed link. Why: visitors have no open storage access and customer files are private.
- Alerts are created only by database triggers calling `emit_notification` (one row per event key), and pushes and emails are sent only by `dispatchNotifications` in `src/lib/notify.server.ts` from claimed `notification_deliveries` rows. Why: one place decides duplicates and retries, and an alert can never block an order.
- Web Push signing keys are derived on the server from the `VAPID_SEED` secret, and admin pushes go only to devices whose user still has the admin role. Why: no private key sits in the database, and order details never reach anyone else.
- Card payments go through `src/lib/ziina.server.ts` only (live Ziina API, never test mode); an order is marked paid only by the `apply_payment_result` database function (reached through `server_action`) after the payment was read from Ziina, and `payments` allows one open attempt per order. The methods offered at checkout are listed in `CHECKOUT_PAYMENT_METHODS` in `src/lib/checkout-schema.ts`, and enforced by `place_order`. Why: returning from the payment page proves nothing, and a retry must never create a second charge or order.
- Shop, order and payment code uses the publishable key (`src/lib/server-db.server.ts`) and narrow `SECURITY DEFINER` functions, never the service role key; anything that records money or approves an upload goes through `server_action`, which needs a key derived from `ZIINA_API_KEY`; the Ziina webhook secret is derived from it too. Why: the site also runs on hosts without the service role key, and visitors hold the publishable key, so tables stay closed to it.

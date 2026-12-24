# Development log

## 24 December 2026: Ziina payment retry failure

**Status: not fixed yet.** Customers still cannot reach Ziina's payment page until the shop's Ziina account can receive money. No successful payment has been verified.

This file did not exist before, so it starts with this entry.

### Request (exact text)

````markdown

Investigate and fix the Ziina payment retry failure on the existing JA Chocolicious website.

CURRENT ISSUE:
Customers reach the "Your order is waiting for payment" page. When they click "Try again", the website displays:
"The payment page could not be opened. Please try again."

The customer never reaches Ziina's secure payment page.

TASKS:
1. Trace the complete retry-payment flow from the button click to the backend and Ziina API.
2. Inspect backend logs, API responses, payment intent creation and redirect_url handling.
3. Identify the exact root cause before making changes.
4. Fix the issue so clicking "Try again" correctly creates or retrieves a valid payment session and opens Ziina's secure checkout page.
5. Ensure the payment amount matches the original unpaid order.
6. Reuse the existing order. Never create duplicate orders or duplicate charges when retrying.
7. Verify payment status server-side using Ziina's official API and verified webhook events.
8. Keep unpaid orders unpaid until payment is genuinely confirmed.
9. Handle expired links, failed requests and network errors with clear customer messages and a working retry option.
10. Test the complete flow on mobile and desktop.

SECURITY:
- Keep all API credentials server-side.
- Never expose secrets or sensitive payment data in frontend code or logs.
- Do not bypass Ziina authentication or payment verification.

IMPORTANT:
- Preserve the existing website design, products, checkout and working functionality.
- Do not replace Ziina or switch payment providers.
- Do not use fake successful payments or test-only fixes.
- Use the existing live integration and official Ziina API documentation.
- Do not claim the issue is fixed until a real successful payment flow has been verified.

DOCUMENTATION:
Update the existing DEVELOPMENT_LOG.md with this exact prompt, the diagnosed root cause, actual code changes, test results and genuine before-and-after screenshots. Clearly identify anything that remains unverified.

Do not rebuild the website. Fix the existing payment integration only.
````

### Root cause

Ziina refuses to create the payment (`POST /api/payment_intent`, HTTP 400):

```json
{"code":"RECIPIENT_NOT_ACTIVE_WALLET","message":"A user you are attempting to transfer to is inactive. Please try again with an active user."}
```

- The account that receives the money (the one the access key belongs to) is not active to receive payments. Ziina's [custom integration requirements](https://docs.ziina.com/business/other-platforms) say onboarding must be completed and the account verified.
- It affects the first payment too, not only retries. Saved payment attempts for JA-1002, JA-1003 and JA-1004 all ended without a Ziina payment. The exact Ziina message was confirmed in the server logs for the JA-1004 attempts; older logs were no longer available.
- Which account the key belongs to, and why it is inactive, could not be read: Ziina's account endpoint works only with OAuth sign-in.

### Flow traced

1. "Try again" in `OrderPayment.tsx` calls the `payOrder` server function.
2. `startPayment` (`ziina.server.ts`) loads the unpaid order by its private link and reuses an open payment if there is one.
3. Otherwise it records an attempt for the same order and calls Ziina with the order total in fils (AED 20 = 2000).
4. Ziina answers 400, so there is no `redirect_url` to open. The attempt is closed as failed.

### Code changes

- Ziina's error code is now saved with the failed attempt (before: only `API`).
- An account refusal (`RECIPIENT_NOT_ACTIVE_WALLET`, or a rejected key) shows the customer a lasting message with a WhatsApp link instead of a passing "please try again". "Try again" stays available.
- Other failure messages also stay on the page instead of disappearing.
- Returning with the phone's Back button no longer leaves the page on the loading spinner.
- Dashboard: the Ziina panel and the order's payment records explain the refusal. "Card payment is working" now reads "Card payment is set up".

Unchanged: amount calculation, order reuse, one open payment per order, server-side verification, webhook signature check, checkout.

### Test results

| Check | Result |
| --- | --- |
| Real "Try again" against Ziina, before the change (desktop, mobile) | Refused; generic message |
| Real "Try again" against Ziina, after the change (desktop, mobile, mobile Arabic; preview) | Still refused; clear message and WhatsApp link; no sideways scrolling |
| Amount sent matches the order | AED 20 order, 2000 fils recorded |
| Retries create no new order | Attempts added to JA-1004 only; order still unpaid |
| Forged webhook to jachocolicious.com | Rejected with 401 |
| Automated tests | 60 passed (Back-button and message tests use a stand-in for Ziina) |
| Build and type check | OK |

### Screenshots

These are real screenshots of the preview with the live Ziina key. They are cut off above the customer details.

Before, desktop and mobile:

![Before, desktop](docs/payment-retry/before-desktop.png)
![Before, mobile](docs/payment-retry/before-mobile.png)

After, desktop, mobile and Arabic mobile:

![After, desktop](docs/payment-retry/after-desktop.png)
![After, mobile](docs/payment-retry/after-mobile.png)
![After, Arabic mobile](docs/payment-retry/after-mobile-ar.png)

### Not verified

- Opening Ziina's payment page, a successful payment, the return to the site and a real webhook from Ziina.
- What Ziina does with an expired payment link.
- The new dashboard wording (not opened signed in).
- The changes on the published site (needs publishing).

### What the owner needs to do

1. In the Ziina app, open the business account and complete any pending verification, or ask support@ziina.com why it returns `RECIPIENT_NOT_ACTIVE_WALLET`.
2. If the access key came from a different Ziina account, create a key from the verified one, replace it, and connect Ziina again in Website & settings.
3. Publish, then pay one order with a real card and check that it shows Paid.

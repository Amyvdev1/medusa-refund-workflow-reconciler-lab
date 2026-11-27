# Refund and compensation workflow reconciler lab for Medusa v2

Independent engineering lab by Amy Villa. **Not affiliated with or endorsed by Medusa.** It cites public issues and status updates by link; the reporters and maintainers did that work, and this repository does not claim to have discovered any of it. The goal is the fix side: reconciliation, safe repair and regression tests.

> **This is a model, not Medusa's product.** The code here re-creates the failure path *as it is described in the public sources below*, plus a read-only reconciler and a guarded alternative. Nothing in this repository was run against Medusa's code, service, API or infrastructure. Numbers below are measurements of this model, not of Medusa.

## The problem (public sources, checked 27 Nov 2026)

| What the source describes | Source | Date (UTC) | Status on 27 Nov 2026 |
|---|---|---|---|
| #17947 refundPaymentWorkflow refunds at the payment provider before creating the order credit line; with an active order change the API returns 400 after the refund already executed (v2.22.1) | [link](https://github.com/medusajs/medusa/issues/17947) | 2026-11-21 | OPEN |
| #17948 compensatePaymentIfNeededStep refunds the captured payment, then re-creates the payment session | [link](https://github.com/medusajs/medusa/issues/17948) | 2026-11-21 | OPEN |
| #17945 processPaymentWorkflow locks an unrelated cart when the webhook's session_id points to a deleted session | [link](https://github.com/medusajs/medusa/issues/17945) | 2026-11-21 | CLOSED (completed 2026-11-23) |
| #17933 Order discount counted twice after a confirmed order change is rolled back and retried | [link](https://github.com/medusajs/medusa/issues/17933) | 2026-11-20 | CLOSED (completed 2026-11-23) |

In the payment workflows, money moves before validation and compensation leaves the system in a different state than intended. A refund executes at the provider and then the API answers 400 (#17947). A full compensation refund re-creates a live payment session (#17948).

## What this lab models
`payment-flows.ts` models the step order described in #17947 and #17948 (as reported vs. guarded: validate first, provider call with an idempotency key, credit line in the same unit; no session re-creation after a full refund). `reconcile.ts` compares provider refunds with order credit lines and refunded payments with live cart sessions.

Approach, in three parts (the same pattern as the [Inngest Run Integrity Auditor](https://github.com/Amyvdev1/inngest-run-integrity-audit)):
1. **Reproduce** the described failure deterministically (seeded, no network beyond 127.0.0.1).
2. **Reconcile** read-only: compare what was accepted or promised with what actually happened, and sort every item into named buckets.
3. **Repair safely** where it applies: a deduplicated plan pinned to a SHA-256 digest, approved by someone other than the proposer, with an expiry, and idempotent when applied again.

## Run it
Requirements: Node.js 23.6 or newer (runs TypeScript directly; no npm install). No credentials, accounts or containers.

```bash
node --test lab.test.ts && node run-lab.ts
```
Outputs land in `results/` (`test-output.txt`, `run-output.txt`, `measurements.json`). The committed copies are from the run on 27 Nov 2026.

## Measured results (this model, 27 Nov 2026)
- 6/6 tests pass (3 negative: normal refund not flagged, guarded retry after a lost response refunds once, active session on an uncaptured cart not flagged).
- 1,000 refunds of $15 with an assumed 8% of orders holding an active order change (same seeded workload for both modes): as reported, 71 returned HTTP 400 after the money left, leaving 71 refunds ($1,065.00) with no credit line. Guarded: the same 71 requests got 400 with 0 refunds executed.
- 200 carts with 27 failing after capture: as reported, 27 payment sessions re-created after a full refund; guarded, 0.

## Tests, including negative tests
6 tests in total. Negative tests (things that must **not** be flagged, or must be refused):
- `lab.test.ts`: NEGATIVE: normal refund with credit line is not flagged
- `lab.test.ts`: NEGATIVE: guarded retry of the same refund does not refund twice
- `lab.test.ts`: NEGATIVE: active session on an un-captured cart is not flagged

## NOT TESTED
- Not run against @medusajs/core-flows, a Medusa server or any payment provider.
- The 8% active-order-change rate is an assumption for the demo.
- Not run against Medusa's product, staging or production in any form.

## Related work
- [Inngest Run Integrity Auditor](https://github.com/Amyvdev1/inngest-run-integrity-audit): the same reconcile-and-safe-replay pattern, measured against a real self-hosted Inngest server ([case study](https://amy-villa-signal-gallery.vercel.app/projects/inngest-run-integrity-audit)).

## License
MIT. See `LICENSE`.

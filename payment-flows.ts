// Model of the step ordering described in medusajs/medusa#17947 and #17948 (v2.22.1). Not Medusa code.
// #17947 refundPaymentWorkflow: provider refund runs first; a later validation (active order change) fails with 400,
//        but the money has already left and no order credit line exists.
// #17948 compensatePaymentIfNeededStep: after capture, a failed cart completion refunds the payment and then
//        re-creates a payment session for the cart.
export interface Provider { refunds: { id: string; paymentId: string; amount: number; key?: string }[] }
export interface Order { id: string; activeChange: boolean; creditLines: { refundId: string; amount: number }[] }
export interface Payment { id: string; orderId: string; captured: number; refunded: number }
export interface Cart { id: string; sessions: { id: string; status: "active" | "canceled" }[]; completedOrder?: string }

export class HttpError extends Error { status: number; constructor(s: number, m: string) { super(m); this.status = s; } }

export function refundPayment(mode: "as_reported" | "guarded", p: Payment, o: Order, amount: number, prov: Provider): void {
  const key = `refund:${p.id}:${p.refunded + amount}`;
  if (mode === "guarded") {
    // validate first, then provider call with idempotency key, then credit line in the same unit
    if (o.activeChange) throw new HttpError(400, "Order already has an existing active order change");
    if (!prov.refunds.find(r => r.key === key)) prov.refunds.push({ id: `re_${prov.refunds.length}`, paymentId: p.id, amount, key });
    const r = prov.refunds.find(r => r.key === key)!;
    p.refunded += amount; o.creditLines.push({ refundId: r.id, amount }); return;
  }
  prov.refunds.push({ id: `re_${prov.refunds.length}`, paymentId: p.id, amount });   // step 1: provider refund
  p.refunded += amount;
  if (o.activeChange) throw new HttpError(400, "Order already has an existing active order change"); // later step fails
  o.creditLines.push({ refundId: prov.refunds.at(-1)!.id, amount });
}

export function completeCartFailsAfterCapture(mode: "as_reported" | "guarded", c: Cart, p: Payment, prov: Provider): void {
  // capture happened; order creation fails -> compensation
  prov.refunds.push({ id: `re_${prov.refunds.length}`, paymentId: p.id, amount: p.captured, key: `comp:${p.id}` });
  p.refunded = p.captured;
  c.sessions.forEach(s => (s.status = "canceled"));
  if (mode === "as_reported") c.sessions.push({ id: `ps_${c.sessions.length}`, status: "active" }); // resurrected session
}

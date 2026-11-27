import { writeFileSync } from "node:fs";
import { refundPayment, completeCartFailsAfterCapture, type Provider, type Order, type Payment, type Cart } from "./payment-flows.ts";
import { reconcile } from "./reconcile.ts";
let seed = 17947; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const out: any = {};
for (const mode of ["as_reported", "guarded"] as const) {
  seed = 17947; // same workload for both modes
  const prov: Provider = { refunds: [] }; const orders: Order[] = []; const pays: Payment[] = []; let http400 = 0;
  for (let i = 0; i < 1000; i++) {
    const o: Order = { id: `o${i}`, activeChange: rnd() < 0.08, creditLines: [] }; const p: Payment = { id: `pay${i}`, orderId: o.id, captured: 5000, refunded: 0 };
    orders.push(o); pays.push(p);
    try { refundPayment(mode, p, o, 1500, prov); } catch { http400++; }
  }
  const carts: { cart: Cart; paymentId: string }[] = [];
  for (let i = 0; i < 200; i++) {
    const p: Payment = { id: `cp${i}`, orderId: "", captured: 5000, refunded: 0 }; pays.push(p);
    const c: Cart = { id: `cart${i}`, sessions: [{ id: "ps_0", status: "active" }] }; carts.push({ cart: c, paymentId: p.id });
    if (rnd() < 0.1) completeCartFailsAfterCapture(mode, c, p, prov); else { c.completedOrder = `ord_${i}`; }
  }
  const r = reconcile(prov, orders, pays, carts);
  out[mode] = { refund_requests: 1000, http_400_returned: http400, refunds_without_credit_line: r.R_refund_without_credit_line.length,
    unrecorded_refund_cents: r.R_refund_without_credit_line.length * 1500, carts_failed_after_capture_of_200: carts.filter(x => !x.cart.completedOrder).length,
    resurrected_sessions_after_full_refund: r.S_session_resurrected.length };
}
writeFileSync("results/measurements.json", JSON.stringify(out, null, 2)); console.log(JSON.stringify(out, null, 2));

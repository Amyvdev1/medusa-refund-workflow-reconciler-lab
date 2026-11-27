// Read-only reconciler: provider refunds vs order credit lines; refunded payments vs live cart sessions.
import type { Provider, Order, Payment, Cart } from "./payment-flows.ts";

export function reconcile(prov: Provider, orders: Order[], payments: Payment[], carts: { cart: Cart; paymentId: string }[]) {
  const credited = new Set(orders.flatMap(o => o.creditLines.map(c => c.refundId)));
  const payOrder = new Map(payments.map(p => [p.id, p.orderId]));
  const R_refund_without_credit_line = prov.refunds.filter(r => payOrder.get(r.paymentId) && !r.key?.startsWith("comp:") && !credited.has(r.id)).map(r => r.id);
  const S_session_resurrected = carts.filter(({ cart, paymentId }) => {
    const p = payments.find(x => x.id === paymentId)!;
    return p.refunded >= p.captured && p.captured > 0 && !cart.completedOrder && cart.sessions.some(s => s.status === "active");
  }).map(x => x.cart.id);
  return { R_refund_without_credit_line, S_session_resurrected };
}

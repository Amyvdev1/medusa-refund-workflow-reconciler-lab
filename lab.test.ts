import { test } from "node:test";
import assert from "node:assert/strict";
import { refundPayment, completeCartFailsAfterCapture, type Provider, type Order, type Payment, type Cart } from "./payment-flows.ts";
import { reconcile } from "./reconcile.ts";

const setup = (activeChange: boolean) => {
  const prov: Provider = { refunds: [] }; const o: Order = { id: "o1", activeChange, creditLines: [] };
  const p: Payment = { id: "pay1", orderId: "o1", captured: 5000, refunded: 0 }; return { prov, o, p };
};

test("#17947 as reported: 400 returned, but provider refund exists with no credit line -> flagged", () => {
  const { prov, o, p } = setup(true);
  assert.throws(() => refundPayment("as_reported", p, o, 1000, prov), /active order change/);
  assert.equal(prov.refunds.length, 1);
  assert.deepEqual(reconcile(prov, [o], [p], []).R_refund_without_credit_line, ["re_0"]);
});

test("#17947 guarded: validation first, no money moves on 400", () => {
  const { prov, o, p } = setup(true);
  assert.throws(() => refundPayment("guarded", p, o, 1000, prov));
  assert.equal(prov.refunds.length, 0);
});

test("NEGATIVE: normal refund with credit line is not flagged", () => {
  const { prov, o, p } = setup(false);
  refundPayment("as_reported", p, o, 1000, prov);
  assert.deepEqual(reconcile(prov, [o], [p], []).R_refund_without_credit_line, []);
});

test("NEGATIVE: guarded retry of the same refund does not refund twice", () => {
  const { prov, o, p } = setup(false);
  refundPayment("guarded", p, o, 1000, prov); p.refunded -= 1000; o.creditLines.pop(); // simulate lost response, then retry
  refundPayment("guarded", p, o, 1000, prov);
  assert.equal(prov.refunds.length, 1);
});

test("#17948 as reported: refunded payment + resurrected active session -> flagged; guarded -> clean", () => {
  for (const [mode, expected] of [["as_reported", ["cart1"]], ["guarded", []]] as const) {
    const prov: Provider = { refunds: [] }; const p: Payment = { id: "pay1", orderId: "", captured: 5000, refunded: 0 };
    const c: Cart = { id: "cart1", sessions: [{ id: "ps_0", status: "active" }] };
    completeCartFailsAfterCapture(mode, c, p, prov);
    assert.deepEqual(reconcile(prov, [], [p], [{ cart: c, paymentId: "pay1" }]).S_session_resurrected, expected);
  }
});

test("NEGATIVE: active session on an un-captured cart is not flagged", () => {
  const p: Payment = { id: "pay2", orderId: "", captured: 0, refunded: 0 };
  const c: Cart = { id: "cart2", sessions: [{ id: "ps_0", status: "active" }] };
  assert.deepEqual(reconcile({ refunds: [] }, [], [p], [{ cart: c, paymentId: "pay2" }]).S_session_resurrected, []);
});

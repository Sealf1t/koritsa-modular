const crypto = require('crypto');
const pool = require('../../config/database');
const { getProvider } = require('./payment.provider');

async function startPayment(order) {
  const paymentId = crypto.randomUUID();
  const currency = process.env.PAYMENT_CURRENCY || 'RUB';
  await pool.query(
    'INSERT INTO payments(id,order_id,amount_kopecks,currency) VALUES($1,$2,$3,$4)',
    [paymentId, order.id, order.total, currency]
  );
  try {
    const result = await getProvider().createPayment({
      paymentId, orderId: order.id, amountKopecks: order.total, currency
    });
    await pool.query(
      `UPDATE payments SET provider_payment_id=$1, confirmation_url=$2, provider_payload=$3, updated_at=NOW()
       WHERE id=$4`,
      [result.providerPaymentId, result.confirmationUrl, JSON.stringify(result.raw), paymentId]
    );
    return { id: paymentId, confirmationUrl: result.confirmationUrl };
  } catch (err) {
    await pool.query("UPDATE payments SET status='failed', updated_at=NOW() WHERE id=$1", [paymentId]);
    await pool.query("UPDATE orders SET status='payment_failed', updated_at=NOW() WHERE id=$1", [order.id]);
    throw err;
  }
}

async function applyPaymentEvent(event) {
  const paymentId = event.payment_id || event.metadata?.payment_id;
  const orderId = event.order_id || event.metadata?.order_id;
  if (!paymentId || !orderId) throw new Error('Webhook missing payment_id/order_id');
  const succeeded = event.event === 'payment.succeeded' || event.status === 'succeeded';
  const failed = event.event === 'payment.failed' || event.status === 'failed';
  if (!succeeded && !failed) return;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const p = await client.query('SELECT * FROM payments WHERE id=$1 AND order_id=$2 FOR UPDATE', [paymentId, orderId]);
    if (!p.rowCount) throw new Error('Payment not found');
    if (p.rows[0].status === 'succeeded') { await client.query('COMMIT'); return; }
    const status = succeeded ? 'succeeded' : 'failed';
    await client.query('UPDATE payments SET status=$1, provider_payload=$2, updated_at=NOW() WHERE id=$3',
      [status, JSON.stringify(event), paymentId]);
    await client.query('UPDATE orders SET status=$1, updated_at=NOW() WHERE id=$2',
      [succeeded ? 'paid' : 'payment_failed', orderId]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally { client.release(); }
}
module.exports = { startPayment, applyPaymentEvent };

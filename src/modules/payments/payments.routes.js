const router = require('express').Router();
const crypto = require('crypto');
const pool = require('../../config/database');
const { requireAuth, verifyCsrf } = require('../../middleware/security');
const { createOrder } = require('../orders/orders.service');
const { startPayment, applyPaymentEvent } = require('./payments.service');
const { verifyWebhook } = require('./payment.provider');

router.post('/checkout', requireAuth, verifyCsrf, async (req, res, next) => {
  try {
    const order = await createOrder(req.session.user.id, req.session.cart || {});
    const payment = await startPayment(order);
    req.session.cart = {};
    res.redirect(payment.confirmationUrl);
  } catch (err) {
    if (err.message === 'Корзина пуста') return res.status(400).send(err.message);
    next(err);
  }
});

// Test-only page: available only in mock mode. Never expose this route in a live gateway flow.
router.get('/payments/mock/:paymentId', requireAuth, async (req, res, next) => {
  if (process.env.PAYMENT_PROVIDER !== 'mock') return res.sendStatus(404);
  try {
    const result = await pool.query(
      `SELECT p.id,p.order_id,p.amount_kopecks,o.user_id
       FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.id=$1`,
      [req.params.paymentId]
    );
    const p = result.rows[0];
    if (!p || String(p.user_id) !== String(req.session.user.id)) return res.sendStatus(404);
    res.render('payments/mock', { payment: p });
  } catch (err) { next(err); }
});
router.post('/payments/mock/:paymentId/complete', requireAuth, verifyCsrf, async (req, res, next) => {
  if (process.env.PAYMENT_PROVIDER !== 'mock') return res.sendStatus(404);
  try {
    const result = await pool.query(
      `SELECT p.id,p.order_id,o.user_id FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.id=$1`,
      [req.params.paymentId]
    );
    const p = result.rows[0];
    if (!p || String(p.user_id) !== String(req.session.user.id)) return res.sendStatus(404);
    await applyPaymentEvent({ event: 'payment.succeeded', payment_id: p.id, order_id: p.order_id, status: 'succeeded', test: true });
    res.redirect('/payments/success?order_id=' + encodeURIComponent(p.order_id));
  } catch (err) { next(err); }
});
router.get('/payments/success', requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query('SELECT id,status,total_kopecks,created_at FROM orders WHERE id=$1 AND user_id=$2',
      [req.query.order_id, req.session.user.id]);
    if (!result.rowCount) return res.sendStatus(404);
    res.render('payments/success', { order: result.rows[0] });
  } catch (err) { next(err); }
});
router.get('/payments/return', requireAuth, (req, res) => {
  res.redirect('/dashboard');
});
module.exports = router;

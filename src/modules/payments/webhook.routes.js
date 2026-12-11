const router = require('express').Router();
const express = require('express');
const { verifyWebhook } = require('./payment.provider');
const { applyPaymentEvent } = require('./payments.service');

// Raw bytes are required: parsing and re-serializing JSON changes the signed payload.
router.post('/payments/webhook', express.raw({ type: 'application/json', limit: '32kb' }), async (req, res) => {
  const rawBody = req.body;
  const signature = req.get('X-Payment-Signature');
  if (!Buffer.isBuffer(rawBody) || !verifyWebhook(rawBody, signature)) {
    return res.status(401).send('Invalid webhook signature');
  }
  try {
    const event = JSON.parse(rawBody.toString('utf8'));
    await applyPaymentEvent(event);
    return res.sendStatus(200);
  } catch (err) {
    console.error('Webhook processing failed:', err.message);
    return res.sendStatus(400);
  }
});
module.exports = router;

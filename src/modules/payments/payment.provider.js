const crypto = require('crypto');

class MockProvider {
  async createPayment({ paymentId, orderId, amountKopecks, currency }) {
    return {
      providerPaymentId: `mock_${paymentId}`,
      confirmationUrl: `${process.env.APP_URL}/payments/mock/${paymentId}`,
      raw: { mode: 'mock', orderId, amountKopecks, currency }
    };
  }
}

class CustomHttpProvider {
  async createPayment({ paymentId, orderId, amountKopecks, currency }) {
    if (!process.env.PAYMENT_API_URL || !process.env.PAYMENT_API_TOKEN) {
      throw new Error('Не настроены PAYMENT_API_URL и PAYMENT_API_TOKEN');
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Number(process.env.PAYMENT_TIMEOUT_MS || 10000));
    try {
      const response = await fetch(new URL(process.env.PAYMENT_CREATE_PATH || '/payments', process.env.PAYMENT_API_URL), {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.PAYMENT_API_TOKEN}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': paymentId
        },
        body: JSON.stringify({
          merchant_order_id: orderId,
          amount: (amountKopecks / 100).toFixed(2),
          currency,
          description: `Заказ кофейни «Корица» ${orderId}`,
          return_url: `${process.env.APP_URL}/payments/return?order_id=${encodeURIComponent(orderId)}`,
          metadata: { payment_id: paymentId, order_id: orderId }
        }),
        signal: controller.signal
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`Платёжный API вернул HTTP ${response.status}`);
      // Контракт адаптера: провайдер должен вернуть id и confirmation_url.
      if (!data.id || !data.confirmation_url) throw new Error('Ответ провайдера должен содержать id и confirmation_url');
      return { providerPaymentId: String(data.id), confirmationUrl: String(data.confirmation_url), raw: data };
    } finally { clearTimeout(timeout); }
  }
}

function getProvider() {
  return process.env.PAYMENT_PROVIDER === 'custom_http' ? new CustomHttpProvider() : new MockProvider();
}

function verifyWebhook(rawBody, signature) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature).replace(/^sha256=/, ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { getProvider, verifyWebhook };

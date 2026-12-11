const crypto = require('crypto');
const pool = require('../../config/database');
const { catalog } = require('../cart/cart.routes');
const { rublesToKopecks } = require('../../lib/money');

async function createOrder(userId, cart) {
  const items = Object.entries(cart || {}).map(([name, quantity]) => {
    const product = catalog.get(name);
    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) throw new Error('Некорректная корзина');
    return { name, quantity, unit: rublesToKopecks(product.price) };
  });
  if (!items.length) throw new Error('Корзина пуста');

  const subtotal = items.reduce((sum, item) => sum + item.unit * item.quantity, 0);
  const discount = Math.round(items.reduce((sum, item) => {
    const p = catalog.get(item.name);
    const eligible = /кофе|латте|раф|мокко|американо|эспрессо|колд брю|фильтр|чай|матча|круассан|чизкейк|брауни|корзинка|синнабон/i.test(p.name);
    return sum + (eligible ? item.unit * item.quantity : 0);
  }, 0) * 0.05);
  const total = subtotal - discount;
  const orderId = crypto.randomUUID();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO orders(id,user_id,subtotal_kopecks,discount_kopecks,total_kopecks)
       VALUES($1,$2,$3,$4,$5)`,
      [orderId, userId, subtotal, discount, total]
    );
    for (const item of items) {
      await client.query(
        'INSERT INTO order_items(order_id,product_name,unit_price_kopecks,quantity) VALUES($1,$2,$3,$4)',
        [orderId, item.name, item.unit, item.quantity]
      );
    }
    await client.query('COMMIT');
    return { id: orderId, subtotal, discount, total };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally { client.release(); }
}
module.exports = { createOrder };

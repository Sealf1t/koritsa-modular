const pool = require('../../config/database');

// Считаем только оплаченные заказы. Результат кэшируем на 60 секунд, чтобы главная не нагружала базу.
let cache = { at: 0, rows: [] };
async function getPopularProducts(limit = 10) {
  if (Date.now() - cache.at > 60 * 1000) {
    const r = await pool.query(`
      SELECT i.product_name AS name, SUM(i.quantity)::int AS total
      FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.status IN ('paid','preparing','ready','completed')
      GROUP BY i.product_name
      ORDER BY total DESC, name
      LIMIT 30`);
    cache = { at: Date.now(), rows: r.rows };
  }
  return cache.rows.slice(0, limit);
}
module.exports = { getPopularProducts };

const router = require('express').Router();
const pool = require('../../config/database');
const { verifyCsrf, requireAdmin } = require('../../middleware/security');
const { getPopularProducts } = require('../stats/stats.service');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ['pending_payment', 'paid', 'payment_failed', 'cancelled', 'preparing', 'ready', 'completed'];
// Разрешённые переходы статуса (возвратов денег здесь нет, поэтому оплаченный заказ отменить нельзя)
const NEXT = {
  pending_payment: { to: 'cancelled', label: 'Отменить' },
  paid: { to: 'preparing', label: 'Взять в работу' },
  preparing: { to: 'ready', label: 'Готов' },
  ready: { to: 'completed', label: 'Выдан' }
};
const TZ = process.env.SHOP_TZ || 'Europe/Moscow'; // часовой пояс для «сегодня»

router.use(requireAdmin, (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.get('/', async (req, res, next) => {
  try {
    const stats = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status IN ('paid','preparing','ready','completed')
          AND created_at >= date_trunc('day', NOW() AT TIME ZONE $1) AT TIME ZONE $1) AS orders_today,
        COALESCE(SUM(total_kopecks) FILTER (WHERE status IN ('paid','preparing','ready','completed')
          AND created_at >= date_trunc('day', NOW() AT TIME ZONE $1) AT TIME ZONE $1), 0) AS revenue_today,
        COUNT(*) FILTER (WHERE status IN ('paid','preparing','ready')) AS active,
        COALESCE(SUM(total_kopecks) FILTER (WHERE status IN ('paid','preparing','ready','completed')), 0) AS revenue_total
      FROM orders`, [TZ]);
    const users = await pool.query('SELECT COUNT(*) AS n FROM users');
    const s = Object.fromEntries(Object.entries(stats.rows[0]).map(([k, v]) => [k, Number(v)]));
    res.render('admin/index', { s, users: Number(users.rows[0].n), popular: await getPopularProducts(8) });
  } catch (err) { next(err); }
});

router.get('/orders', async (req, res, next) => {
  try {
    const filter = STATUSES.includes(req.query.status) ? req.query.status : null;
    const r = await pool.query(`
      SELECT o.id, o.status, o.total_kopecks, o.created_at, u.username,
        COALESCE(json_agg(json_build_object('name', i.product_name, 'quantity', i.quantity))
          FILTER (WHERE i.id IS NOT NULL), '[]') AS items
      FROM orders o JOIN users u ON u.id = o.user_id LEFT JOIN order_items i ON i.order_id = o.id
      WHERE ($1::text IS NULL OR o.status = $1)
      GROUP BY o.id, u.username ORDER BY o.created_at DESC LIMIT 100`, [filter]);
    res.render('admin/orders', { orders: r.rows, filter, statuses: STATUSES, NEXT });
  } catch (err) { next(err); }
});

router.post('/orders/:id/status', verifyCsrf, async (req, res, next) => {
  try {
    if (!UUID.test(req.params.id)) return res.status(404).render('errors/404');
    const cur = await pool.query('SELECT status FROM orders WHERE id=$1', [req.params.id]);
    if (!cur.rows[0]) return res.status(404).render('errors/404');
    const step = NEXT[cur.rows[0].status];
    // меняем только на разрешённый следующий статус и только если заказ не изменился за это время
    if (step && req.body.to === step.to) {
      await pool.query('UPDATE orders SET status=$2, updated_at=NOW() WHERE id=$1 AND status=$3',
        [req.params.id, step.to, cur.rows[0].status]);
    }
    const back = STATUSES.includes(req.body.filter) ? `?status=${req.body.filter}` : '';
    res.redirect('/admin/orders' + back);
  } catch (err) { next(err); }
});

router.get('/users', async (req, res, next) => {
  try {
    const r = await pool.query(`
      SELECT u.id, u.username, u.role, u.is_blocked, u.created_at,
        COUNT(o.id) FILTER (WHERE o.status IN ('paid','preparing','ready','completed')) AS paid_orders,
        COALESCE(SUM(o.total_kopecks) FILTER (WHERE o.status IN ('paid','preparing','ready','completed')), 0) AS spent
      FROM users u LEFT JOIN orders o ON o.user_id = u.id
      GROUP BY u.id ORDER BY u.created_at DESC LIMIT 200`);
    res.render('admin/users', { users: r.rows, me: req.session.user.id });
  } catch (err) { next(err); }
});

// Блокировка: нельзя заблокировать себя и других админов; сессии заблокированного гостя удаляются сразу
for (const [action, blocked] of [['block', true], ['unblock', false]]) {
  router.post(`/users/:id/${action}`, verifyCsrf, async (req, res, next) => {
    try {
      if (!/^\d{1,15}$/.test(req.params.id)) return res.status(404).render('errors/404');
      const r = await pool.query(
        "UPDATE users SET is_blocked=$2 WHERE id=$1 AND role='user' AND id<>$3 RETURNING id",
        [req.params.id, blocked, req.session.user.id]);
      if (r.rowCount && blocked) {
        await pool.query("DELETE FROM user_sessions WHERE sess->'user'->>'id' = $1::text", [req.params.id]);
      }
      res.redirect('/admin/users');
    } catch (err) { next(err); }
  });
}
module.exports = router;

const router = require('express').Router();
const pool = require('../../config/database');
const { requireAuth } = require('../../middleware/security');
router.get('/dashboard', requireAuth, async (req, res, next) => {
  try {
    const user = await pool.query('SELECT created_at FROM users WHERE id=$1', [req.session.user.id]);
    const orders = await pool.query(
      `SELECT o.id,o.status,o.total_kopecks,o.created_at,
        COALESCE(json_agg(json_build_object('name',i.product_name,'quantity',i.quantity))
          FILTER (WHERE i.id IS NOT NULL),'[]') AS items
       FROM orders o LEFT JOIN order_items i ON i.order_id=o.id
       WHERE o.user_id=$1 GROUP BY o.id ORDER BY o.created_at DESC LIMIT 20`,
      [req.session.user.id]
    );
    res.render('dashboard/index', {
      since: user.rows[0] ? new Date(user.rows[0].created_at).toLocaleDateString('ru-RU') : '—',
      orders: orders.rows
    });
  } catch (err) { next(err); }
});
module.exports = router;

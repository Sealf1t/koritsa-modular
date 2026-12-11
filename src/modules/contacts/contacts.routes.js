const router = require('express').Router();
router.get('/contacts', (req, res) => res.render('contacts/index'));
module.exports = router;

// backend/routes/ticketRoutes.js
const express = require('express');
const router = express.Router();
const ticketController = require('../controllers/ticketController');
const { authMiddleware, roleMiddleware } = require('../middleware/auth');
const { adminAccessGuard, adminRateLimit, auditAdminAction, adminCsrfProtection } = require('../middleware/adminSecurity');

// همه مسیرها نیاز به احراز هویت دارند
router.use(authMiddleware);

// ========== مسیرهای عمومی ==========
router.get('/categories', ticketController.getCategories);
router.post('/', ticketController.submitTicket);

// ========== مسیرهای کاربر (Customer) ==========
router.get('/my', ticketController.getMyTickets);
router.get('/my/:id', ticketController.getTicketById);
router.post('/my/:id/reply', ticketController.addReply);
router.put('/my/:id/close', ticketController.closeTicket);
router.put('/my/:id/reopen', ticketController.reopenTicket);

// ========== مسیرهای ادمین (Admin) ==========
const adminTicketStack = [roleMiddleware('admin'), adminRateLimit, adminAccessGuard, auditAdminAction];
const adminTicketWriteStack = [...adminTicketStack, adminCsrfProtection];
router.get('/admin/all', ...adminTicketStack, ticketController.getAllTickets);
router.get('/admin/:id', ...adminTicketStack, ticketController.getAdminTicketById);
router.post('/admin/:id/reply', ...adminTicketWriteStack, ticketController.addAdminReply);
router.put('/admin/:id', ...adminTicketWriteStack, ticketController.updateTicket);
router.delete('/admin/:id', ...adminTicketWriteStack, ticketController.deleteTicket);

module.exports = router;
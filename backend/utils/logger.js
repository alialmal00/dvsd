// utils/logger.js
// ============================================
// 📝 لاگر ساده — فقط در محیط توسعه لاگ می‌کند
// ============================================

const isDev = process.env.NODE_ENV !== 'production';
const logInfo = isDev || process.env.LOG_INFO === 'true';

const logger = {
    info(...args) {
        if (logInfo) console.log(...args);
    },
    warn(...args) {
        console.warn(...args);
    },
    error(...args) {
        console.error(...args);
    },
    debug(...args) {
        if (isDev) console.log('[DEBUG]', ...args);
    },
};

module.exports = logger;

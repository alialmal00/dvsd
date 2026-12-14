// services/smsService.js
const axios = require('axios');
const logger = require('../utils/logger');
require('dotenv').config();

class SmsService {
    constructor() {
        this.apiKey = process.env.SMS_API_KEY || '';
        this.baseUrl = 'https://api.sms.ir/v1';
        this.verifyTemplateId = parseInt(process.env.SMS_VERIFY_TEMPLATE_ID) || 870521;
        this.resetTemplateId = parseInt(process.env.SMS_RESET_TEMPLATE_ID) || 814186;
        this.isSandbox = process.env.SMS_SANDBOX_MODE === 'true';
        
        logger.info('SMS Service Initialized:');
        logger.info(`   Mode: ${this.isSandbox ? 'SANDBOX' : 'PRODUCTION'}`);
        logger.info(`   API Key: ${this.apiKey ? 'SET' : '❌ NOT SET'}`);
        logger.info(`   Verify Template ID: ${this.verifyTemplateId}`);
        logger.info(`   Reset Template ID: ${this.resetTemplateId}`);
    }

    async sendVerificationCode(mobile, code) {
        try {
            const mobileNumber = this.normalizeMobile(mobile);
            logger.info(`Sending verification code to ${mobileNumber}`);

            if (this.isSandbox) {
                logger.info(`[SANDBOX] Verification code sent to ${mobileNumber}`);
                return {
                    success: true,
                    message: 'کد تأیید در محیط تست ارسال شد (Sandbox)',
                    testCode: code,
                    isSandbox: true
                };
            }

            if (!this.apiKey || this.apiKey.length < 10) {
                logger.error('Invalid SMS API Key');
                return {
                    success: false,
                    message: 'کلید API نامعتبر است',
                    error: 'INVALID_API_KEY'
                };
            }

            const payload = {
                mobile: mobileNumber,
                templateId: this.verifyTemplateId,
                parameters: [
                    {
                        name: 'Code',
                        value: String(code)
                    }
                ]
            };

            const response = await axios.post(
                `${this.baseUrl}/send/verify`,
                payload,
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'x-api-key': this.apiKey
                    },
                    timeout: 15000
                }
            );

            logger.debug('SMS API Response status:', response.data?.status);

            if (response.data && response.data.status === 1) {
                return {
                    success: true,
                    data: response.data.data,
                    message: response.data.message || 'کد تأیید با موفقیت ارسال شد'
                };
            } else {
                return {
                    success: false,
                    message: response.data?.message || 'خطا در ارسال پیامک',
                    error: response.data
                };
            }

        } catch (error) {
            logger.error('SMS Error:', error.response?.status, error.response?.data?.message || error.message);
            
            if (error.response) {
                if (error.response.status === 401) {
                    return {
                        success: false,
                        message: '❌ کلید API نامعتبر است. لطفاً کلید خود را از پنل SMS.ir بررسی کنید.',
                        error: 'INVALID_API_KEY'
                    };
                }
                
                if (error.response.status === 400) {
                    return {
                        success: false,
                        message: error.response?.data?.message || '❌ اطلاعات ارسالی ناقص است. شناسه قالب را بررسی کنید.',
                        error: 'INVALID_INPUT'
                    };
                }
                
                if (error.response.status === 429) {
                    return {
                        success: false,
                        message: '❌ تعداد درخواست‌های شما زیاد شده است. لطفاً چند دقیقه بعد تلاش کنید.',
                        error: 'RATE_LIMIT'
                    };
                }
            }

            return {
                success: false,
                message: error.response?.data?.message || '❌ خطا در ارسال پیامک. لطفاً دوباره تلاش کنید.',
                error: error.response?.data || error.message,
                testCode: process.env.NODE_ENV === 'development' ? code : undefined
            };
        }
    }

    async sendResetCode(mobile, code) {
        try {
            const mobileNumber = this.normalizeMobile(mobile);
            logger.info(`Sending reset code to ${mobileNumber}`);

            if (this.isSandbox) {
                logger.info(`[SANDBOX] Reset code sent to ${mobileNumber}`);
                return {
                    success: true,
                    message: 'کد بازیابی در محیط تست ارسال شد (Sandbox)',
                    testCode: code,
                    isSandbox: true
                };
            }

            const payload = {
                mobile: mobileNumber,
                templateId: this.resetTemplateId,
                parameters: [
                    {
                        name: 'Code',
                        value: String(code)
                    }
                ]
            };

            const response = await axios.post(
                `${this.baseUrl}/send/verify`,
                payload,
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'x-api-key': this.apiKey
                    },
                    timeout: 15000
                }
            );

            if (response.data && response.data.status === 1) {
                return {
                    success: true,
                    data: response.data.data,
                    message: response.data.message || 'کد بازیابی با موفقیت ارسال شد'
                };
            } else {
                return {
                    success: false,
                    message: response.data?.message || 'خطا در ارسال پیامک',
                    error: response.data
                };
            }

        } catch (error) {
            logger.error('Reset SMS Error:', error.response?.data?.message || error.message);
            return {
                success: false,
                message: error.response?.data?.message || '❌ خطا در ارسال پیامک',
                error: error.response?.data || error.message,
                testCode: process.env.NODE_ENV === 'development' ? code : undefined
            };
        }
    }

    // ============================================
    // ✅ اصلاح شده: شماره را با 0 اول نگه می‌دارد
    // ============================================
    normalizeMobile(mobile) {
        let cleaned = String(mobile).replace(/\s/g, '').replace(/[^0-9]/g, '');
        
        // ✅ اگر با 0 شروع می‌شود، همان را نگه دار
        // ✅ اگر با 98 شروع شد، به 0 تبدیل کن
        if (cleaned.startsWith('98')) {
            cleaned = '0' + cleaned.substring(2);
        }
        // ✅ اگر با +98 شروع شد، به 0 تبدیل کن
        else if (cleaned.startsWith('+98')) {
            cleaned = '0' + cleaned.substring(3);
        }
        // ✅ اگر با 0 شروع نشد و 11 رقم نیست، 0 اضافه کن
        else if (!cleaned.startsWith('0') && cleaned.length === 10) {
            cleaned = '0' + cleaned;
        }
        
        return cleaned;
    }

    async testConnection() {
        try {
            logger.info('Testing SMS.ir connection...');
            
            const response = await axios.get(
                `${this.baseUrl}/credit`,
                {
                    headers: {
                        'x-api-key': this.apiKey
                    },
                    timeout: 10000
                }
            );
            
            logger.info('SMS.ir connection successful');
            return {
                success: true,
                data: response.data,
                isSandbox: this.isSandbox
            };
        } catch (error) {
            logger.error('SMS.ir connection failed:', error.response?.status, error.response?.data?.message || error.message);
            return {
                success: false,
                message: error.response?.data?.message || 'خطا در ارتباط با SMS.ir',
                status: error.response?.status,
                isSandbox: this.isSandbox
            };
        }
    }
}

module.exports = new SmsService();

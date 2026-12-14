// services/zibalService.js
// درگاه پرداخت زیبال — Request / Verify / Inquiry

const ZIBAL_BASE_URL = process.env.ZIBAL_BASE_URL || 'https://gateway.zibal.ir';
const ZIBAL_MERCHANT = process.env.ZIBAL_MERCHANT;
const ZIBAL_API_KEY = process.env.ZIBAL_API_KEY;

function assertConfig() {
  if (!ZIBAL_MERCHANT) {
    const err = new Error('تنظیمات درگاه پرداخت کامل نیست: ZIBAL_MERCHANT در .env تنظیم نشده است');
    err.status = 500;
    throw err;
  }
}

async function zibalPost(path, body) {
  assertConfig();

  const response = await fetch(`${ZIBAL_BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(ZIBAL_API_KEY ? { Authorization: `Bearer ${ZIBAL_API_KEY}` } : {})
    },
    body: JSON.stringify({ merchant: ZIBAL_MERCHANT, ...body })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || `خطای ارتباط با درگاه پرداخت (${response.status})`);
    err.status = 502;
    err.gatewayResponse = data;
    throw err;
  }
  return data;
}

async function requestPayment({ amountRial, callbackUrl, description, orderId, mobile, nationalCode }) {
  const data = await zibalPost('/v1/request', {
    amount: amountRial,
    callbackUrl,
    description,
    orderId,
    mobile: mobile || undefined,
    nationalCode: nationalCode || undefined
  });

  if (Number(data.result) !== 100 || !data.trackId) {
    const err = new Error(data.message || `خطای ایجاد تراکنش: ${data.result}`);
    err.status = 502;
    err.gatewayResponse = data;
    throw err;
  }

  return {
    trackId: String(data.trackId),
    result: data.result,
    message: data.message,
    paymentUrl: `${ZIBAL_BASE_URL}/start/${data.trackId}`,
    raw: data
  };
}

async function verifyPayment(trackId) {
  const data = await zibalPost('/v1/verify', { trackId: Number(trackId) });

  if (![100, 201].includes(Number(data.result))) {
    const err = new Error(data.message || `تایید پرداخت ناموفق بود: ${data.result}`);
    err.status = 400;
    err.gatewayResponse = data;
    throw err;
  }

  return {
    verified: true,
    alreadyVerified: Number(data.result) === 201,
    refNumber: data.refNumber ? String(data.refNumber) : null,
    amount: data.amount,
    status: data.status,
    paidAt: data.paidAt,
    cardNumber: data.cardNumber,
    raw: data
  };
}

async function inquiryPayment(trackId) {
  const data = await zibalPost('/v1/inquiry', { trackId: Number(trackId) });
  return data;
}

module.exports = {
  requestPayment,
  verifyPayment,
  inquiryPayment,
  ZIBAL_BASE_URL
};

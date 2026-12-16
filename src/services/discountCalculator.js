const DISCOUNT_CODES = Object.freeze({
  SAVE10: 10,
  SAVE25: 25,
  HALF: 50,
  FREE: 100,
});

const MIN_RATE = 0;
const MAX_RATE = 100;

function roundToCents(amount) {
  // Number.EPSILON avoids cases like 1.005 rounding down to 1.00.
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

/**
 * Looks up the percentage rate for a discount code (case-insensitive).
 * No code or an unknown code means no discount.
 */
function getDiscountRate(discountCode) {
  if (typeof discountCode !== 'string') return 0;
  const key = discountCode.trim().toUpperCase();
  return Object.hasOwn(DISCOUNT_CODES, key) ? DISCOUNT_CODES[key] : 0;
}

/**
 * Applies a percentage discount and returns the amount to charge, in cents
 * precision. 0% returns the original total and 100% returns 0.
 *
 * @param {number} totalAmount  order subtotal, must be >= 0
 * @param {number} discountRate percentage between 0 and 100
 * @throws {RangeError} for negative totals or rates outside 0-100
 * @throws {TypeError} for non-numeric input
 */
function calculateDiscount(totalAmount, discountRate) {
  if (!Number.isFinite(totalAmount) || !Number.isFinite(discountRate)) {
    throw new TypeError('totalAmount and discountRate must be finite numbers');
  }
  if (totalAmount < 0) {
    throw new RangeError('totalAmount cannot be negative');
  }
  if (discountRate < MIN_RATE || discountRate > MAX_RATE) {
    throw new RangeError(`discountRate must be between ${MIN_RATE} and ${MAX_RATE}`);
  }
  const discountAmount = (totalAmount * discountRate) / 100;
  return roundToCents(totalAmount - discountAmount);
}

module.exports = { getDiscountRate, calculateDiscount, roundToCents, DISCOUNT_CODES };

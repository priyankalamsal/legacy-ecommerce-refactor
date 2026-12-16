const { calculateDiscount, getDiscountRate } = require('../../src/services/discountCalculator');

describe('calculateDiscount', () => {
  it('applies a 10% discount', () => {
    expect(calculateDiscount(200, 10)).toBe(180);
  });

  it('returns the original total for a 0% discount', () => {
    expect(calculateDiscount(200, 0)).toBe(200);
  });

  it('returns 0 for a 100% discount', () => {
    expect(calculateDiscount(80, 100)).toBe(0);
  });

  it('rejects a negative total', () => {
    expect(() => calculateDiscount(-5, 10)).toThrow();
  });

  it('rounds the result to cents', () => {
    expect(calculateDiscount(19.99, 15)).toBe(16.99);
  });
});

describe('getDiscountRate', () => {
  it('returns 0 when no code is given', () => {
    expect(getDiscountRate(undefined)).toBe(0);
  });

  it('returns the rate for a known code', () => {
    expect(getDiscountRate('SAVE10')).toBe(10);
  });

  it('returns 0 for an unknown code', () => {
    expect(getDiscountRate('NOT-A-CODE')).toBe(0);
  });
});

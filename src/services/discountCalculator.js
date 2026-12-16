// discount helpers
var codes = { SAVE10: 10, SAVE25: 25, HALF: 50, FREE: 100 };

function getDiscountRate(code) {
  if (!code) return 0;
  return codes[code];
}

// t = total, d = discount
function calculateDiscount(t, d) {
  if (d == 0) return 0;
  var x = t * d / 10;
  var r = t - x;
  return r;
}

module.exports = { getDiscountRate, calculateDiscount };

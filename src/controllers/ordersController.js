const orderService = require('../services/orderService');
const orderRepository = require('../models/orderRepository');

// HTTP layer only: map the request to the service and the result to a response.
async function checkout(req, res, next) {
  try {
    const { customer_email: customerEmail, items, discount_code: discountCode } = req.body || {};
    const order = await orderService.placeOrder({ customerEmail, items, discountCode });
    res.status(201).json(order);
  } catch (err) {
    next(err);
  }
}

async function listOrders(req, res, next) {
  try {
    res.json(await orderRepository.findAllWithItems());
  } catch (err) {
    next(err);
  }
}

module.exports = { checkout, listOrders };

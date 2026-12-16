const orderService = require('../services/orderService');
const orderRepository = require('../models/orderRepository');

async function checkout(req, res, next) {
  try {
    await orderService.processOrder(req, res);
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

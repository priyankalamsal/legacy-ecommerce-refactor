class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.details = details;
  }
}

class ValidationError extends AppError {
  constructor(message, details) {
    super(400, message, details);
  }
}

class NotFoundError extends AppError {
  constructor(message) {
    super(404, message);
  }
}

class OutOfStockError extends AppError {
  constructor(productId) {
    super(409, `Insufficient stock for product ${productId}`, { product_id: productId });
  }
}

module.exports = { AppError, ValidationError, NotFoundError, OutOfStockError };

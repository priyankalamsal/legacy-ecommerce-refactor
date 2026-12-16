// Minimal structured logger: one JSON line per event, silenced under Jest.
const silent = process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined;

function log(level, message, meta = {}) {
  if (silent) return;
  const line = JSON.stringify({ level, message, time: new Date().toISOString(), ...meta });
  (level === 'error' ? console.error : console.log)(line);
}

module.exports = {
  info: (message, meta) => log('info', message, meta),
  error: (message, meta) => log('error', message, meta),
};

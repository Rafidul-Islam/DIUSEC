'use strict';

function success(res, data = null, statusCode = 200, meta) {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  return res.status(statusCode).json(body);
}

function paginated(res, rows, { page, limit, total }) {
  return res.status(200).json({
    success: true,
    data: rows,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}

module.exports = { success, paginated };

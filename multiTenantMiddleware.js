const { isValidTenantId, queryWithTenant, query } = require('./db');

function sanitizeTenantId(tenantId) {
  if (!tenantId || typeof tenantId !== 'string') {
    return null;
  }
  const trimmed = tenantId.trim().toLowerCase();
  return isValidTenantId(trimmed) ? trimmed : null;
}

function multiTenantMiddleware(options = {}) {
  const {
    headerName = 'X-Tenant-ID',
    allowPublicRoutes = false,
    publicPaths = [],
    defaultTenant = null,
  } = options;

  return (req, res, next) => {
    if (allowPublicRoutes && publicPaths.some(path => req.path.startsWith(path))) {
      req.db = { query };
      req.tenantId = null;
      return next();
    }

    const rawTenantId = req.get(headerName);
    let tenantId = sanitizeTenantId(rawTenantId);

    if (!tenantId && defaultTenant) {
      tenantId = sanitizeTenantId(defaultTenant);
    }

    if (!tenantId) {
      return res.status(400).json({
        error: 'Missing or Invalid Tenant ID',
        message: `${headerName} header is required and must start with a lowercase letter, containing only lowercase letters, numbers, and underscores (max 63 chars)`,
      });
    }

    req.tenantId = tenantId;

    req.db = {
      query: (text, params, queryOptions) => queryWithTenant(tenantId, text, params, queryOptions),
    };

    next();
  };
}

module.exports = multiTenantMiddleware;

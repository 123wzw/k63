const { query } = require('./db');

const AUDIT_EVENTS = {
  MISSING_TENANT_ID: 'missing_tenant_id',
  INVALID_TENANT_ID: 'invalid_tenant_id',
  TENANT_SWITCH_ATTEMPT: 'tenant_switch_attempt',
  SQL_INJECTION_ATTEMPT: 'sql_injection_attempt',
  UNAUTHORIZED_ACCESS: 'unauthorized_access',
  TENANT_ACCESS: 'tenant_access',
};

async function logAuditEvent(eventType, details = {}) {
  try {
    const {
      tenantId = null,
      rawTenantId = null,
      ip = null,
      userAgent = null,
      path = null,
      method = null,
      additional = {},
    } = details;

    await query(
      `INSERT INTO public.audit_logs 
       (event_type, tenant_id, raw_tenant_id, ip_address, user_agent, path, method, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
      [eventType, tenantId, rawTenantId, ip, userAgent, path, method, JSON.stringify(additional)]
    );
  } catch (err) {
    console.error('Failed to log audit event:', err.message);
  }
}

async function queryAuditLogs(filters = {}) {
  const {
    tenantId,
    eventType,
    startTime,
    endTime,
    ip,
    limit = 100,
    offset = 0,
  } = filters;

  const conditions = [];
  const params = [];
  let paramIndex = 1;

  if (tenantId) {
    conditions.push(`tenant_id = $${paramIndex}`);
    params.push(tenantId);
    paramIndex++;
  }

  if (eventType) {
    conditions.push(`event_type = $${paramIndex}`);
    params.push(eventType);
    paramIndex++;
  }

  if (startTime) {
    conditions.push(`created_at >= $${paramIndex}`);
    params.push(startTime);
    paramIndex++;
  }

  if (endTime) {
    conditions.push(`created_at <= $${paramIndex}`);
    params.push(endTime);
    paramIndex++;
  }

  if (ip) {
    conditions.push(`ip_address = $${paramIndex}`);
    params.push(ip);
    paramIndex++;
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countResult = await query(
    `SELECT COUNT(*) FROM public.audit_logs ${whereClause}`,
    params
  );

  const dataResult = await query(
    `SELECT * FROM public.audit_logs ${whereClause}
     ORDER BY created_at DESC
     LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
    [...params, limit, offset]
  );

  return {
    total: parseInt(countResult.rows[0].count),
    limit,
    offset,
    data: dataResult.rows,
  };
}

async function getAuditStats(filters = {}) {
  const { tenantId, startTime, endTime } = filters;

  const conditions = [];
  const params = [];
  let paramIndex = 1;

  if (tenantId) {
    conditions.push(`tenant_id = $${paramIndex}`);
    params.push(tenantId);
    paramIndex++;
  }

  if (startTime) {
    conditions.push(`created_at >= $${paramIndex}`);
    params.push(startTime);
    paramIndex++;
  }

  if (endTime) {
    conditions.push(`created_at <= $${paramIndex}`);
    params.push(endTime);
    paramIndex++;
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const result = await query(
    `SELECT event_type, COUNT(*) as count
     FROM public.audit_logs ${whereClause}
     GROUP BY event_type
     ORDER BY count DESC`,
    params
  );

  return result.rows.map(row => ({
    event_type: row.event_type,
    count: parseInt(row.count),
  }));
}

function getClientIp(req) {
  return (
    req.headers['x-forwarded-for'] ||
    req.headers['x-real-ip'] ||
    req.connection?.remoteAddress ||
    req.socket?.remoteAddress ||
    null
  );
}

module.exports = {
  AUDIT_EVENTS,
  logAuditEvent,
  queryAuditLogs,
  getAuditStats,
  getClientIp,
};

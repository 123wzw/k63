const express = require('express');
const { createPool, closePool, getPoolStats } = require('./db');
const multiTenantMiddleware = require('./multiTenantMiddleware');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

createPool();

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/admin/pool-stats', (req, res) => {
  const stats = getPoolStats();
  res.json(stats);
});

app.use(
  multiTenantMiddleware({
    allowPublicRoutes: true,
    publicPaths: ['/health', '/admin', '/public'],
  })
);

app.get('/public/users', async (req, res) => {
  try {
    const result = await req.db.query('SELECT * FROM public.users LIMIT 10');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/items', async (req, res) => {
  try {
    const result = await req.db.query('SELECT * FROM items ORDER BY created_at DESC');
    res.json({
      tenantId: req.tenantId,
      data: result.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/items', async (req, res) => {
  try {
    const { name, description } = req.body;
    const result = await req.db.query(
      'INSERT INTO items (name, description) VALUES ($1, $2) RETURNING *',
      [name, description]
    );
    res.status(201).json({
      tenantId: req.tenantId,
      data: result.rows[0],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/items/:id', async (req, res) => {
  try {
    const result = await req.db.query('SELECT * FROM items WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Item not found' });
    }
    res.json({
      tenantId: req.tenantId,
      data: result.rows[0],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tenant/info', async (req, res) => {
  try {
    const result = await req.db.query('SHOW search_path');
    res.json({
      tenantId: req.tenantId,
      searchPath: result.rows[0].search_path,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log('');
  console.log('Example requests:');
  console.log('  curl -H "X-Tenant-ID: acme" http://localhost:3000/api/items');
  console.log('  curl -H "X-Tenant-ID: acme" -X POST -H "Content-Type: application/json" -d \'{"name":"Test"}\' http://localhost:3000/api/items');
  console.log('  curl http://localhost:3000/health');
  console.log('  curl http://localhost:3000/admin/pool-stats');
  console.log('');
  console.log('SQL injection test (should fail):');
  console.log('  curl -H "X-Tenant-ID: acme\'; DROP TABLE users --" http://localhost:3000/api/items');
});

process.on('SIGINT', async () => {
  console.log('Closing database pool...');
  await closePool();
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});

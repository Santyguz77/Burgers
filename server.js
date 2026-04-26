import express from "express";
import cors from "cors";
import bodyParser from "body-parser";
import sqlite3 from "sqlite3";
import { open } from "sqlite";
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import multer from 'multer';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
app.use(cors());
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true }));

// Create uploads folder if it doesn't exist
const uploadsDir = join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// Multer storage config
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = file.originalname.split('.').pop();
    cb(null, `${Date.now()}-${Math.random().toString(36).substr(2)}.${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Solo se permiten imágenes'));
  }
});

app.use(express.static(__dirname));
app.use('/uploads', express.static(uploadsDir));


// Upload image endpoint
app.post('/api/upload', upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No se recibió ninguna imagen' });
  const protocol = req.headers['x-forwarded-proto'] || req.protocol;
  const host = req.headers['x-forwarded-host'] || req.get('host');
  const url = `${protocol}://${host}/uploads/${req.file.filename}`;
  res.json({ url });
});


app.get('/manifest.json', (req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json');
  res.sendFile(join(__dirname, 'manifest.json'));
});


app.get('/service-worker.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(join(__dirname, 'service-worker.js'));
});


app.get("/", (req, res) => {
  res.send("🍔​ Servidor de Burger Battle funcionando correctamente");
});


const db = await open({
  filename: "./burgerbattle.db",
  driver: sqlite3.Database
});


await db.exec(`
  CREATE TABLE IF NOT EXISTS menu_items (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS waiters (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS config (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS cash_closures (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS category_flyers (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS voters (id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS votes (id TEXT PRIMARY KEY, data TEXT);
`+`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_voter_phone ON voters (json_extract(data, '$.phone'));
  CREATE UNIQUE INDEX IF NOT EXISTS idx_voter_email ON voters (json_extract(data, '$.email'));
  CREATE UNIQUE INDEX IF NOT EXISTS idx_vote_voter ON votes (json_extract(data, '$.voterId'));
`);


const ALLOWED_TABLES = new Set([
  "menu_items",
  "orders",
  "transactions",
  "waiters",
  "config",
  "cash_closures",
  "category_flyers",
  "voters",
  "votes"
]);



// --- ENDPOINTS PARA VOTACIÓN (Definidos antes para evitar conflicto con /api/:table) ---

// Registrar o loguear votante
app.post("/api/auth/voter", async (req, res) => {
  const { name, phone, email } = req.body;
  if (!name || !phone || !email) return res.status(400).json({ error: "Faltan datos" });

  try {
    const rows = await db.all(`SELECT data FROM voters`);
    let voter = rows.find(r => {
      const data = JSON.parse(r.data);
      return data.phone === phone || data.email === email;
    });

    if (voter) {
      return res.json(JSON.parse(voter.data));
    }

    const id = Date.now().toString(36) + Math.random().toString(36).substr(2);
    const newVoter = { id, name, phone, email, date: new Date().toISOString() };
    await db.run(`INSERT INTO voters (id, data) VALUES (?, ?)`, id, JSON.stringify(newVoter));
    res.json(newVoter);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Registrar un voto
app.post("/api/vote", async (req, res) => {
  const { voterId, burgerId } = req.body;
  if (!voterId || !burgerId) return res.status(400).json({ error: "Faltan datos de votación" });

  try {
    const existingVote = await db.get(`SELECT id FROM votes WHERE json_extract(data, '$.voterId') = ?`, voterId);
    if (existingVote) {
      return res.status(400).json({ error: "Ya has emitido tu voto anteriormente" });
    }

    const id = Date.now().toString(36) + Math.random().toString(36).substr(2);
    const newVote = { id, voterId, burgerId, date: new Date().toISOString() };
    await db.run(`INSERT INTO votes (id, data) VALUES (?, ?)`, id, JSON.stringify(newVote));
    res.json({ success: true, vote: newVote });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Estadísticas de votación
app.get("/api/stats/votes", async (req, res) => {
  try {
    const votes = await db.all(`SELECT data FROM votes`);
    const stats = {};
    votes.forEach(v => {
      const { burgerId } = JSON.parse(v.data);
      stats[burgerId] = (stats[burgerId] || 0) + 1;
    });
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/:table", async (req, res) => {
  const { table } = req.params;
  const { limit, offset, columns } = req.query;

  try {
    if (!ALLOWED_TABLES.has(table)) return res.status(400).json({ error: "Tabla no permitida" });


    let query = `SELECT * FROM ${table}`;
    const params = [];

    if (limit) {
      query += ` LIMIT ?`;
      params.push(parseInt(limit));
    }
    if (offset) {
      query += ` OFFSET ?`;
      params.push(parseInt(offset));
    }

    const rows = await db.all(query, params);


    const result = rows.map(r => {
      const parsedData = JSON.parse(r.data);


      if (columns) {
        const columnList = columns.split(',');
        const filtered = {};
        columnList.forEach(col => {
          if (parsedData.hasOwnProperty(col.trim())) {
            filtered[col.trim()] = parsedData[col.trim()];
          }
        });
        return filtered;
      }
      return parsedData;
    });


    const responseSize = JSON.stringify(result).length;
    if (responseSize > 5 * 1024 * 1024) {
      console.warn(`[WARN] Payload grande detectado para ${table}: ${(responseSize / 1024 / 1024).toFixed(2)}MB`);
    }

    res.json(result);
  } catch (err) {
    console.error(`Error en GET /api/${table}:`, err);
    res.status(400).json({ error: err.message });
  }
});


app.get("/api/:table/:id", async (req, res) => {
  const { table, id } = req.params;
  try {
    if (!ALLOWED_TABLES.has(table)) return res.status(400).json({ error: "Tabla no permitida" });
    const row = await db.get(`SELECT * FROM ${table} WHERE id = ?`, id);
    if (!row) return res.status(404).json({ error: "Registro no encontrado" });
    res.json(JSON.parse(row.data));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});


app.post("/api/:table", async (req, res) => {
  const { table } = req.params;
  const items = req.body;
  if (!ALLOWED_TABLES.has(table)) return res.status(400).json({ error: "Tabla no permitida" });
  if (!Array.isArray(items)) return res.status(400).json({ error: "Formato inválido" });
  try {
    await db.exec("BEGIN");
    await db.run(`DELETE FROM ${table}`);
    const stmt = await db.prepare(`INSERT INTO ${table} (id, data) VALUES (?, ?)`);
    for (const item of items) {
      await stmt.run(item.id, JSON.stringify(item));
    }
    await stmt.finalize();
    await db.exec("COMMIT");
    res.json({ success: true, count: items.length });
  } catch (err) {
    try { await db.exec("ROLLBACK"); } catch { }
    res.status(500).json({ error: err.message });
  }
});


app.put("/api/:table/:id", async (req, res) => {
  const { table, id } = req.params;
  const item = req.body;
  if (!ALLOWED_TABLES.has(table)) return res.status(400).json({ error: "Tabla no permitida" });
  if (!item || !item.id) return res.status(400).json({ error: "Item inválido" });
  try {
    await db.run(
      `INSERT OR REPLACE INTO ${table} (id, data) VALUES (?, ?)`,
      id,
      JSON.stringify(item)
    );
    res.json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


app.delete("/api/:table/:id", async (req, res) => {
  const { table, id } = req.params;
  if (!ALLOWED_TABLES.has(table)) return res.status(400).json({ error: "Tabla no permitida" });
  try {
    await db.run(`DELETE FROM ${table} WHERE id = ?`, id);
    res.json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


const PORT = process.env.PORT || 3010;
app.listen(PORT, () => console.log(`✅ API de Lazos de Amor corriendo en puerto ${PORT}`));

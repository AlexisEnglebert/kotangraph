import express from 'express';
import mariadb from 'mariadb';
import path from 'path';
import { fileURLToPath } from 'url';

const {
  PORT = 3000,
  DB_HOST = 'localhost',
  DB_PORT = 3306,
  DB_USER = 'root',
  DB_PASSWORD = '',
  DB_NAME = 'erdos_graph'
} = process.env;

const pool = mariadb.createPool({
  host: DB_HOST,
  port: Number(DB_PORT),
  user: DB_USER,
  password: DB_PASSWORD,
  database: DB_NAME,
  connectionLimit: 5,
  bigIntAsNumber: false
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());
app.use(express.static(__dirname));

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/api/graph', async (_req, res, next) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const people = await conn.query('SELECT id, name FROM people ORDER BY name ASC');
    const friendships = await conn.query('SELECT source_id AS sourceId, target_id AS targetId FROM friendships');
    res.json({
      people: people.map(formatPersonRow),
      friendships: friendships.map(formatFriendshipRow)
    });
  } catch (error) {
    next(error);
  } finally {
    if (conn) conn.release();
  }
});

app.post('/api/people', async (req, res, next) => {
  const { name } = req.body || {};
  const cleanName = normalizeName(name || '');
  if (!cleanName) {
    return res.status(400).json({ error: 'Le nom est obligatoire.' });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    const person = await getOrCreatePerson(conn, cleanName);
    res.status(person.created ? 201 : 200).json(person);
  } catch (error) {
    next(error);
  } finally {
    if (conn) conn.release();
  }
});

app.delete('/api/people/:id', async (req, res, next) => {
  const personId = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(personId)) {
    return res.status(400).json({ error: 'Identifiant invalide.' });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [person] = await conn.query('SELECT id, name FROM people WHERE id = ?', [personId]);
    if (!person) {
      await conn.rollback();
      return res.status(404).json({ error: 'Personne introuvable.' });
    }

    await conn.query('DELETE FROM friendships WHERE source_id = ? OR target_id = ?', [personId, personId]);
    await conn.query('DELETE FROM people WHERE id = ?', [personId]);
    await conn.commit();

    res.json({ message: 'Personne supprimée.', id: personId, name: person.name });
  } catch (error) {
    if (conn) await conn.rollback();
    next(error);
  } finally {
    if (conn) conn.release();
  }
});

app.post('/api/friendships', async (req, res, next) => {
  const { sourceName, targetName } = req.body || {};
  const sourceClean = normalizeName(sourceName || '');
  const targetClean = normalizeName(targetName || '');

  if (!sourceClean || !targetClean) {
    return res.status(400).json({ error: 'Les deux noms sont obligatoires.' });
  }
  if (sourceClean.toLowerCase() === targetClean.toLowerCase()) {
    return res.status(400).json({ error: 'Une personne ne peut pas être liée à elle-même.' });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const source = await getOrCreatePerson(conn, sourceClean);
    const target = await getOrCreatePerson(conn, targetClean);

    const [minId, maxId] = source.id < target.id ? [source.id, target.id] : [target.id, source.id];

    const existing = await conn.query(
      'SELECT id FROM friendships WHERE source_id = ? AND target_id = ?',
      [minId, maxId]
    );
    if (existing.length > 0) {
      await conn.commit();
      return res.status(200).json({ message: 'Ce lien existe déjà.' });
    }

    await conn.query(
      'INSERT INTO friendships (source_id, target_id) VALUES (?, ?)',
      [minId, maxId]
    );
    await conn.commit();

    res.status(201).json({
      message: 'Lien ajouté.',
      sourceId: source.id,
      targetId: target.id
    });
  } catch (error) {
    if (conn) await conn.rollback();
    next(error);
  } finally {
    if (conn) conn.release();
  }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

async function initializeDatabase() {
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.query(`
      CREATE TABLE IF NOT EXISTS people (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS friendships (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        source_id INT NOT NULL,
        target_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_friendships_source FOREIGN KEY (source_id) REFERENCES people(id) ON DELETE CASCADE,
        CONSTRAINT fk_friendships_target FOREIGN KEY (target_id) REFERENCES people(id) ON DELETE CASCADE,
        CONSTRAINT uq_friendship UNIQUE (source_id, target_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const existing = await conn.query(
      'SELECT id FROM people WHERE LOWER(name) = LOWER(?) LIMIT 1',
      ['Kotangente']
    );
    if (existing.length === 0) {
      await conn.query('INSERT INTO people (name) VALUES (?)', ['Kotangente']);
    }
  } finally {
    if (conn) conn.release();
  }
}

function normalizeName(name) {
  return name.trim().replace(/\s+/g, ' ');
}

async function getOrCreatePerson(conn, name) {
  const existing = await conn.query(
    'SELECT id, name FROM people WHERE LOWER(name) = LOWER(?) LIMIT 1',
    [name]
  );
  if (existing.length > 0) {
    return {
      id: toNumber(existing[0].id),
      name: existing[0].name,
      created: false
    };
  }
  const result = await conn.query('INSERT INTO people (name) VALUES (?)', [name]);
  return {
    id: toNumber(result.insertId),
    name,
    created: true
  };
}

function formatPersonRow(row) {
  return {
    id: toNumber(row.id),
    name: row.name
  };
}

function formatFriendshipRow(row) {
  return {
    sourceId: toNumber(row.sourceId),
    targetId: toNumber(row.targetId)
  };
}

function toNumber(value) {
  return typeof value === 'bigint' ? Number(value) : value;
}

initializeDatabase()
  .then(() => {
    app.listen(PORT, () => {
      // eslint-disable-next-line no-console
      console.log(`Serveur en écoute sur http://localhost:${PORT}`);
    });
  })
  .catch(error => {
    // eslint-disable-next-line no-console
    console.error('Impossible d\'initialiser la base de données:', error);
    process.exit(1);
  });

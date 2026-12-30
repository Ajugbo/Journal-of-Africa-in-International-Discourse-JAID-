import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { query, getPool } from './db.js';

const migration = await readFile(new URL('../migrations/001_initial.sql', import.meta.url), 'utf8');
await query(migration);
console.log('Database schema is ready.');
await getPool().end();

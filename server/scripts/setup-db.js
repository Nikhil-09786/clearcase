import { readFile } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

const { database, ...server } = config.db;
const conn = await mysql.createConnection({ ...server, multipleStatements: true });
try {
  await conn.query('CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4', [database]);
  await conn.query('USE ??', [database]);
  for (const file of ['schema.sql', 'seed.sql']) await conn.query(await readFile(path.join(config.root, 'db', file), 'utf8'));
  console.log(`Database "${database}" is ready.`);
} finally {
  await conn.end();
}

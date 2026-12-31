#!/usr/bin/env node
// Publica o corrige un curso de VITALEARN sin actualizar la app.
// Uso: ADMIN_BOOTSTRAP_TOKEN=… node scripts/publish-course.mjs curso.txt <draft|review|specialist_review|published|beta|unpublished> ["Revisor"]
import { readFileSync } from 'node:fs';
const [file, status, reviewer = ''] = process.argv.slice(2);
const token = process.env.ADMIN_BOOTSTRAP_TOKEN;
if (!file || !status || !token) { console.error('Faltan el archivo, el estado o ADMIN_BOOTSTRAP_TOKEN.'); process.exit(1); }
const response = await fetch(`${process.env.API_URL ?? 'https://api.vitamate.mx'}/v1/learn/admin/courses`, { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ source: readFileSync(file, 'utf8'), status, reviewer }) });
console.log(response.status, await response.text());
process.exit(response.ok ? 0 : 1);

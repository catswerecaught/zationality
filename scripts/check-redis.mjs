// Optional integration verification. Uses only unique temporary keys and removes them.
import dotenv from 'dotenv';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
if (process.argv[2]) Object.assign(process.env, dotenv.parse(await readFile(process.argv[2])));
const { redis } = await import('../server/redis.ts');
const { admissionScript } = await import('../server/visitors.ts');
const prefix = `zationality:v2:test:${randomUUID()}:`;
const keys = ['d', 'ip', 'dc', 'ic'].map(k => prefix + k);
const invoke = () => redis('EVAL', admissionScript, 4, ...keys, Math.floor(Date.now() / 1000) + 300);
try {
 const concurrent = await Promise.all(Array.from({ length: 12 }, invoke));
 assert.equal(concurrent.filter(r => Number(r[0]) === 1).length, 1);
 assert.equal(concurrent.filter(r => r[1] === 'cooldown').length, 11);
 assert.equal(Number(await redis('GET', keys[0])), 1);
 assert.equal(Number(await redis('GET', keys[1])), 1);
 await redis('DEL', ...keys.slice(2));
 await redis('SET', keys[0], 10, 'EX', 60);
 let denied = await invoke(); assert.equal(denied[1], 'daily');
 await redis('SET', keys[0], 0, 'EX', 60);
 await redis('SET', keys[1], 10, 'EX', 60);
 denied = await invoke(); assert.equal(denied[1], 'daily');
 await redis('SET', keys[1], 9, 'EX', 60);
 const admitted = await invoke(); assert.equal(Number(admitted[0]), 1);
 assert.equal(Number(await redis('GET', keys[1])), 10);
 assert.equal((await invoke())[1], 'daily');
 console.log('Redis integration passed: atomic parallel admission, device/IP independent limits, cooldown, expiry.');
} finally { await redis('DEL', ...keys); }

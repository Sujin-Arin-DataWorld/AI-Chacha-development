#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { renderLocalHint, retrieveContext } = require('./lib/chacha-knowledge');

const ROOT = path.join(__dirname, '..');
const query = process.argv.slice(2).join(' ').trim();

if (!query) {
  console.error('usage: node scripts/retrieve-context.js "RANK랑 DENSE_RANK 차이"');
  process.exit(1);
}

const body = { question: query };
console.log(
  JSON.stringify(
    {
      query,
      localHint: renderLocalHint(ROOT, body, { deAssist: 'compact' }),
      retrievedContext: retrieveContext(ROOT, body, { limit: 6 }),
    },
    null,
    2,
  ),
);

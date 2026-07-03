#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const source = process.argv[2] ? path.resolve(process.argv[2]) : '';
const target = path.join(ROOT, 'knowledge', 'local_hints.json');

function usage() {
  console.error('usage: node scripts/promote-hint.js eval/local_hint_candidates.json');
  console.error('candidate fields: keyword, concept, ko, example, next_question, de, score>=9');
}

if (!source || !fs.existsSync(source)) {
  usage();
  if (source) console.error(`candidate file not found: ${source}`);
  process.exit(1);
}

const candidates = JSON.parse(fs.readFileSync(source, 'utf-8'));
if (!Array.isArray(candidates)) {
  console.error('candidate file must be a JSON array');
  process.exit(1);
}

const hints = JSON.parse(fs.readFileSync(target, 'utf-8'));
let promoted = 0;

for (const candidate of candidates) {
  const keyword = String(candidate.keyword || '').trim().toLowerCase();
  if (!keyword) continue;
  if (candidate.score != null && Number(candidate.score) < 9) continue;
  let invalid = false;
  for (const field of ['concept', 'ko', 'example', 'next_question']) {
    if (!String(candidate[field] || '').trim()) {
      console.error(`skip ${keyword}: missing ${field}`);
      invalid = true;
    }
  }
  if (invalid) continue;
  hints[keyword] = {
    aliases: Array.isArray(candidate.aliases) ? candidate.aliases.slice(0, 8) : [],
    concept: String(candidate.concept).trim(),
    ko: String(candidate.ko).trim(),
    example: String(candidate.example).trim(),
    next_question: String(candidate.next_question).trim(),
    de: String(candidate.de || '').trim(),
  };
  if (!hints[keyword].de) delete hints[keyword].de;
  promoted += 1;
}

fs.writeFileSync(target, `${JSON.stringify(hints, null, 2)}\n`, 'utf-8');
console.log(`promoted ${promoted} local hint(s) into ${path.relative(ROOT, target)}`);

#!/usr/bin/env node
'use strict';

const path = require('node:path');
const {
  buildNvidiaSkillPromptContext,
  discoverNvidiaSkills,
  routeNvidiaSkills,
  summarizeSkills,
} = require('./lib/nvidia-skills-runtime');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const command = args[0] || 'doctor';
const asJson = args.includes('--json');

function printDoctor() {
  const skills = discoverNvidiaSkills(ROOT);
  const summary = summarizeSkills(skills);
  if (asJson) {
    console.log(JSON.stringify({ summary, skills }, null, 2));
    return;
  }

  console.log('NVIDIA skills runtime doctor');
  console.log(`installed=${summary.installed} ready=${summary.ready} blocked=${summary.blocked} reference=${summary.reference}`);
  console.log('');
  for (const skill of skills) {
    const state = skill.state.toUpperCase();
    const blockers = skill.blockers.length ? ` | blockers: ${skill.blockers.join(', ')}` : '';
    console.log(`- ${state} ${skill.name} (${skill.mode})${blockers}`);
    console.log(`  ${skill.useFor}`);
    if (skill.state !== 'ready' && skill.fallback) console.log(`  fallback: ${skill.fallback}`);
  }
}

function printRoute() {
  const query = args.slice(1).filter((arg) => arg !== '--json').join(' ').trim();
  if (!query) {
    console.error('usage: node scripts/nvidia-skills-runtime.js route "PDF 표 추출"');
    process.exit(1);
  }
  const matches = routeNvidiaSkills(ROOT, query, 5);
  if (asJson) {
    console.log(JSON.stringify({ query, matches }, null, 2));
    return;
  }
  console.log(`query: ${query}`);
  for (const skill of matches) {
    const blockers = skill.blockers.length ? ` blockers=${skill.blockers.join(',')}` : '';
    console.log(`- ${skill.name}: score=${skill.score} state=${skill.state}${blockers}`);
  }
}

function printContext() {
  const query = args.slice(1).filter((arg) => arg !== '--json').join(' ').trim();
  if (!query) {
    console.error('usage: node scripts/nvidia-skills-runtime.js context "cuDF pandas groupby"');
    process.exit(1);
  }
  const context = buildNvidiaSkillPromptContext(ROOT, query);
  if (asJson) {
    console.log(JSON.stringify({ query, context }, null, 2));
    return;
  }
  console.log(context || '(no matching skill context)');
}

if (command === 'doctor' || command === 'status') {
  printDoctor();
} else if (command === 'route') {
  printRoute();
} else if (command === 'context') {
  printContext();
} else {
  console.error('usage: node scripts/nvidia-skills-runtime.js [doctor|route|context] [--json]');
  process.exit(1);
}

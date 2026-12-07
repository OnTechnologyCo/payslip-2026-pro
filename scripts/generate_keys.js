#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const Engine = require('../src/payroll-engine.js');

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomBlock(len) {
  const bytes = crypto.randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) {
    s += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return s;
}

function issueKey(seedBlock1, seedBlock2) {
  const b1 = seedBlock1 || randomBlock(4);
  const b2 = seedBlock2 || randomBlock(4);
  const chk = Engine.computeKeyCheckBlock(b1 + '-' + b2);
  return `PS26-${b1}-${b2}-${chk}`;
}

if (require.main === module) {
  const count = Math.max(1, Math.min(100, Number(process.argv[2]) || 5));
  for (let i = 0; i < count; i++) {
    const k = issueKey();
    const check = Engine.verifyProKey(k);
    if (!check.valid) throw new Error('Generated invalid key: ' + k);
    console.log(k);
  }
}

module.exports = { issueKey };

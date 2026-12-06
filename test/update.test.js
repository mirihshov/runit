'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isolateHome, lib } = require('./helpers');
isolateHome();
const U = lib('update.js');

test('newer: compara versiones numéricamente', () => {
  assert.equal(U.newer('0.10.0', '0.9.0'), true);
  assert.equal(U.newer('0.53.0', '0.53.0'), false);
  assert.equal(U.newer('0.52.9', '0.53.0'), false);
  assert.equal(U.newer('1.0.0', '0.99.99'), true);
});

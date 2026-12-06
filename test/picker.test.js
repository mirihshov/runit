'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isolateHome, lib } = require('./helpers');
isolateHome();
require(require('path').join(__dirname, '..', 'lib', 'commands.js'));
const { isPickerToken } = lib('picker.js');

test('selector: rit / y rit -', () => {
  assert.equal(isPickerToken('/'), true);
  assert.equal(isPickerToken('-'), true);
});

test('selector: prefijo parcial abre el selector; nombre exacto no', () => {
  assert.equal(isPickerToken('/se'), true);
  assert.equal(isPickerToken('/set'), false);
});

test('selector: -h y texto libre no', () => {
  assert.equal(isPickerToken('-h'), false);
  assert.equal(isPickerToken('hola'), false);
});

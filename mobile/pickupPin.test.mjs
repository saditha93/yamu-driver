import test from 'node:test';
import assert from 'node:assert/strict';
import { createPickupPin } from './pickupPin.ts';

function fixture(t) {
  t.mock.timers.enable({apis:['setTimeout']});
  const codes = [];
  let display;
  const pad = createPickupPin(value => { display = value });
  const start = async code => { codes.push(code) };
  const type = digits => { for (const key of digits) pad.press(key, start) };
  return {pad, codes, type, start, display:()=>display};
}

test('rapid entry preserves leading zeros and repeats before any render', t => {
  const {type, display, codes}=fixture(t);
  type('00777');
  assert.equal(display(),'0077');
  t.mock.timers.tick(120);
  assert.deepEqual(codes,['0077']);
});

test('backspace replaces a pending code and clear cancels it', t => {
  const {type, codes}=fixture(t);
  type('1234⌫5C');
  t.mock.timers.tick(200);
  assert.deepEqual(codes,[]);
  type('1234⌫6');
  t.mock.timers.tick(200);
  assert.deepEqual(codes,['1236']);
});

test('manual start and delayed start cannot both submit', async t => {
  const {type,pad,codes,start,display}=fixture(t);
  type('0123');
  await Promise.all([pad.submit(start),pad.submit(start)]);
  t.mock.timers.tick(200);
  assert.deepEqual(codes,['0123']);
  assert.equal(display(),'');
});

test('leaving pickup or losing connectivity cancels automatic start', t => {
  const {type,pad,codes}=fixture(t);
  type('1234');
  pad.cancel();
  t.mock.timers.tick(500);
  assert.deepEqual(codes,[]);
});

test('a rejected submission clears the keypad for a retry', async t => {
  const {type,pad,codes,display}=fixture(t);
  type('1234');
  await assert.rejects(pad.submit(async()=>{throw Error('rejected')}));
  assert.equal(display(),'');
  type('5432');
  t.mock.timers.tick(120);
  assert.deepEqual(codes,['5432']);
});

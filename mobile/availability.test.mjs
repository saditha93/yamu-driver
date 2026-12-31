import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('LocationSharing.tsx', import.meta.url), 'utf8');
const block = source.slice(source.indexOf('const revision=useRef'), source.indexOf('const paused='));
const js = ts.transpile(block, {target: ts.ScriptTarget.ES2022});

for (const initial of [true, false]) {
  test('stale status and double taps cannot reverse going ' + (initial ? 'offline' : 'online'), async () => {
    let finish;
    const state = {enabled:initial, starts:0, stops:0};
    const noop = () => {};
    const bindings = {
      useRef: current => ({current}), useCallback: f => f, useForegroundRefresh: noop,
      trackingStatus: async () => initial,
      serverTracking: () => new Promise(resolve => {finish = resolve}),
      refreshPosition: noop, tripId: undefined, enabled: initial,
      startTracking: async () => {state.starts++},
      stopTracking: async () => {state.stops++},
      setEnabled: value => {state.enabled = value},
      setMessage: value => {state.message = value},
      setResumeAt: noop, setReview: noop, setBusy: noop, setError: noop
    };
    const {refresh, toggle} = Function(...Object.keys(bindings), js + ';return {refresh,toggle}')(...Object.values(bindings));
    const pending = refresh(new AbortController().signal);
    await Promise.resolve();
    await Promise.all([toggle(), toggle()]);
    finish({sharing:initial});
    await pending;
    assert.equal(state.enabled, !initial);
    assert.equal(state.message, initial ? 'driverOffline' : 'freshLocation');
    assert.equal(state.starts, initial ? 0 : 1);
    assert.equal(state.stops, initial ? 1 : 0);
  });
}

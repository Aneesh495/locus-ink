
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (args) => spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 20000 });

test('verify reports a missing evidence directory without a stack trace', () => {
  const result = run(['tools/verify.js', '/no/such']);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not verify evidence: ENOENT/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('train reports an unwritable output directory without a stack trace', () => {
  const result = run(['tools/train.js', '/no/such/dir']);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not write training output: EACCES/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('verify-desmos reports a missing evidence directory without a stack trace', () => {
  const result = run(['tools/verify-desmos.js', '/no/such']);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not verify Desmos evidence: ENOENT/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('verify-artist reports a missing evidence directory without a stack trace', () => {
  const result = run(['tools/verify-artist.js', '/no/such']);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not verify artist evidence: ENOENT/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('verify-composition reports a missing evidence directory without a stack trace', () => {
  const result = run(['tools/verify-composition.js', '/no/such']);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not verify composition evidence: ENOENT/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('artist evaluation reports an unwritable output directory without a stack trace', () => {
  const result = run(['tools/artist-eval.js', '/no/such/dir/out']);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not write artist evaluation: EACCES/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('browser evidence reports an unwritable output directory without a stack trace', () => {
  const result = run(['tools/browser.js', '/no/such/dir/out']);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not write browser evidence: EACCES/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('composition evaluation reports an unwritable output directory without a stack trace', () => {
  const result = run(['tools/composition-eval.js', '/no/such/dir/out']);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not write composition evaluation: EACCES/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

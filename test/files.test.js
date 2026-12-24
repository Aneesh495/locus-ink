import {test} from 'node:test'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {readPPM, writeBundle, boundedFile} from '../src/files.js'

test('duplicate and failed writes keep the committed artifact intact', async () => {
  const root = await mkdtemp(join(tmpdir(), 'locus-files-'))
  try {
    const target = join(root, 'bundle')
    await writeBundle(target, {'scene.json': 'first'})
    await assert.rejects(writeBundle(target, {'scene.json': 'second'}), /already exists/)
    assert.equal(await readFile(join(target, 'scene.json'), 'utf8'), 'first')
    await assert.rejects(writeBundle(join(root, 'bad'), {'first.json': 'good', '../outside': 'bad'}), /invalid bundle entry/)
    assert.deepEqual(await readdir(root), ['bundle'])
  } finally { await rm(root, {force: true, recursive: true}) }
})

test('P6 parser preserves pixel bytes that happen to be whitespace', () => {
  const bytes = Buffer.concat([Buffer.from('P6\n# fixture\n1 1\n255\n'), Buffer.from([10, 32, 13])])
  assert.deepEqual([...readPPM(bytes).pixels], [10, 32, 13])
  assert.throws(() => readPPM(bytes.subarray(0, -1)), /wrong PPM payload/)
})

test('PPM dimensions are literal positive ASCII decimal tokens', () => {
  const pixels = Buffer.from([1, 2, 3])
  for (const width of ['1e0', '0x1', '+1', '1.0', '1_0']) {
    assert.throws(() => readPPM(Buffer.concat([
      Buffer.from('P6\n' + width + ' 1\n255\n'), pixels
    ])), /invalid PPM dimensions/)
  }
  // Node's ASCII decoder masks the high bit; 0xb1 must not become '1'.
  assert.throws(() => readPPM(Buffer.concat([
    Buffer.from('P6\n'), Buffer.from([0xb1]), Buffer.from(' 1\n255\n'), pixels
  ])), /invalid PPM dimensions/)
  assert.deepEqual([...readPPM(Buffer.concat([
    Buffer.from('P6\n001 1\n255\n'), pixels
  ])).pixels], [...pixels])
})


test('bounded reads reject FIFOs without waiting for a writer', {skip: process.platform === 'win32'}, async () => {
  const root = await mkdtemp(join(tmpdir(), 'locus-fifo-'))
  try {
    const path = join(root, 'pipe')
    assert.equal(spawnSync('mkfifo', [path]).status, 0)
    const moduleURL = new URL('../src/files.js', import.meta.url).href
    const script = `import {boundedFile} from ${JSON.stringify(moduleURL)}
      try { await boundedFile(process.argv[1], 8); process.exitCode = 2 }
      catch (error) { if (!/bounded regular file/.test(error.message)) throw error }`
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script, path],
      {timeout: 1500, encoding: 'utf8'})
    assert.equal(result.error, undefined, 'reader must not block on FIFO')
    assert.equal(result.status, 0, result.stderr)
    const regular = join(root, 'regular')
    await writeFile(regular, '12345678')
    assert.equal((await boundedFile(regular, 8)).toString(), '12345678')
    await assert.rejects(boundedFile(regular, 7), /bounded regular file/)
  } finally { await rm(root, {force: true, recursive: true}) }
})

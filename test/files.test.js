import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {readPPM, writeBundle} from '../src/files.js'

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

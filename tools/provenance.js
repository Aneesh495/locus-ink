import {readFile, readdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const checksum = bytes => createHash('sha256').update(bytes).digest('hex')

export function revision() {
  const sha = process.env.LOCUS_SOURCE_SHA || execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim()
  if (!/^[a-f0-9]{40}$/.test(sha)) throw Error('Invalid source revision')
  return sha
}

export async function sourceHashes() {
  const directories = ['models', 'src', 'tools', 'web', 'test']
  const names = ['package.json', '.node-version']
  for (const directory of directories) {
    for (const entry of await readdir(root + directory, {withFileTypes: true})) {
      if (entry.isFile()) names.push(directory + '/' + entry.name)
    }
  }
  const entries = await Promise.all(names.sort().map(async name => [name, checksum(await readFile(root + name))]))
  return Object.fromEntries(entries)
}

export function manifest(entries) {
  return Object.fromEntries(Object.entries(entries).map(([name, bytes]) => [name, checksum(bytes)]))
}

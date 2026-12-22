import {readFile} from 'node:fs/promises'
import {checkModel} from '../src/proposal.js'

const version = (await readFile(new URL('../.node-version', import.meta.url), 'utf8')).trim()
if (process.version !== 'v' + version) throw Error('Use Node ' + version + ' to replay the release.')
const model = checkModel(JSON.parse(await readFile(new URL('../models/proposal.json', import.meta.url), 'utf8')))
console.log('Node ' + version + ', proposal seed ' + model.seed + '. No runtime packages to install.')

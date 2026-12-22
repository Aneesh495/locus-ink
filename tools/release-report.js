import {readFile, readdir, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {checksum} from './provenance.js'

const [dir, tag, sha, evidence] = process.argv.slice(2)
const load = async name => JSON.parse(await readFile(join(evidence, name), 'utf8'))
const verification = await load('verification.json')
const browser = await load('browser/browser.json')
const benchmark = await load('acceptance/benchmark.json')
const gallery = await load('acceptance/gallery.json')
const training = await load('acceptance/training.json')
const corpus = await load('acceptance/manifest.json')
const live = await load('desmos-live/report.json')
const liveCheck = await load('desmos-verification.json')
const artist = await load('artist-holdout/report.json')
const artistCheck = await load('artist-verification.json')
const compositionCheck = await load('composition-verification.json')
if ([verification, liveCheck, artistCheck, compositionCheck].some(result => !result.verified || result.source !== sha) ||
  [corpus, live, artist].some(result => result.source !== sha)) throw Error('Release SHA mismatch')
const methods = ['handcrafted', 'seed_17', 'seed_67', 'seed_149', 'vector', 'raster']
const rows = methods.map(key => {
  const metric = benchmark.byMethod[key + '/all']
  return '| ' + key.replace('_', ' ') + ' | ' + metric.targets + ' | ' + metric.colorMAE.toFixed(4) + ' | ' +
    metric.iou.toFixed(3) + ' | ' + metric.boundaryPx.toFixed(3) + ' |'
})
const report = [
  '# Locus Ink ' + tag, '',
  'Reconstruct a supported motif or flat-color reference, inspect and edit the equations, then export the scene, Desmos rows or SVG.',
  '',
  'Source `' + sha + '`  ', 'Evidence platform `' + corpus.runtime.platform + '/' + corpus.runtime.arch +
    ' ' + corpus.runtime.node + '`', '',
  '## Run the studio', '',
  'Extract the studio archive. Use Node 24.21.0 and run:', '',
  '```sh', 'npm run bootstrap', 'npm start', '```', '',
  'Open [the local studio](http://127.0.0.1:4173). The demo asset contains the original and revised programs, rendered art and source reference.',
  '',
  '## Verified evidence', '',
  '- ' + verification.programs + ' conformance programs and ' + verification.negativeControls.length + ' rehashed negative controls.',
  '- ' + training.runs.length + ' scratch models, ' + training.runs[0].steps + ' updates per seed, ' + verification.targets +
    ' held-out synthetic targets. Validation selected seed ' + training.selected + '.',
  '- ' + gallery.items.length + ' editable gallery programs (' + Math.min(...gallery.items.map(item => item.layers)) + ' to ' +
    Math.max(...gallery.items.map(item => item.layers)) + ' layers) with independent equation replay. Maximum RGB MAE was ' +
    Math.max(...gallery.items.map(item => item.rendererDelta)).toFixed(5) + '.',
  '- ' + liveCheck.graphs + ' public Desmos imports and ' + liveCheck.rows + ' graphable art expressions. Maximum RGB MAE was ' +
    Math.max(...live.stages.map(stage => stage.score.colorMAE)).toFixed(5) + '.',
  '- ' + artistCheck.cases + ' artist-held-out modality cases. All ' + artistCheck.edits +
    ' image-bearing edits replayed. ' + artistCheck.unsupportedText + ' text-only requests explicitly returned unsupported intent.',
  '- ' + compositionCheck.cases + ' frozen composition prompts passed edit, lock and equation replay checks, including ' +
    compositionCheck.combined + ' prompts that sampled pigments from references.',
  '- Median image-only foreground IoU was ' + artist.measures['openmoji/image/learned'].iou.toFixed(3) + ' for OpenMoji and ' +
    artist.measures['bootstrap/image/learned'].iou.toFixed(3) + ' for Bootstrap Icons.',
  '- The Chrome workflow rotated petals and changed the count from ' + browser.startPetals + ' to ' + browser.endPetals +
    ' while preserving ' + browser.protectedLayers + ' outlines. Chrome replay RGB MAE was ' + browser.replayColorMAE.toFixed(5) + '.',
  '',
  '| Method | Targets | RGB MAE | IoU | Boundary error (px) |', '| --- | ---: | ---: | ---: | ---: |', ...rows, '',
  'The vector and raster rows use only targets with an observed image. All methods share a primitive ceiling, with different actual symbol counts and measured runtimes.', '',
  '## Open gates', '',
  '- G02 needs human-authored training pairs with actual compute and symbolic complexity matched. The artist test compares adaptive raster and vector baselines at the studio layer count.',
  '- G03 image reconstruction covers two held-out artist styles. The structured composition format supports new text-only designs. Free-form language for unseen motifs remains open.',
  '- The full flagship source and history targets remain open.', '',
  'The evidence archive contains replay commands and browser captures. Verify downloads with `sha256sum -c SHA256SUMS` or `shasum -a 256 -c SHA256SUMS`.', ''
].join('\n')
await writeFile(join(dir, 'release-notes.md'), report)
await writeFile(join(dir, 'source-revision.txt'), sha + '\n')
const names = (await readdir(dir)).sort()
const lines = await Promise.all(names.map(async name => checksum(await readFile(join(dir, name))) + '  ' + name))
await writeFile(join(dir, 'SHA256SUMS'), lines.join('\n') + '\n')

import {pretty, writeBundle} from '../src/files.js'
import {compositionCampaign} from './composition-campaign.js'
import {manifest} from './provenance.js'

try {

const {files, report} = await compositionCampaign()
files['manifest.json'] = pretty(manifest(files))
console.log(await writeBundle(process.argv[2] || '.evidence/composition', files))
console.log(JSON.stringify({source: report.source, cases: report.cases.length, rejected: report.rejected}))
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('Could not write composition evaluation: ' + reason);
  process.exitCode = 1;
}

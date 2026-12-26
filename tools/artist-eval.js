import {writeArtistCampaign} from './artist-campaign.js'

try {

console.log(await writeArtistCampaign(process.argv[2] || '.evidence/artist-holdout'))
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('Could not write artist evaluation: ' + reason);
  process.exitCode = 1;
}

import {writeArtistCampaign} from './artist-campaign.js'

console.log(await writeArtistCampaign(process.argv[2] || '.evidence/artist-holdout'))

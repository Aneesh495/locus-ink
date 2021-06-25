import {reconstruct} from '../src/fit.js'

const model = fetch('/models/proposal.json').then(response => {
  if (!response.ok) throw Error('The proposal model could not load')
  return response.json()
})

self.onmessage = async ({data}) => {
  try { self.postMessage({result: reconstruct({...data, model: await model})}) }
  catch (error) { self.postMessage({error: error.message}) }
}

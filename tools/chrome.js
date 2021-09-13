import {spawn} from 'node:child_process'
import {mkdtemp, readFile, rm} from 'node:fs/promises'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
export async function until(read, name, timeout = 15_000) {
  const end = Date.now() + timeout
  let failure
  while (Date.now() < end) {
    try {
      const value = await read()
      if (value) return value
    } catch (error) { failure = error }
    await delay(90)
  }
  throw Error(name + ' timed out' + (failure ? ' (' + failure.message + ')' : ''))
}

async function cdp(url) {
  const socket = new WebSocket(url)
  await once(socket, 'open')
  const pending = new Map()
  const events = []
  let next = 0
  socket.addEventListener('message', event => {
    const packet = JSON.parse(event.data)
    if (!packet.id) { events.push(packet); return }
    const {resolve, reject, timer} = pending.get(packet.id) ?? {}
    if (!timer) return
    clearTimeout(timer)
    pending.delete(packet.id)
    if (packet.error) reject(Error(JSON.stringify(packet.error)))
    else resolve(packet.result)
  })
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++next
      const timer = setTimeout(() => { pending.delete(id); reject(Error(method + ' timed out')) }, 6000)
      pending.set(id, {resolve, reject, timer})
      socket.send(JSON.stringify({id, method, params}))
    })
  }
  return {socket, send, events}
}


export async function withChrome(operate) {
  const profile = await mkdtemp(join(tmpdir(), 'locus-chrome-'))
  let browser
  let page
  let stderr = ''
  try {
    const executable = process.env.LOCUS_CHROME || (process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome')
    browser = spawn(executable, ['--headless=new', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run',
      '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'],
    {stdio: ['ignore', 'ignore', 'pipe']})
    browser.stderr.on('data', data => { stderr = (stderr + data).slice(-3500) })
    await once(browser, 'spawn')
    const port = (await until(() => readFile(join(profile, 'DevToolsActivePort'), 'utf8'), 'Chrome')).split('\n')[0]
    const [target] = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
    page = await cdp(target.webSocketDebuggerUrl)
    const run = async expression => {
      const response = await page.send('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true})
      if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description || 'Browser evaluation failed')
      return response.result.value
    }
    return await operate({...page, run})
  } catch (error) {
    if (!page && stderr) error.message += '\n' + stderr
    throw error
  } finally {
    page?.socket.close()
    if (browser && browser.exitCode === null && browser.pid) {
      const exited = once(browser, 'exit').catch(() => {})
      browser.kill()
      await Promise.race([exited, delay(3000)])
    }
    await rm(profile, {recursive: true, force: true, maxRetries: 12, retryDelay: 125})
  }
}

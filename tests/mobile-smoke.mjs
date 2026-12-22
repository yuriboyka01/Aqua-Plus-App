import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import express from 'express';

const browser = process.env.CHROME_PATH || 'google-chrome';
const dist = resolve(process.env.AQUAPLUS_SMOKE_DIST || 'dist');
const app = express();
let reportResult;
const result = new Promise((resolveResult) => { reportResult = resolveResult; });
app.get('/smoke', (_request, response) => {
  response.setHeader('Content-Security-Policy', "default-src 'none'; frame-src 'self'; script-src 'self'; connect-src 'self'");
  response.send('<iframe id="mobile" width="390" height="844" src="/"></iframe><script src="/smoke.js"></script>');
});
app.get('/smoke.js', (_request, response) => {
  response.type('js').send(`
    const frame = document.getElementById('mobile');
    const timer = setInterval(() => {
      const page = frame.contentDocument;
      if (!page?.body) return;
      const failed = page.body.innerText.includes('Application runtime error');
      const google = Array.from(page.querySelectorAll('button')).find(button => button.textContent.trim() === 'Sign in with Google');
      const ready = frame.contentWindow.innerWidth === 390 && page.getElementById('login-email') &&
        page.getElementById('login-password') && google && !google.disabled && google.getClientRects().length;
      if (failed || ready) {
        clearInterval(timer);
        fetch(failed ? '/smoke/failed' : '/smoke/passed', { method: 'POST' });
      }
    }, 100);
  `);
});
app.post('/smoke/:result', (request, response) => {
  response.sendStatus(204);
  reportResult(request.params.result === 'passed');
});
app.use((_request, response, next) => {
  response.setHeader('Content-Security-Policy', "connect-src 'self'; frame-src 'none'; form-action 'none'");
  next();
});
app.use(express.static(dist));

const server = await new Promise((ready, reject) => {
  const listener = app.listen(0, '127.0.0.1', () => ready(listener));
  listener.once('error', reject);
});

let profile;
let chrome;
let timer;
try {
  profile = await mkdtemp(join(tmpdir(), 'aquaplus-chrome-'));
  chrome = spawn(browser, [
    '--headless', '--disable-gpu', '--disable-background-networking', '--no-first-run',
    '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=127.0.0.1',
    '--window-size=500,900', `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/smoke`,
  ], { stdio: 'ignore' });
  const passed = await Promise.race([
    result,
    new Promise((_, reject) => {
      chrome.once('error', reject);
      chrome.once('exit', (code) => reject(new Error(`Chrome exited before reporting readiness (${code}).`)));
      timer = setTimeout(() => reject(new Error('Login controls did not become ready within 30 seconds.')), 30_000);
    }),
  ]);
  if (!passed) throw new Error('Application runtime error in the mobile browser.');
  console.log('Mobile-width browser rendered the signed-out login successfully.');
} finally {
  clearTimeout(timer);
  if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const exited = new Promise((done) => chrome.once('exit', done));
    chrome.kill();
    await exited;
  }
  await new Promise((done) => { server.close(done); server.closeAllConnections(); });
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

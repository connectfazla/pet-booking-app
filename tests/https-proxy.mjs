// Mirror the HTTPS termination used by a hosted Open Paw instance.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'open-paw-test-tls-'));
let tls;
try {
  const key = join(dir, 'key.pem');
  const cert = join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  tls = { key: readFileSync(key), cert: readFileSync(cert) };
} finally {
  rmSync(dir, { recursive: true, force: true });
}
createServer(tls, (req, res) => {
  const upstream = request({
    hostname: '127.0.0.1', port: 4187, path: req.url, method: req.method, headers: req.headers,
  }, result => {
    res.writeHead(result.statusCode, result.headers);
    result.pipe(res);
  });
  upstream.on('error', () => { res.writeHead(502).end(); });
  req.pipe(upstream);
}).listen(4186, 'localhost');

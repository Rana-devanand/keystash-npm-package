// Tiny stand-in for the Keystash API, used to try the CLI without the real backend.
const http = require('http');
const store = new Map();
const KEY = 'ks_testkey_1234567890abcdef';

http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.headers.authorization !== `Bearer ${KEY}`) return send(401, { error: 'This API key is not valid' });
    if (req.url === '/api/cli/whoami') return send(200, { projectId: 'p1', projectName: 'My-API' });
    if (req.url === '/api/cli/push') {
      const { environment, items } = JSON.parse(body);
      const out = { projectName: 'My-API', environment, created: [], updated: [], unchanged: [], failed: [] };
      for (const item of items) {
        const k = `${environment}/${item.name}`;
        if (!store.has(k)) out.created.push(item.name);
        else if (store.get(k) === item.value) out.unchanged.push(item.name);
        else out.updated.push(item.name);
        store.set(k, item.value);
      }
      console.log('PUSH', environment, items.map((i) => i.name).join(','));
      return send(200, out);
    }
    send(404, { error: 'nope' });
  });
}).listen(Number(process.env.PORT || 3571), () => console.log('mock up'));

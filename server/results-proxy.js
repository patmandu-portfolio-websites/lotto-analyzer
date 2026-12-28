const OFFICIAL_API = 'https://pathway.mylotto.co.nz/api/results/v1/results';

export async function resultsProxy(request, response, next) {
  const url = new URL(request.url, 'http://localhost');
  if (!url.pathname.startsWith('/api/lotto-results') && !url.pathname.startsWith('/api/keno-results') && !url.pathname.startsWith('/api/bullseye-results')) return next();
  const match = url.pathname.match(/^\/api\/(lotto|keno|bullseye)-results(?:\/([1-9]\d{0,6}))?$/);
  if (!match || url.search || request.method !== 'GET') {
    response.writeHead(400, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: 'Invalid results request.' }));
    return;
  }
  try {
    const upstream = await fetch(`${OFFICIAL_API}/${match[1]}${match[2] ? `/${match[2]}` : ''}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
    const body = await upstream.text();
    response.writeHead(upstream.ok ? 200 : upstream.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(body);
  } catch (error) {
    console.error('Official Lotto results request failed:', error.message);
    response.writeHead(502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ error: 'Could not retrieve official Lotto results.' }));
  }
}

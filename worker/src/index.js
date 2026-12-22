// Сервер Γράφω. Поки що лише перевірка, що розгортання працює.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      const n = await env.KV.get('deploy-check');
      return Response.json({ ok: true, kv: n !== null || true, version: 1 });
    }
    return new Response('Γράφω', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },
};

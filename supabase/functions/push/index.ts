// Sends due reminders and news from friends. Called by the database's own timer, which proves itself with a secret.
import * as webpush from 'npm:web-push@4.0.0'
declare const Deno: any
const env = (k: string) => Deno.env.get(k) ?? '', URL_ = env('SUPABASE_URL'), KEY = env('SUPABASE_SERVICE_ROLE_KEY')
const rpc = async (f: string, a: unknown) => { const r = await fetch(`${URL_}/rest/v1/rpc/${f}`, { method: 'POST', headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(a) }); if (!r.ok) throw new Error(`${f} ${r.status}`); const t = await r.text(); return t ? JSON.parse(t) : null }
/** The signing keys are made here on first use and never leave the project. */
async function keys() {
  let k = await rpc('srv_config', { key: 'vapid' })
  if (!k) { k = await rpc('srv_config', { key: 'vapid', val: JSON.stringify(webpush.generateVAPIDKeys()) }); await rpc('srv_config', { key: 'vapid_public', val: JSON.parse(k).publicKey }) }
  return JSON.parse(k)
}
Deno.serve(async (req: Request) => {
  const want = await rpc('srv_config', { key: 'cron' }), got = req.headers.get('x-cron') ?? ''
  if (!want || got.length !== want.length || got !== want) return new Response('no', { status: 403 })
  const k = await keys(), due = await rpc('srv_due', {})
  const vapidDetails = { subject: 'https://fieldwork-pink-alpha.vercel.app', publicKey: k.publicKey, privateKey: k.privateKey }
  const r = await Promise.allSettled(due.map(async (d: any) => {
    try { await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify({ body: d.body, tag: d.tag, url: d.tag === 'friends' ? '/#/friends' : '/#/today' }), { vapidDetails, TTL: 3600 }) }
    catch (e: any) { if (e.statusCode === 404 || e.statusCode === 410) await rpc('srv_gone', { endpoint: d.endpoint }); else throw e }
  }))
  return Response.json({ sent: r.filter(x => x.status === 'fulfilled').length, failed: r.filter(x => x.status === 'rejected').length })
})

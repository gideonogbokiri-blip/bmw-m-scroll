// Online leaderboard for the BMW M drive game.
// Serverless function: talks to Neon over its HTTP SQL endpoint with plain fetch (no npm deps).
const CONN = process.env.DATABASE_URL;

async function sql(query, params = []) {
  if (!CONN) throw new Error('DATABASE_URL is not configured');
  const u = new URL(CONN);
  const r = await fetch('https://' + u.host + '/sql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Neon-Connection-String': CONN
    },
    body: JSON.stringify({ query, params })
  });
  if (!r.ok) throw new Error('db error ' + r.status + ': ' + (await r.text()).slice(0, 300));
  return r.json();
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const { rows } = await sql(
        `SELECT name, car, mode, time_ms, drift, created_at
           FROM drive_scores
          ORDER BY time_ms ASC
          LIMIT 10`
      );
      res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=60');
      return res.status(200).json({ scores: rows });
    }
    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') body = JSON.parse(body || '{}');
      body = body || {};
      const name = String(body.name || 'Anonymous').replace(/[^\w \-\.']/g, '').slice(0, 18) || 'Anonymous';
      const car = String(body.car || 'BMW').slice(0, 40);
      const mode = String(body.mode || 'tt').slice(0, 10);
      const time = Math.round(Number(body.time_ms));
      const drift = Math.max(0, Math.round(Number(body.drift) || 0));
      if (!isFinite(time) || time < 400 || time > 3600000) {
        return res.status(400).json({ error: 'invalid lap time' });
      }
      const { rows } = await sql(
        `INSERT INTO drive_scores (name, car, mode, time_ms, drift)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, car, mode, time_ms, drift, created_at`,
        [name, car, mode, time, drift]
      );
      return res.status(201).json({ saved: rows[0] });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
};

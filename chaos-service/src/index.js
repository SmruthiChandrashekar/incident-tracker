import express from 'express';

// A pretend Payments API for demos (docs/design.md section 8.5).
// Its /health answer depends on the current mode, which the /chaos routes change.

const PORT = Number(process.env.PORT) || 4000;
const SLOW_DELAY_MS = 3000;

// healthy: answers at once. broken: 500, database down. slow: healthy, but after 3 seconds.
let mode = 'healthy';

const app = express();

app.get('/health', (req, res) => {
  if (mode === 'broken') {
    res.status(500).json({ status: 'error', database: 'down' });
    return;
  }
  if (mode === 'slow') {
    setTimeout(() => res.json({ status: 'ok', database: 'up' }), SLOW_DELAY_MS);
    return;
  }
  res.json({ status: 'ok', database: 'up' });
});

function setMode(next) {
  return (req, res) => {
    console.log(`[chaos] mode: ${mode} -> ${next}`);
    mode = next;
    res.json({ mode });
  };
}

app.post('/chaos/break', setMode('broken'));
app.post('/chaos/slow', setMode('slow'));
app.post('/chaos/fix', setMode('healthy'));

app.listen(PORT, () => {
  console.log(`[chaos] listening on http://localhost:${PORT} (mode: ${mode})`);
});

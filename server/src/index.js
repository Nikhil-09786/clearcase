import { app } from './app.js';
import { config } from './config.js';
import { sendRiskAlerts } from './lib/riskAlerts.js';

app.listen(config.port, (err) => {
  if (err) throw err;
  console.log(`ClearCase API on http://localhost:${config.port}`);
});

const runAlerts = () => sendRiskAlerts().catch((err) => console.error('Risk alerts failed:', err.message));
runAlerts();
setInterval(runAlerts, 60 * 60_000);

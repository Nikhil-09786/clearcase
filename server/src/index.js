import { app } from './app.js';
import { config } from './config.js';
import { deleteOldFiles } from './lib/retention.js';
import { sendRiskAlerts } from './lib/riskAlerts.js';

app.listen(config.port, (err) => {
  if (err) throw err;
  console.log(`ClearCase API on http://localhost:${config.port}`);
});

async function hourlyJobs() {
  await sendRiskAlerts().catch((err) => console.error('Risk alerts failed:', err.message));
  await deleteOldFiles().catch((err) => console.error('File cleanup failed:', err.message));
}
hourlyJobs();
setInterval(hourlyJobs, 60 * 60_000);

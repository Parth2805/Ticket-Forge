import { createApp } from "./app";

// Read config from the environment (12-factor). Falls back to 3000 in dev.
// Using process.env (not hardcoding) is what makes this "cloud-portable":
// the same code runs locally, in Docker, and later on AWS/Azure.
const PORT = Number(process.env.PORT) || 3000;

const app = createApp();

// This is the ONLY place we open a network port.
app.listen(PORT, () => {
  console.log(`✅ TicketForge API listening on http://localhost:${PORT}`);
  console.log(`   Health check: http://localhost:${PORT}/health`);
});
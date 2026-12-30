import { createArcadeServer } from './server.js';

const server = createArcadeServer();
const url = await server.start();
console.log(`Galera Games Local Arcade Hub listening at ${url}`);

const shutdown = async () => {
  await server.stop();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

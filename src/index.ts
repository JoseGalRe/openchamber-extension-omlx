import { createService } from './openchamber/service/service.ts';

const port = Number(process.env.OPENCHAMBER_SERVICE_PORT);
const token = process.env.OPENCHAMBER_SERVICE_TOKEN;

if (!token || !Number.isSafeInteger(port) || port < 1 || port > 65_535) {
  throw new Error('oMLX requires a service port and token from OpenChamber.');
}

const server = createService(token);

function stop(): void {
  server.close();
  server.closeAllConnections();
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
server.listen(port, '127.0.0.1');

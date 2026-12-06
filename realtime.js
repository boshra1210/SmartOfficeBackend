const { Server } = require('socket.io');

let io = null;

function initSocket(server, corsOptions) {
  io = new Server(server, {
    cors: {
      origin: corsOptions?.origin || true,
      methods: ['GET', 'POST', 'PATCH'],
      credentials: true,
    },
  });

  io.on('connection', (socket) => {
    const officeId = socket.handshake.query?.officeId;
    if (officeId) socket.join(`office:${officeId}`);

    socket.on('office:join', (id) => {
      if (id) socket.join(`office:${id}`);
    });
  });

  return io;
}

function getIO() {
  return io;
}

function emitOfficeUpdate(officeId, payload) {
  if (!io || !officeId) return;
  io.to(`office:${officeId}`).emit('office:update', payload);
  io.emit('office:update', payload);
}

function emitTelemetry(officeId, reading) {
  if (!io || !officeId) return;
  io.to(`office:${officeId}`).emit('telemetry:new', reading);
  io.emit('telemetry:new', reading);
}

function emitDeviceUpdate(deviceId, payload) {
  if (!io || !deviceId) return;
  io.emit('device:update', { deviceId, ...payload });
}

module.exports = { initSocket, getIO, emitOfficeUpdate, emitTelemetry, emitDeviceUpdate };

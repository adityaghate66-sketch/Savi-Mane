let ioInstance = null;

function setIo(io) {
  ioInstance = io;
}

function getIo() {
  return ioInstance;
}

function emitToOrder(orderId, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(`order:${orderId}`).emit(event, payload);
}

function emitToUser(uid, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(`user:${uid}`).emit(event, payload);
}

module.exports = { setIo, getIo, emitToOrder, emitToUser };
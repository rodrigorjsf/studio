import net from 'node:net';

net.Server.prototype.listen = function listen() {
  process.nextTick(() => this.emit('error', Object.assign(new Error('the loopback address is not available'), { code: 'EADDRNOTAVAIL' })));
  return this;
};

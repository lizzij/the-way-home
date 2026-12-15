/**
 * Zero-dependency RFC 6455 WebSocket server for Node.js 20+.
 * Handles HTTP Upgrade on `/ws`, masked client frames (7/16/64-bit),
 * fragmentation, ping/pong keepalives, and clean closes.
 */
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD = 16 * 1024;
const MAX_CONNECTIONS = Number.parseInt(process.env.MAX_WS_CONNECTIONS || '120', 10);
const MAX_PER_IP = Number.parseInt(process.env.MAX_WS_PER_IP || '8', 10);
const MSG_RATE_PER_SEC = 30;
const MSG_BURST = 45;

function encodeFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

export class WsClient extends EventEmitter {
  constructor(socket, id, reqUrl) {
    super();
    this.socket = socket;
    this.id = id;
    this.reqUrl = reqUrl;
    this.closed = false;
    this.alive = true;
    this.buf = Buffer.alloc(0);
    this.fragOpcode = 0;
    this.fragChunks = [];
    this.fragBytes = 0;
    this.tokens = MSG_BURST;
    this.lastTokenAt = Date.now();

    socket.setNoDelay(true);
    socket.on('data', (chunk) => this.onData(chunk));
    socket.on('error', () => this.terminate());
    socket.on('close', () => this.finishClose());
    socket.on('end', () => this.finishClose());
  }

  sendJson(obj) {
    if (this.closed || this.socket.destroyed) return;
    try {
      const payload = Buffer.from(JSON.stringify(obj), 'utf8');
      this.socket.write(encodeFrame(0x1, payload));
    } catch {
      this.terminate();
    }
  }

  ping() {
    if (this.closed || this.socket.destroyed) return;
    try {
      this.socket.write(encodeFrame(0x9, Buffer.alloc(0)));
    } catch {
      this.terminate();
    }
  }

  close(code = 1000) {
    if (this.closed) return;
    this.closed = true;
    try {
      const payload = Buffer.alloc(2);
      payload.writeUInt16BE(code, 0);
      this.socket.end(encodeFrame(0x8, payload));
    } catch {
      this.socket.destroy();
    }
    this.emit('close');
  }

  terminate() {
    if (!this.socket.destroyed) this.socket.destroy();
    this.finishClose();
  }

  finishClose() {
    if (this.closed) return;
    this.closed = true;
    this.emit('close');
  }

  onData(chunk) {
    if (this.closed) return;
    this.buf = Buffer.concat([this.buf, chunk]);
    if (this.buf.length > MAX_PAYLOAD * 2) {
      this.close(1009);
      return;
    }

    while (this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buf.length < 4) return;
        payloadLen = this.buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buf.length < 10) return;
        const big = this.buf.readBigUInt64BE(2);
        if (big > BigInt(MAX_PAYLOAD)) {
          this.close(1009);
          return;
        }
        payloadLen = Number(big);
        offset = 10;
      }

      if (payloadLen > MAX_PAYLOAD) {
        this.close(1009);
        return;
      }

      const maskLen = masked ? 4 : 0;
      const totalLen = offset + maskLen + payloadLen;
      if (this.buf.length < totalLen) return;

      let payload = this.buf.subarray(offset + maskLen, totalLen);
      if (masked) {
        const mask = this.buf.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = payload[i] ^ mask[i & 3];
        }
        payload = unmasked;
      } else {
        payload = Buffer.from(payload);
      }

      this.buf = this.buf.subarray(totalLen);
      this.handleFrame(fin, opcode, payload);
    }
  }

  handleFrame(fin, opcode, payload) {
    if (opcode === 0x8) {
      this.close(1000);
      return;
    }
    if (opcode === 0x9) {
      // Ping -> Pong
      if (!this.closed && !this.socket.destroyed) {
        this.socket.write(encodeFrame(0xA, payload));
      }
      return;
    }
    if (opcode === 0xA) {
      this.alive = true;
      return;
    }

    if (opcode === 0x0) {
      if (!this.fragOpcode) return;
      this.fragBytes += payload.length;
      if (this.fragBytes > MAX_PAYLOAD) {
        this.fragOpcode = 0;
        this.fragChunks = [];
        this.fragBytes = 0;
        this.close(1009);
        return;
      }
      this.fragChunks.push(payload);
      if (!fin) return;
      const full = Buffer.concat(this.fragChunks);
      const op = this.fragOpcode;
      this.fragOpcode = 0;
      this.fragChunks = [];
      this.fragBytes = 0;
      if (op === 0x1) this.emitText(full);
      return;
    }

    if (opcode === 0x1) {
      if (!fin) {
        this.fragOpcode = 0x1;
        this.fragChunks = [payload];
        this.fragBytes = payload.length;
        return;
      }
      this.emitText(payload);
    }
  }

  emitText(buf) {
    this.alive = true;
    const now = Date.now();
    const elapsed = (now - this.lastTokenAt) / 1000;
    this.lastTokenAt = now;
    this.tokens = Math.min(MSG_BURST, this.tokens + elapsed * MSG_RATE_PER_SEC);
    if (this.tokens < 1) {
      this.close(1008);
      return;
    }
    this.tokens -= 1;
    try {
      const msg = JSON.parse(buf.toString('utf8'));
      if (msg && typeof msg === 'object') {
        this.emit('message', msg);
      }
    } catch {
      // Ignore malformed JSON frames cleanly
    }
  }
}

function clientIp(req, socket) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return socket.remoteAddress || 'unknown';
}

export function attachWebSocketServer(httpServer, pathPrefix = '/ws', opts = {}) {
  const emitter = new EventEmitter();
  const clients = new Set();
  const perIp = new Map();
  const allowedOrigin = opts.allowedOrigin || '*';
  let seq = 1;

  httpServer.on('upgrade', (req, socket) => {
    const reqUrl = req.url || '/';
    const pathname = reqUrl.split('?')[0];
    if (pathname !== pathPrefix) {
      socket.destroy();
      return;
    }
    if (allowedOrigin !== '*') {
      const origin = String(req.headers.origin || '');
      if (origin && origin !== allowedOrigin) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
    }
    const ip = clientIp(req, socket);
    const ipCount = perIp.get(ip) || 0;
    if (clients.size >= MAX_CONNECTIONS || ipCount >= MAX_PER_IP) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
      socket.destroy();
      return;
    }
    const key = req.headers['sec-websocket-key'];
    const upgrade = String(req.headers.upgrade || '').toLowerCase();
    if (!key || upgrade !== 'websocket') {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(key + GUID)
      .digest('base64');
    const headers = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n',
    ].join('\r\n');
    socket.write(headers);

    const id = `p${seq++}_${crypto.randomBytes(3).toString('hex')}`;
    const client = new WsClient(socket, id, reqUrl);
    clients.add(client);
    perIp.set(ip, ipCount + 1);
    client.on('close', () => {
      clients.delete(client);
      const cur = (perIp.get(ip) || 1) - 1;
      if (cur <= 0) perIp.delete(ip);
      else perIp.set(ip, cur);
    });
    emitter.emit('connection', client);
  });

  const heartbeat = setInterval(() => {
    for (const c of clients) {
      if (!c.alive) {
        c.terminate();
        continue;
      }
      c.alive = false;
      c.ping();
    }
  }, 25000);
  heartbeat.unref?.();

  emitter.clients = clients;
  emitter.closeAll = () => {
    clearInterval(heartbeat);
    for (const c of clients) c.close(1001);
  };
  return emitter;
}

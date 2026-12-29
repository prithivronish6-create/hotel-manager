import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import express from 'express';
import QRCode from 'qrcode';
import { WebSocket, WebSocketServer } from 'ws';

const scryptAsync = promisify(crypto.scrypt);

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Confinement-safe directory for all hotel data (mirrors user's C:\Hotel folder structure)
const CATALOG_DIR = path.resolve(__dirname, 'hotel_catalog');
const CATALOG_FILE = path.join(CATALOG_DIR, 'catalog.json');
const TABLES_FILE = path.join(CATALOG_DIR, 'tables.json');
const BILLS_FILE = path.join(CATALOG_DIR, 'bills.json');
const RESERVATIONS_FILE = path.join(CATALOG_DIR, 'reservations.json');
const CONFIG_FILE = path.join(CATALOG_DIR, 'config.json');

if (!fs.existsSync(CATALOG_DIR)) {
  fs.mkdirSync(CATALOG_DIR, { recursive: true });
}

// Encryption & signing keys from env with HKDF domain separation (random in-memory fallback so secrets are never hardcoded)
const RAW_DATA_KEY = process.env.HOTEL_DATA_KEY || '';
const ENCRYPTION_KEY = RAW_DATA_KEY.length >= 16
  ? Buffer.from(crypto.hkdfSync('sha256', Buffer.from(RAW_DATA_KEY, 'utf-8'), Buffer.from('crown-hotel-salt-v1'), Buffer.from('aes-256-gcm-pii'), 32))
  : crypto.randomBytes(32);

const QR_ENV_SECRET = RAW_DATA_KEY.length >= 16
  ? Buffer.from(crypto.hkdfSync('sha256', Buffer.from(RAW_DATA_KEY, 'utf-8'), Buffer.from('crown-hotel-salt-v1'), Buffer.from('hmac-qr-sig'), 32)).toString('hex')
  : '';
const ENV_ADMIN_PASSCODE = (process.env.HOTEL_ADMIN_PASSCODE || '').trim();
const ENV_APP_URL = (process.env.APP_URL || '').trim();

interface StoredConfig {
  adminHash?: string;
  adminSalt?: string;
  claimedAt?: number;
  billSeq?: number;
  orderSeq?: number;
  reservationSeq?: number;
  qrSigningSecret?: string;
}

interface StoredReservation {
  reservationId: string;
  tableId: string;
  tableLabel: string;
  date: string;
  timeSlot: string;
  partySize: number;
  notes: string;
  status: 'pending' | 'confirmed' | 'seated' | 'cancelled';
  guestSummaryMasked: string;
  encryptedCustomer: string;
  createdAt: number;
  updatedAt: number;
}

interface TableRow {
  id: string;
  number: number;
  label: string;
  seats: number;
  zone: string;
  position: { x: number; z: number };
}

interface DishRow {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  category: string;
  price: number;
  prepMinutes: number;
  spice: 'mild' | 'medium' | 'spicy';
  descriptionEn: string;
  descriptionTa: string;
  voiceTextTa: string;
  voiceTextEn: string;
  image?: string;
  illustrationKey?: string;
  popular?: boolean;
  available: boolean;
}

interface OrderItem {
  dishId: string;
  nameEn: string;
  nameTa: string;
  price: number;
  qty: number;
}

interface LiveOrder {
  orderId: string;
  tableId: string;
  tableLabel: string;
  sessionId: string;
  guestName: string;
  guestMobileMasked: string;
  items: OrderItem[];
  notes: string;
  status: 'queued' | 'cooking' | 'ready' | 'picked_up' | 'served';
  subtotal: number;
  createdAt: number;
  updatedAt: number;
}

interface LiveSession {
  sessionId: string;
  tableId: string;
  tableLabel: string;
  guestName: string;
  guestMobile: string; // Held ONLY in volatile memory until bill settlement, then encrypted into bill & purged
  guestMobileMasked: string;
  startedAt: number;
  lastActivityAt: number;
  orderCount: number;
  runningSubtotal: number;
  cgst: number;
  sgst: number;
  runningTotal: number;
}

interface ArchivedBill {
  billId: string;
  tableId: string;
  tableLabel: string;
  items: OrderItem[];
  subtotal: number;
  cgst: number;
  sgst: number;
  total: number;
  paymentMethod: 'cash' | 'upi' | 'card';
  settledAt: number;
  settledBy: string;
  guestSummaryMasked: string;
  encryptedCustomer: string;
  rating?: number;
  review?: string;
}

interface StaffSession {
  token: string;
  role: 'kitchen' | 'waiter' | 'reception' | 'admin';
  createdAt: number;
  expiresAt: number;
}

// ---------- Safe Atomic File Persistence ----------
let writeChain: Promise<void> = Promise.resolve();

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function queueAtomicWrite(filePath: string, data: unknown): Promise<void> {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(CATALOG_DIR + path.sep)) {
    return Promise.reject(new Error('Invalid storage path'));
  }
  const serialized = JSON.stringify(data, null, 2);
  writeChain = writeChain.then(async () => {
    const tmp = `${resolved}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    await fs.promises.writeFile(tmp, serialized, { encoding: 'utf-8', mode: 0o600 });
    await fs.promises.rename(tmp, resolved);
  }).catch((err) => {
    console.error('Atomic write error:', err);
  });
  return writeChain;
}

let configSaveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleConfigPersist(): void {
  if (configSaveTimer) return;
  configSaveTimer = setTimeout(() => {
    configSaveTimer = null;
    void queueAtomicWrite(CONFIG_FILE, storedConfig);
  }, 150);
  configSaveTimer.unref?.();
}

// ---------- Crypto Helpers ----------
function encryptPII(payload: { guestName: string; guestMobile: string }): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptPII(ciphertext: string): { guestName: string; guestMobile: string } | null {
  try {
    const parts = ciphertext.split(':');
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const data = Buffer.from(parts[2], 'base64');
    if (iv.length !== 12 || tag.length !== 16 || data.length === 0) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf-8');
    return JSON.parse(decrypted) as { guestName: string; guestMobile: string };
  } catch {
    return null;
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function stripControlChars(input: string): string {
  return input.replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

function signTableId(tableId: string): string {
  return crypto.createHmac('sha256', QR_SIGNING_SECRET).update(tableId).digest('hex').slice(0, 12);
}

async function hashPasscodeAsync(passcode: string, salt?: string): Promise<{ hash: string; salt: string }> {
  const useSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(passcode, useSalt, 64)) as Buffer;
  return { hash: derived.toString('hex'), salt: useSalt };
}

async function verifyPasscodeAsync(passcode: string, expectedHash: string, salt: string): Promise<boolean> {
  try {
    const { hash } = await hashPasscodeAsync(passcode, salt);
    const actual = Buffer.from(hash, 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    if (actual.length !== expected.length || actual.length === 0) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function maskMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `••••••${digits.slice(-4)}`;
}

// ---------- Authoritative In-Memory State ----------
const catalog: DishRow[] = readJsonSafe<DishRow[]>(CATALOG_FILE, []);
const tables: TableRow[] = readJsonSafe<TableRow[]>(TABLES_FILE, []);
const archivedBills: ArchivedBill[] = readJsonSafe<ArchivedBill[]>(BILLS_FILE, []);
const reservations: StoredReservation[] = readJsonSafe<StoredReservation[]>(RESERVATIONS_FILE, []);
const storedConfig: StoredConfig = readJsonSafe<StoredConfig>(CONFIG_FILE, {
  billSeq: archivedBills.length + 1001,
  orderSeq: 1,
  reservationSeq: reservations.length + 101,
});

// Keep QR signatures stable across server restarts when HOTEL_DATA_KEY is not set
const QR_SIGNING_SECRET = (() => {
  if (QR_ENV_SECRET.length >= 16) return QR_ENV_SECRET;
  if (storedConfig.qrSigningSecret && storedConfig.qrSigningSecret.length >= 32) {
    return storedConfig.qrSigningSecret;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  storedConfig.qrSigningSecret = generated;
  void queueAtomicWrite(CONFIG_FILE, storedConfig);
  return generated;
})();

// Volatile live tables/orders: purged IMMEDIATELY once a bill is settled!
const liveSessions = new Map<string, LiveSession>();
const liveOrders = new Map<string, LiveOrder>();
// Staff bearer tokens indexed by SHA-256 hash so raw tokens are never stored in memory
const staffTokens = new Map<string, StaffSession>();
const settlingTables = new Set<string>();
let setupInProgress = false;
const MAX_STAFF_TOKENS = 300;

// Generous per-IP API rate limiter tuned for 50–100+ concurrent guests on shared hotel Wi-Fi NAT
const ipBuckets = new Map<string, { count: number; resetAt: number }>();
// Strict failed-login brute-force limiter (only counts FAILED logins so 50+ valid simultaneous logins always succeed!)
const authFailBuckets = new Map<string, { count: number; resetAt: number }>();
// Table check-in collision limiter (stops guessing a seated guest's mobile number)
const checkInFailBuckets = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: express.Request): string {
  return String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

function checkRateLimit(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const ip = getClientIp(req);
  const now = Date.now();
  let bucket = ipBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 0, resetAt: now + 60_000 };
    if (ipBuckets.size > 10_000) ipBuckets.clear();
    ipBuckets.set(ip, bucket);
  }
  bucket.count += 1;
  if (bucket.count > 1200) {
    res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    return;
  }
  next();
}

function isAuthRateLimited(ip: string): boolean {
  const now = Date.now();
  const bucket = authFailBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) return false;
  return bucket.count >= 12;
}

function recordAuthFailure(ip: string): void {
  const now = Date.now();
  let bucket = authFailBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 0, resetAt: now + 15 * 60_000 };
    if (authFailBuckets.size > 10_000) authFailBuckets.clear();
    authFailBuckets.set(ip, bucket);
  }
  bucket.count += 1;
}

function isCheckInFailLimited(key: string): boolean {
  const now = Date.now();
  const bucket = checkInFailBuckets.get(key);
  if (!bucket || now > bucket.resetAt) return false;
  return bucket.count >= 10;
}

function recordCheckInFailure(key: string): void {
  const now = Date.now();
  let bucket = checkInFailBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 0, resetAt: now + 10 * 60_000 };
    if (checkInFailBuckets.size > 10_000) checkInFailBuckets.clear();
    checkInFailBuckets.set(key, bucket);
  }
  bucket.count += 1;
}

function sanitizeBillForClient(bill: ArchivedBill): Omit<ArchivedBill, 'encryptedCustomer'> {
  const { encryptedCustomer: _omit, ...safe } = bill;
  return safe;
}

function sanitizeReservation(resv: StoredReservation, decrypt = false) {
  const { encryptedCustomer, ...safe } = resv;
  if (!decrypt) return safe;
  const pii = decryptPII(encryptedCustomer);
  return {
    ...safe,
    guestName: pii?.guestName || resv.guestSummaryMasked,
    guestMobile: pii?.guestMobile || '',
  };
}

function isSafeDishImageUrl(raw: string): boolean {
  const clean = raw.trim();
  if (!clean) return false;
  if (/^\/(src\/assets|assets)\/[a-zA-Z0-9._\-\/]+$/.test(clean) && !clean.includes('..')) {
    return true;
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

const VALID_TIME_SLOTS = [
  '07:30 AM', '08:30 AM', '09:30 AM', '10:30 AM',
  '12:00 PM', '01:00 PM', '02:00 PM', '03:00 PM',
  '05:30 PM', '06:30 PM', '07:30 PM', '08:30 PM', '09:30 PM',
];

function broadcastPublic(payload: unknown): void {
  const text = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) client.send(text);
  }
}

function issueStaffToken(role: StaffSession['role']): string {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const hashed = hashToken(rawToken);
  if (staffTokens.size >= MAX_STAFF_TOKENS) {
    const oldestKey = staffTokens.keys().next().value;
    if (oldestKey) staffTokens.delete(oldestKey);
  }
  staffTokens.set(hashed, {
    token: hashed,
    role,
    createdAt: Date.now(),
    expiresAt: Date.now() + 12 * 60 * 60 * 1000,
  });
  return rawToken;
}

// Periodic cleanup keeps memory flat under continuous 24/7 operation
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of ipBuckets) if (now > v.resetAt) ipBuckets.delete(k);
  for (const [k, v] of authFailBuckets) if (now > v.resetAt) authFailBuckets.delete(k);
  for (const [k, v] of checkInFailBuckets) if (now > v.resetAt) checkInFailBuckets.delete(k);
  for (const [k, v] of staffTokens) if (now > v.expiresAt) staffTokens.delete(k);
}, 5 * 60_000);
cleanupInterval.unref?.();

function roundCurrency(val: number): number {
  return Math.round(val * 100) / 100;
}

function sanitizeSession(session: LiveSession) {
  return {
    sessionId: session.sessionId,
    tableId: session.tableId,
    tableLabel: session.tableLabel,
    guestName: session.guestName,
    guestMobileMasked: session.guestMobileMasked,
    startedAt: session.startedAt,
    lastActivityAt: session.lastActivityAt,
    orderCount: session.orderCount,
    runningSubtotal: session.runningSubtotal,
    cgst: session.cgst,
    sgst: session.sgst,
    runningTotal: session.runningTotal,
  };
}

function getSystemMetrics(activeConnections: number) {
  return {
    activeConnections,
    activeTables: liveSessions.size,
    openOrders: Array.from(liveOrders.values()).filter((o) => o.status !== 'served').length,
    archivedBillsCount: archivedBills.length,
    storageMode: 'hotel_catalog/ (Atomic JSON + AES-256-GCM)',
    retentionPolicy: 'Permanent bills only — table sessions purged on settlement',
    serverTime: Date.now(),
  };
}

// Recompute running bill for a table from its live orders
function recomputeTableTotals(tableId: string): LiveSession | null {
  const session = liveSessions.get(tableId);
  if (!session) return null;
  let subtotal = 0;
  let count = 0;
  for (const order of liveOrders.values()) {
    if (order.tableId === tableId) {
      subtotal += order.subtotal;
      count += 1;
    }
  }
  const cgst = roundCurrency(subtotal * 0.025);
  const sgst = roundCurrency(subtotal * 0.025);
  session.runningSubtotal = roundCurrency(subtotal);
  session.cgst = cgst;
  session.sgst = sgst;
  session.runningTotal = roundCurrency(subtotal + cgst + sgst);
  session.orderCount = count;
  session.lastActivityAt = Date.now();
  return session;
}

function extractStaffSessionByToken(rawToken: string): StaffSession | null {
  if (!rawToken || rawToken.length < 16 || rawToken.length > 256) return null;
  const hashed = hashToken(rawToken);
  const sess = staffTokens.get(hashed);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    staffTokens.delete(hashed);
    return null;
  }
  return sess;
}

function extractStaffSession(req: express.Request): StaffSession | null {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  return extractStaffSessionByToken(authHeader.slice(7).trim());
}

function requireStaff(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const sess = extractStaffSession(req);
  if (!sess) {
    res.status(401).json({ error: 'Staff sign-in required.' });
    return;
  }
  (req as express.Request & { staffSession?: StaffSession }).staffSession = sess;
  next();
}

function requireAdminOrReception(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const sess = extractStaffSession(req);
  if (!sess) {
    res.status(401).json({ error: 'Staff sign-in required.' });
    return;
  }
  if (sess.role !== 'admin' && sess.role !== 'reception') {
    res.status(403).json({ error: 'Reception or Admin access required for this action.' });
    return;
  }
  (req as express.Request & { staffSession?: StaffSession }).staffSession = sess;
  next();
}

function isTrustedOrigin(originStr: string, reqHost: string, forwardedHost: string): boolean {
  try {
    const parsed = new URL(originStr);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const targetHost = parsed.host.toLowerCase();
    const candidates = new Set<string>();
    if (reqHost) candidates.add(reqHost.toLowerCase());
    if (forwardedHost) {
      forwardedHost.split(',').forEach((h) => {
        const clean = h.trim().toLowerCase();
        if (clean) candidates.add(clean);
      });
    }
    if (ENV_APP_URL) {
      try { candidates.add(new URL(ENV_APP_URL).host.toLowerCase()); } catch { /* ignore */ }
    }
    if (candidates.has(targetHost)) return true;
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
    if (hostname.endsWith('.run.app')) return true;
    return false;
  } catch {
    return false;
  }
}

function sanitizePublicQrBase(rawBase: string): string | null {
  try {
    const parsed = new URL(rawBase.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'aistudio.google.com' || host === 'studio.google.com') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function needsAdminSetup(): boolean {
  if (ENV_ADMIN_PASSCODE.length > 0) return false;
  return !(storedConfig.adminHash && storedConfig.adminSalt);
}

// ---------- Express + HTTP + WebSocket Setup ----------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Defensive security headers (iframe-compatible — never sets X-Frame-Options: DENY)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  if (IS_PROD) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use(express.json({ limit: '256kb' }));
app.use('/api', checkRateLimit);
// Prevent browsers or intermediary proxies from caching auth, staff, or guest session data
app.use(['/api/auth', '/api/staff', '/api/customer'], (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
});

const MAX_WS_GLOBAL = 600;
const MAX_WS_PER_IP = 80;
const wsIpCounts = new Map<string, number>();

const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 16 * 1024,
  verifyClient: ({ req }, done) => {
    if (wss.clients.size >= MAX_WS_GLOBAL) {
      done(false, 503, 'Server busy');
      return;
    }
    const origin = String(req.headers.origin || '').trim();
    if (origin) {
      const host = String(req.headers.host || '');
      const fwdHost = String(req.headers['x-forwarded-host'] || '');
      if (!isTrustedOrigin(origin, host, fwdHost)) {
        done(false, 403, 'Untrusted origin');
        return;
      }
    }
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim().slice(0, 64);
    const current = wsIpCounts.get(ip) || 0;
    if (current >= MAX_WS_PER_IP) {
      done(false, 429, 'Too many connections');
      return;
    }
    done(true);
  },
});

interface WsClientMeta {
  isAlive: boolean;
  staffTokenHash: string | null;
  tableId: string | null;
  sessionId: string | null;
  ip: string;
  msgCount: number;
  msgResetAt: number;
}

const wsClients = new Map<WebSocket, WsClientMeta>();

function sendSafe(client: WebSocket, payload: unknown): void {
  if (client.readyState === WebSocket.OPEN) {
    client.send(JSON.stringify(payload));
  }
}

// Debounced public metrics broadcast (prevents N^2 frame storms when 50+ guests connect simultaneously)
let metricsTimer: ReturnType<typeof setTimeout> | null = null;
function broadcastMetrics(): void {
  if (metricsTimer) return;
  metricsTimer = setTimeout(() => {
    metricsTimer = null;
    const payload = JSON.stringify({ type: 'metrics:update', metrics: getSystemMetrics(wss.clients.size) });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(payload);
    }
  }, 250);
  metricsTimer.unref?.();
}

// Scoped broadcast: ONLY authenticated staff sockets & the owning table's verified session receive order events!
function broadcastScoped(payload: unknown, targetTableId?: string, staffOnly = false): void {
  const text = JSON.stringify(payload);
  for (const [client, meta] of wsClients) {
    if (client.readyState !== WebSocket.OPEN) continue;
    // Validate live staff token expiry before sending sensitive events
    if (meta.staffTokenHash) {
      const staffSess = staffTokens.get(meta.staffTokenHash);
      if (!staffSess || Date.now() > staffSess.expiresAt) {
        meta.staffTokenHash = null;
      } else {
        client.send(text);
        continue;
      }
    }
    if (staffOnly || !targetTableId) continue;
    if (meta.tableId === targetTableId && meta.sessionId) {
      const liveSess = liveSessions.get(targetTableId);
      if (liveSess && timingSafeStringEqual(liveSess.sessionId, meta.sessionId)) {
        client.send(text);
      }
    }
  }
}

function revokeStaffSocketToken(hashedToken: string): void {
  for (const [, meta] of wsClients) {
    if (meta.staffTokenHash === hashedToken) {
      meta.staffTokenHash = null;
    }
  }
}

// Heartbeat to keep 50+ concurrent connections clean and prevent ghost sockets
const heartbeatInterval = setInterval(() => {
  for (const [client, meta] of wsClients) {
    if (!meta.isAlive) {
      wsClients.delete(client);
      client.terminate();
      continue;
    }
    meta.isAlive = false;
    client.ping();
  }
}, 25_000);

wss.on('connection', (socket, req) => {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim().slice(0, 64);
  wsIpCounts.set(ip, (wsIpCounts.get(ip) || 0) + 1);

  const meta: WsClientMeta = {
    isAlive: true,
    staffTokenHash: null,
    tableId: null,
    sessionId: null,
    ip,
    msgCount: 0,
    msgResetAt: Date.now() + 60_000,
  };
  wsClients.set(socket, meta);

  let cleaned = false;
  const releaseConn = () => {
    if (cleaned) return;
    cleaned = true;
    wsClients.delete(socket);
    const nextCount = (wsIpCounts.get(ip) || 1) - 1;
    if (nextCount <= 0) wsIpCounts.delete(ip);
    else wsIpCounts.set(ip, nextCount);
    broadcastMetrics();
  };

  socket.on('pong', () => {
    meta.isAlive = true;
  });

  socket.on('message', (raw) => {
    const now = Date.now();
    if (now > meta.msgResetAt) {
      meta.msgCount = 0;
      meta.msgResetAt = now + 60_000;
    }
    meta.msgCount += 1;
    if (meta.msgCount > 60) {
      socket.close(1008, 'Rate limit exceeded');
      return;
    }

    try {
      const msg = JSON.parse(raw.toString()) as {
        type?: unknown;
        token?: unknown;
        tableId?: unknown;
        sessionId?: unknown;
      };
      if (msg.type === 'ping') {
        sendSafe(socket, { type: 'pong', ts: now });
      } else if (msg.type === 'auth' && typeof msg.token === 'string') {
        if (isAuthRateLimited(ip)) {
          meta.staffTokenHash = null;
          return;
        }
        const staffSess = extractStaffSessionByToken(msg.token.trim());
        if (staffSess) {
          meta.staffTokenHash = staffSess.token;
          sendSafe(socket, {
            type: 'init',
            tables,
            orders: Array.from(liveOrders.values()).sort((a, b) => a.createdAt - b.createdAt),
            sessions: Array.from(liveSessions.values()).map(sanitizeSession),
            metrics: getSystemMetrics(wss.clients.size),
          });
        } else {
          meta.staffTokenHash = null;
          recordAuthFailure(ip);
        }
      } else if (msg.type === 'unauth') {
        meta.staffTokenHash = null;
      } else if (
        msg.type === 'subscribe_table' &&
        typeof msg.tableId === 'string' &&
        typeof msg.sessionId === 'string'
      ) {
        const tid = msg.tableId.trim().toUpperCase();
        const liveSess = liveSessions.get(tid);
        if (liveSess && timingSafeStringEqual(liveSess.sessionId, msg.sessionId)) {
          meta.tableId = tid;
          meta.sessionId = liveSess.sessionId;
          const ownOrders = Array.from(liveOrders.values())
            .filter((o) => o.tableId === tid)
            .sort((a, b) => a.createdAt - b.createdAt);
          sendSafe(socket, {
            type: 'init',
            tables,
            orders: ownOrders,
            sessions: [sanitizeSession(liveSess)],
            metrics: getSystemMetrics(wss.clients.size),
          });
        }
      }
    } catch {
      // Ignore malformed messages safely
    }
  });

  // Unauthenticated initial snapshot: strictly public (NO orders, NO guest names, NO session IDs!)
  sendSafe(socket, {
    type: 'init',
    tables,
    orders: [],
    sessions: [],
    metrics: getSystemMetrics(wss.clients.size),
  });

  broadcastMetrics();

  socket.on('close', releaseConn);
  socket.on('error', releaseConn);
});

wss.on('close', () => {
  clearInterval(heartbeatInterval);
  clearInterval(cleanupInterval);
});

// ---------- Public Endpoints (Catalog, Tables, Customer Table QR Ordering) ----------

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, metrics: getSystemMetrics(wss.clients.size) });
});

app.get('/api/catalog', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    catalog,
    categories: ['tiffin', 'dosa', 'rice', 'snacks', 'beverages', 'sweets'],
  });
});

app.get('/api/tables', (_req, res) => {
  const signedTables = tables.map((t) => {
    const qrSig = signTableId(t.id);
    return {
      ...t,
      qrSig,
      qrPath: `/?table=${encodeURIComponent(t.id)}&sig=${encodeURIComponent(qrSig)}`,
    };
  });
  res.json({
    tables: signedTables,
    activeTableIds: Array.from(liveSessions.keys()),
  });
});

// Server-side scannable QR PNG generator (works reliably on every browser, mobile, and print view)
app.get('/api/tables/:tableId/qr.png', async (req, res) => {
  const tableId = String(req.params.tableId || '').trim().toUpperCase();
  const table = tables.find((t) => t.id === tableId);
  if (!table) {
    res.status(404).json({ error: 'Table not found.' });
    return;
  }

  let origin = '';
  const rawBase = typeof req.query.base === 'string' ? req.query.base.trim() : '';
  const reqHost = req.get('host') || `localhost:${PORT}`;
  if (rawBase) {
    origin = sanitizePublicQrBase(rawBase) || '';
  }
  if (!origin) {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
    origin = `${proto}://${reqHost}`;
  }

  const useCleanLink = req.query.clean === '1';
  const qrSig = signTableId(table.id);
  const qrUrl = useCleanLink
    ? `${origin}/?table=${encodeURIComponent(table.id)}`
    : `${origin}/?table=${encodeURIComponent(table.id)}&sig=${encodeURIComponent(qrSig)}`;

  try {
    const pngBuffer = await QRCode.toBuffer(qrUrl, {
      type: 'png',
      width: 480,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#1A1410', light: '#FFFFFF' },
    });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="Crown_Hotel_${table.id}_QR.png"`);
    }
    res.send(pngBuffer);
  } catch (err) {
    console.error('QR generation failed:', err);
    res.status(500).json({ error: 'Unable to generate QR image.' });
  }
});

// Customer check-in: strictly Table Number + Name + 10-digit Mobile Number
app.post('/api/customer/session', (req, res) => {
  const { tableId, guestName, guestMobile, sig, sessionId } = req.body as {
    tableId?: unknown;
    guestName?: unknown;
    guestMobile?: unknown;
    sig?: unknown;
    sessionId?: unknown;
  };

  if (typeof tableId !== 'string' || typeof guestName !== 'string' || typeof guestMobile !== 'string') {
    res.status(400).json({ error: 'Please enter table number, your name, and mobile number.' });
    return;
  }

  const table = tables.find((t) => t.id === tableId.trim().toUpperCase());
  if (!table) {
    res.status(400).json({ error: 'Selected table does not exist.' });
    return;
  }

  // Verify QR signature with timing-safe comparison if provided via QR scan
  if (typeof sig === 'string' && sig.length > 0 && !timingSafeStringEqual(sig, signTableId(table.id))) {
    res.status(403).json({ error: 'Invalid or expired table QR code. Please scan the table card again.' });
    return;
  }

  const cleanName = stripControlChars(guestName).slice(0, 60);
  const digits = guestMobile.replace(/\D/g, '');
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Please enter your name (at least 2 letters).' });
    return;
  }
  if (digits.length < 10 || digits.length > 15) {
    res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    return;
  }

  let session = liveSessions.get(table.id);
  if (!session) {
    session = {
      sessionId: `SES-${crypto.randomBytes(16).toString('hex').toUpperCase()}`,
      tableId: table.id,
      tableLabel: table.label,
      guestName: cleanName,
      guestMobile: digits,
      guestMobileMasked: maskMobile(digits),
      startedAt: Date.now(),
      lastActivityAt: Date.now(),
      orderCount: 0,
      runningSubtotal: 0,
      cgst: 0,
      sgst: 0,
      runningTotal: 0,
    };
    liveSessions.set(table.id, session);
  } else {
    // Prevent another stranger from overwriting, hijacking, or brute-forcing an occupied table session!
    const failKey = `${getClientIp(req)}:${table.id}`;
    if (isCheckInFailLimited(failKey)) {
      res.status(429).json({ error: 'Too many check-in attempts for this table. Please ask reception.' });
      return;
    }
    const mobileMatches = timingSafeStringEqual(session.guestMobile, digits);
    const tokenMatches = typeof sessionId === 'string' && sessionId.length > 0 && timingSafeStringEqual(session.sessionId, sessionId);
    if (!mobileMatches && !tokenMatches) {
      recordCheckInFailure(failKey);
      res.status(409).json({
        error: 'This table already has an active guest session. Please check your table number or ask reception.',
      });
      return;
    }
    session.guestName = cleanName;
    session.lastActivityAt = Date.now();
  }

  broadcastPublic({
    type: 'table:availability',
    activeTableIds: Array.from(liveSessions.keys()),
  });

  const tableOrders = Array.from(liveOrders.values()).filter((o) => o.tableId === table.id);
  res.json({
    session: sanitizeSession(session),
    orders: tableOrders,
  });
});

// Fetch live orders for a specific table (requires matching x-session-id header for privacy!)
app.get('/api/customer/table/:tableId', (req, res) => {
  const tableId = String(req.params.tableId || '').toUpperCase();
  const session = liveSessions.get(tableId);
  if (!session) {
    res.json({ occupied: false, session: null, orders: [] });
    return;
  }
  const providedSessionId = String(req.headers['x-session-id'] || '').trim();
  if (!providedSessionId || !timingSafeStringEqual(session.sessionId, providedSessionId)) {
    res.json({ occupied: true, tableId, session: null, orders: [] });
    return;
  }
  const tableOrders = Array.from(liveOrders.values())
    .filter((o) => o.tableId === tableId)
    .sort((a, b) => a.createdAt - b.createdAt);
  res.json({
    occupied: true,
    session: sanitizeSession(session),
    orders: tableOrders,
  });
});

// Place a new order from a table (broadcasts instantly to Kitchen, Waiter, and Reception)
app.post('/api/customer/orders', (req, res) => {
  const { tableId, sessionId, items, notes } = req.body as {
    tableId?: unknown;
    sessionId?: unknown;
    items?: unknown;
    notes?: unknown;
  };

  if (typeof tableId !== 'string' || typeof sessionId !== 'string' || !Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Your order is empty. Please tap a dish to add it.' });
    return;
  }

  const normalizedTableId = tableId.trim().toUpperCase();
  const session = liveSessions.get(normalizedTableId);
  if (!session || !timingSafeStringEqual(session.sessionId, sessionId)) {
    res.status(401).json({ error: 'Table session expired or settled. Please check in again.' });
    return;
  }

  // Authoritative server-side price calculation + merge duplicate dishIds (never trust client prices!)
  const mergedOrderItems = new Map<string, OrderItem>();
  for (const rawItem of items.slice(0, 40)) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const { dishId, qty } = rawItem as { dishId?: unknown; qty?: unknown };
    if (typeof dishId !== 'string' || typeof qty !== 'number' || !Number.isFinite(qty)) continue;
    const cleanQty = Math.floor(qty);
    if (cleanQty <= 0 || cleanQty > 30) continue;
    const dish = catalog.find((d) => d.id === dishId && d.available);
    if (!dish) continue;
    const existing = mergedOrderItems.get(dish.id);
    if (existing) {
      existing.qty = Math.min(30, existing.qty + cleanQty);
    } else {
      mergedOrderItems.set(dish.id, {
        dishId: dish.id,
        nameEn: dish.nameEn,
        nameTa: dish.nameTa,
        price: dish.price,
        qty: cleanQty,
      });
    }
  }
  const verifiedItems = Array.from(mergedOrderItems.values());
  const subtotal = verifiedItems.reduce((sum, i) => sum + i.price * i.qty, 0);

  if (verifiedItems.length === 0) {
    res.status(400).json({ error: 'No valid dishes found in your order.' });
    return;
  }

  storedConfig.orderSeq = (storedConfig.orderSeq || 1) + 1;
  scheduleConfigPersist();
  const orderId = `KOT-${String(storedConfig.orderSeq).padStart(4, '0')}`;
  const cleanNotes = typeof notes === 'string' ? stripControlChars(notes).slice(0, 200) : '';

  const order: LiveOrder = {
    orderId,
    tableId: session.tableId,
    tableLabel: session.tableLabel,
    sessionId: session.sessionId,
    guestName: session.guestName,
    guestMobileMasked: session.guestMobileMasked,
    items: verifiedItems,
    notes: cleanNotes,
    status: 'queued',
    subtotal: roundCurrency(subtotal),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  liveOrders.set(order.orderId, order);
  const updatedSession = recomputeTableTotals(session.tableId)!;

  broadcastScoped({
    type: 'order:created',
    order,
    session: sanitizeSession(updatedSession),
    metrics: getSystemMetrics(wss.clients.size),
  }, session.tableId);

  res.status(201).json({
    order,
    session: sanitizeSession(updatedSession),
  });
});

// Alter a placed order ONLY while still queued (locked once the cook starts cooking!)
app.patch('/api/customer/orders/:orderId', (req, res) => {
  const orderId = String(req.params.orderId || '').trim().toUpperCase();
  const { tableId, sessionId, items, notes } = req.body as {
    tableId?: unknown;
    sessionId?: unknown;
    items?: unknown;
    notes?: unknown;
  };

  if (typeof tableId !== 'string' || typeof sessionId !== 'string' || !Array.isArray(items)) {
    res.status(400).json({ error: 'Invalid order update request.' });
    return;
  }

  const order = liveOrders.get(orderId);
  if (!order) {
    res.status(404).json({ error: 'Order not found or already settled.' });
    return;
  }

  const normalizedTableId = tableId.trim().toUpperCase();
  const session = liveSessions.get(normalizedTableId);
  if (
    !session ||
    !timingSafeStringEqual(session.sessionId, sessionId) ||
    order.tableId !== normalizedTableId ||
    !timingSafeStringEqual(order.sessionId, sessionId)
  ) {
    res.status(401).json({ error: 'You can only change orders placed from your active table session.' });
    return;
  }

  if (order.status !== 'queued') {
    res.status(409).json({
      error: 'Cooking has already started — this order can no longer be changed or cancelled.',
    });
    return;
  }

  // Re-verify all dishes & merge duplicate dishIds authoritatively from catalog
  const mergedOrderItems = new Map<string, OrderItem>();
  for (const rawItem of items.slice(0, 40)) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const { dishId, qty } = rawItem as { dishId?: unknown; qty?: unknown };
    if (typeof dishId !== 'string' || typeof qty !== 'number' || !Number.isFinite(qty)) continue;
    const cleanQty = Math.floor(qty);
    if (cleanQty <= 0 || cleanQty > 30) continue;
    const dish = catalog.find((d) => d.id === dishId && d.available);
    if (!dish) continue;
    const existing = mergedOrderItems.get(dish.id);
    if (existing) {
      existing.qty = Math.min(30, existing.qty + cleanQty);
    } else {
      mergedOrderItems.set(dish.id, {
        dishId: dish.id,
        nameEn: dish.nameEn,
        nameTa: dish.nameTa,
        price: dish.price,
        qty: cleanQty,
      });
    }
  }
  const verifiedItems = Array.from(mergedOrderItems.values());
  const subtotal = verifiedItems.reduce((sum, i) => sum + i.price * i.qty, 0);

  // If the guest removed every item, cancel/delete the order cleanly
  if (verifiedItems.length === 0) {
    liveOrders.delete(orderId);
    const updatedSession = recomputeTableTotals(session.tableId)!;
    broadcastScoped({
      type: 'order:deleted',
      orderId,
      tableId: session.tableId,
      session: sanitizeSession(updatedSession),
      metrics: getSystemMetrics(wss.clients.size),
    }, session.tableId);
    res.json({ deleted: true, orderId, session: sanitizeSession(updatedSession) });
    return;
  }

  order.items = verifiedItems;
  order.subtotal = roundCurrency(subtotal);
  if (typeof notes === 'string') {
    order.notes = stripControlChars(notes).slice(0, 200);
  }
  order.updatedAt = Date.now();

  const updatedSession = recomputeTableTotals(session.tableId)!;
  broadcastScoped({
    type: 'order:updated',
    order,
    session: sanitizeSession(updatedSession),
    metrics: getSystemMetrics(wss.clients.size),
  }, session.tableId);

  res.json({
    order,
    session: sanitizeSession(updatedSession),
  });
});

// Cancel/delete a placed order ONLY while still queued (locked once cooking begins!)
app.delete('/api/customer/orders/:orderId', (req, res) => {
  const orderId = String(req.params.orderId || '').trim().toUpperCase();
  const body = (req.body || {}) as { tableId?: unknown; sessionId?: unknown };
  const tableId = typeof body.tableId === 'string' ? body.tableId : String(req.headers['x-table-id'] || '');
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId : String(req.headers['x-session-id'] || '');

  const order = liveOrders.get(orderId);
  if (!order) {
    res.status(404).json({ error: 'Order not found or already settled.' });
    return;
  }

  const normalizedTableId = tableId.trim().toUpperCase();
  const session = liveSessions.get(normalizedTableId);
  if (
    !session ||
    !timingSafeStringEqual(session.sessionId, sessionId) ||
    order.tableId !== normalizedTableId ||
    !timingSafeStringEqual(order.sessionId, sessionId)
  ) {
    res.status(401).json({ error: 'You can only cancel orders placed from your active table session.' });
    return;
  }

  if (order.status !== 'queued') {
    res.status(409).json({
      error: 'Cooking has already started — this order can no longer be cancelled.',
    });
    return;
  }

  liveOrders.delete(orderId);
  const updatedSession = recomputeTableTotals(session.tableId)!;

  broadcastScoped({
    type: 'order:deleted',
    orderId,
    tableId: session.tableId,
    session: sanitizeSession(updatedSession),
    metrics: getSystemMetrics(wss.clients.size),
  }, session.tableId);

  res.json({
    deleted: true,
    orderId,
    session: sanitizeSession(updatedSession),
  });
});

// ---------- Staff Authentication (First-run claim + scrypt + Bearer tokens in memory) ----------

app.get('/api/auth/status', (req, res) => {
  const sess = extractStaffSession(req);
  res.json({
    needsSetup: needsAdminSetup(),
    envControlled: ENV_ADMIN_PASSCODE.length > 0,
    authenticated: Boolean(sess),
    role: sess ? sess.role : null,
  });
});

app.post('/api/auth/setup', async (req, res) => {
  if (!needsAdminSetup() || setupInProgress) {
    res.status(409).json({ error: 'Admin password is already configured.' });
    return;
  }
  const { passcode } = req.body as { passcode?: unknown };
  if (typeof passcode !== 'string' || passcode.trim().length < 6 || passcode.trim().length > 64) {
    res.status(400).json({ error: 'Please choose a passcode between 6 and 64 characters.' });
    return;
  }

  setupInProgress = true;
  try {
    const { hash, salt } = await hashPasscodeAsync(passcode.trim());
    storedConfig.adminHash = hash;
    storedConfig.adminSalt = salt;
    storedConfig.claimedAt = Date.now();
    await queueAtomicWrite(CONFIG_FILE, storedConfig);

    const token = issueStaffToken('admin');
    res.status(201).json({ token, role: 'admin', authenticated: true, needsSetup: false });
  } finally {
    setupInProgress = false;
  }
});

app.post('/api/auth/login', async (req, res) => {
  const ip = getClientIp(req);
  if (isAuthRateLimited(ip)) {
    res.status(429).json({ error: 'Too many failed attempts. Please wait 15 minutes and try again.' });
    return;
  }

  const { passcode, role } = req.body as { passcode?: unknown; role?: unknown };
  if (typeof passcode !== 'string' || passcode.trim().length === 0 || passcode.length > 128) {
    res.status(400).json({ error: 'Please enter the staff passcode.' });
    return;
  }

  const cleanPass = passcode.trim();
  let ok = false;

  if (ENV_ADMIN_PASSCODE.length > 0) {
    ok = timingSafeStringEqual(cleanPass, ENV_ADMIN_PASSCODE);
  } else if (storedConfig.adminHash && storedConfig.adminSalt) {
    ok = await verifyPasscodeAsync(cleanPass, storedConfig.adminHash, storedConfig.adminSalt);
  } else {
    res.status(400).json({ error: 'Please set up the admin passcode first.' });
    return;
  }

  if (!ok) {
    recordAuthFailure(ip);
    res.status(401).json({ error: 'Incorrect passcode. Please try again.' });
    return;
  }

  const requestedRole = typeof role === 'string' && ['kitchen', 'waiter', 'reception', 'admin'].includes(role)
    ? (role as StaffSession['role'])
    : 'admin';

  const token = issueStaffToken(requestedRole);
  res.json({ token, role: requestedRole, authenticated: true });
});

app.post('/api/auth/logout', (req, res) => {
  const sess = extractStaffSession(req);
  if (sess) {
    staffTokens.delete(sess.token);
    revokeStaffSocketToken(sess.token);
  }
  res.json({ ok: true });
});

// ---------- Protected Staff APIs (Kitchen, Waiter, Reception, Permanent Bills) ----------

app.get('/api/staff/snapshot', requireStaff, (_req, res) => {
  res.json({
    orders: Array.from(liveOrders.values()).sort((a, b) => a.createdAt - b.createdAt),
    sessions: Array.from(liveSessions.values()).map(sanitizeSession),
    metrics: getSystemMetrics(wss.clients.size),
  });
});

app.patch('/api/staff/orders/:orderId/status', requireStaff, (req, res) => {
  const orderId = String(req.params.orderId || '').trim().toUpperCase();
  const { status } = req.body as { status?: unknown };
  const validStatuses: LiveOrder['status'][] = ['queued', 'cooking', 'ready', 'picked_up', 'served'];
  if (typeof status !== 'string' || !validStatuses.includes(status as LiveOrder['status'])) {
    res.status(400).json({ error: 'Invalid order status.' });
    return;
  }
  const order = liveOrders.get(orderId);
  if (!order) {
    res.status(404).json({ error: 'Order ticket not found or already settled.' });
    return;
  }
  order.status = status as LiveOrder['status'];
  order.updatedAt = Date.now();

  broadcastScoped({
    type: 'order:updated',
    order,
    metrics: getSystemMetrics(wss.clients.size),
  }, order.tableId);

  res.json({ order });
});

// Settle Table Bill -> Archive ONLY the encrypted bill permanently + PURGE temporary table/order data!
app.post('/api/staff/tables/:tableId/settle', requireAdminOrReception, async (req, res) => {
  const tableId = String(req.params.tableId || '').toUpperCase();
  if (settlingTables.has(tableId)) {
    res.status(409).json({ error: 'Bill settlement is already in progress for this table.' });
    return;
  }
  settlingTables.add(tableId);
  try {
    const { paymentMethod, rating, review } = req.body as {
      paymentMethod?: unknown;
      rating?: unknown;
      review?: unknown;
    };
    const method: ArchivedBill['paymentMethod'] =
      paymentMethod === 'upi' || paymentMethod === 'card' ? paymentMethod : 'cash';
    const cleanRating = typeof rating === 'number' && rating >= 1 && rating <= 5 ? Math.round(rating) : undefined;
    const cleanReview = typeof review === 'string' && stripControlChars(review).length > 0 ? stripControlChars(review).slice(0, 240) : undefined;

    const session = liveSessions.get(tableId);
    if (!session) {
      res.status(404).json({ error: 'No active session found for this table.' });
      return;
    }

    const tableOrders = Array.from(liveOrders.values()).filter((o) => o.tableId === tableId);
    if (tableOrders.length === 0) {
      // Purge empty session without creating a ₹0 bill
      liveSessions.delete(tableId);
      broadcastScoped({ type: 'table:purged', tableId, billId: '', metrics: getSystemMetrics(wss.clients.size) }, tableId);
      broadcastPublic({ type: 'table:availability', activeTableIds: Array.from(liveSessions.keys()) });
      res.json({ purgedEmpty: true, bill: null });
      return;
    }

    // Merge all ordered dishes across rounds into a single GST tax invoice
    const merged = new Map<string, OrderItem>();
    for (const order of tableOrders) {
      for (const item of order.items) {
        const existing = merged.get(item.dishId);
        if (existing) {
          existing.qty += item.qty;
        } else {
          merged.set(item.dishId, { ...item });
        }
      }
    }
    const mergedItems = Array.from(merged.values());
    const subtotal = roundCurrency(mergedItems.reduce((sum, i) => sum + i.price * i.qty, 0));
    const cgst = roundCurrency(subtotal * 0.025);
    const sgst = roundCurrency(subtotal * 0.025);
    const total = roundCurrency(subtotal + cgst + sgst);

    storedConfig.billSeq = (storedConfig.billSeq || 1001) + 1;
    const billId = `CH-${new Date().getFullYear()}-${storedConfig.billSeq}`;

    const encryptedCustomer = encryptPII({
      guestName: session.guestName,
      guestMobile: session.guestMobile,
    });

    const bill: ArchivedBill = {
      billId,
      tableId: session.tableId,
      tableLabel: session.tableLabel,
      items: mergedItems,
      subtotal,
      cgst,
      sgst,
      total,
      paymentMethod: method,
      settledAt: Date.now(),
      settledBy: 'Reception Desk',
      guestSummaryMasked: `${session.guestName} (${session.guestMobileMasked})`,
      encryptedCustomer,
      ...(cleanRating ? { rating: cleanRating } : {}),
      ...(cleanReview ? { review: cleanReview } : {}),
    };

    // 1. Permanently archive finalized bill in hotel_catalog/bills.json
    archivedBills.unshift(bill);
    await Promise.all([
      queueAtomicWrite(BILLS_FILE, archivedBills),
      queueAtomicWrite(CONFIG_FILE, storedConfig),
    ]);

    // 2. Immediately PURGE all temporary session & kitchen order records for this table!
    liveSessions.delete(tableId);
    for (const order of tableOrders) {
      liveOrders.delete(order.orderId);
    }

    const safeBill = sanitizeBillForClient(bill);
    broadcastScoped({
      type: 'bill:archived',
      bill: safeBill,
      metrics: getSystemMetrics(wss.clients.size),
    }, undefined, true);
    broadcastScoped({
      type: 'table:purged',
      tableId,
      billId,
      metrics: getSystemMetrics(wss.clients.size),
    }, tableId);
    broadcastPublic({
      type: 'table:availability',
      activeTableIds: Array.from(liveSessions.keys()),
    });

    res.status(201).json({
      bill: {
        ...safeBill,
        guestName: session.guestName,
        guestMobile: session.guestMobile,
      },
      purgedOrdersCount: tableOrders.length,
    });
  } finally {
    settlingTables.delete(tableId);
  }
});

// Explicit force-clear endpoint (Reception / Admin) so a table is always guaranteed FREE for the next customer
app.delete('/api/staff/tables/:tableId/session', requireAdminOrReception, (req, res) => {
  const tableId = String(req.params.tableId || '').trim().toUpperCase();
  liveSessions.delete(tableId);
  for (const [oid, ord] of liveOrders) {
    if (ord.tableId === tableId) liveOrders.delete(oid);
  }
  broadcastScoped({
    type: 'table:purged',
    tableId,
    billId: '',
    metrics: getSystemMetrics(wss.clients.size),
  }, tableId);
  broadcastPublic({
    type: 'table:availability',
    activeTableIds: Array.from(liveSessions.keys()),
  });
  res.json({ cleared: true, tableId });
});

// List archived permanent bills (Reception / Admin only — never exposes raw ciphertext!)
app.get('/api/staff/bills', requireAdminOrReception, (req, res) => {
  const decrypt = req.query.decrypt === '1';
  const rows = archivedBills.map((b) => {
    const safe = sanitizeBillForClient(b);
    if (!decrypt) return safe;
    const pii = decryptPII(b.encryptedCustomer);
    return {
      ...safe,
      guestName: pii?.guestName || b.guestSummaryMasked,
      guestMobile: pii?.guestMobile || '',
    };
  });
  res.json({ bills: rows });
});

// Save or update guest review & star rating on an archived bill
app.patch('/api/staff/bills/:billId/review', requireAdminOrReception, async (req, res) => {
  const billId = String(req.params.billId || '').trim();
  const { rating, review } = req.body as { rating?: unknown; review?: unknown };
  const bill = archivedBills.find((b) => b.billId === billId);
  if (!bill) {
    res.status(404).json({ error: 'Bill not found.' });
    return;
  }
  const cleanRating = typeof rating === 'number' && rating >= 1 && rating <= 5 ? Math.round(rating) : undefined;
  const cleanReview = typeof review === 'string' ? stripControlChars(review).slice(0, 240) : '';
  if (cleanRating !== undefined) bill.rating = cleanRating;
  else delete bill.rating;
  if (cleanReview.length > 0) bill.review = cleanReview;
  else delete bill.review;

  await queueAtomicWrite(BILLS_FILE, archivedBills);
  const pii = decryptPII(bill.encryptedCustomer);
  const safeBill = sanitizeBillForClient(bill);
  const enriched = {
    ...safeBill,
    guestName: pii?.guestName || bill.guestSummaryMasked,
    guestMobile: pii?.guestMobile || '',
  };
  broadcastScoped({ type: 'bill:updated', bill: safeBill }, undefined, true);
  res.json({ bill: enriched });
});

// Export entire hotel_catalog backup package (JSON) for laptop storage (e.g., C:\Hotel)
app.get('/api/staff/export', requireAdminOrReception, (_req, res) => {
  const decryptedBills = archivedBills.map((b) => {
    const pii = decryptPII(b.encryptedCustomer);
    return {
      ...b,
      guestName: pii?.guestName || undefined,
      guestMobile: pii?.guestMobile || undefined,
    };
  });
  res.json({
    exportedAt: new Date().toISOString(),
    folderTarget: 'C:\\Hotel',
    hotelName: 'Crown Hotel',
    retentionPolicy: 'Permanent finalized bills only; temporary customer table sessions are purged on settlement.',
    catalog,
    tables,
    bills: decryptedBills,
  });
});

// ---------- Table Pre-Booking Reservations (Public Create + Availability, Admin Manage) ----------

app.get('/api/reservations/availability', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.json({ date, booked: [], slots: VALID_TIME_SLOTS });
    return;
  }
  const booked = reservations
    .filter((r) => r.date === date && r.status !== 'cancelled')
    .map((r) => ({ tableId: r.tableId, timeSlot: r.timeSlot }));
  res.json({ date, booked, slots: VALID_TIME_SLOTS });
});

app.post('/api/reservations', async (req, res) => {
  const { tableId, date, timeSlot, partySize, guestName, guestMobile, notes } = req.body as {
    tableId?: unknown;
    date?: unknown;
    timeSlot?: unknown;
    partySize?: unknown;
    guestName?: unknown;
    guestMobile?: unknown;
    notes?: unknown;
  };

  if (typeof tableId !== 'string' || typeof date !== 'string' || typeof timeSlot !== 'string' || typeof guestName !== 'string' || typeof guestMobile !== 'string') {
    res.status(400).json({ error: 'Please fill in table, date, time slot, name, and mobile number.' });
    return;
  }

  const table = tables.find((t) => t.id === tableId.trim().toUpperCase());
  if (!table) {
    res.status(400).json({ error: 'Please select a valid table.' });
    return;
  }

  const cleanDate = date.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    res.status(400).json({ error: 'Please select a valid reservation date.' });
    return;
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  if (cleanDate < todayStr) {
    res.status(400).json({ error: 'Please choose today or an upcoming date.' });
    return;
  }

  const cleanSlot = timeSlot.trim();
  if (!VALID_TIME_SLOTS.includes(cleanSlot)) {
    res.status(400).json({ error: 'Please select a valid dining time slot.' });
    return;
  }

  const cleanGuests = typeof partySize === 'number' && Number.isFinite(partySize) ? Math.min(8, Math.max(1, Math.round(partySize))) : table.seats;
  const cleanName = stripControlChars(guestName).slice(0, 60);
  const digits = guestMobile.replace(/\D/g, '');
  const cleanNotes = typeof notes === 'string' ? stripControlChars(notes).slice(0, 200) : '';

  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Please enter your name (at least 2 letters).' });
    return;
  }
  if (digits.length < 10 || digits.length > 15) {
    res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    return;
  }

  const conflict = reservations.find(
    (r) => r.tableId === table.id && r.date === cleanDate && r.timeSlot === cleanSlot && r.status !== 'cancelled'
  );
  if (conflict) {
    res.status(409).json({
      error: `${table.label} is already pre-booked for ${cleanDate} at ${cleanSlot}. Please choose another table or time.`,
    });
    return;
  }

  storedConfig.reservationSeq = (storedConfig.reservationSeq || 101) + 1;
  const reservationId = `RES-${storedConfig.reservationSeq}`;
  const now = Date.now();
  const masked = maskMobile(digits);

  const record: StoredReservation = {
    reservationId,
    tableId: table.id,
    tableLabel: table.label,
    date: cleanDate,
    timeSlot: cleanSlot,
    partySize: cleanGuests,
    notes: cleanNotes,
    status: 'pending',
    guestSummaryMasked: `${cleanName} (${masked})`,
    encryptedCustomer: encryptPII({ guestName: cleanName, guestMobile: digits }),
    createdAt: now,
    updatedAt: now,
  };

  reservations.unshift(record);
  await Promise.all([
    queueAtomicWrite(RESERVATIONS_FILE, reservations),
    queueAtomicWrite(CONFIG_FILE, storedConfig),
  ]);

  // Staff sockets only — never broadcast guest details to public sockets!
  broadcastScoped({
    type: 'reservation:created',
    reservation: sanitizeReservation(record, true),
  }, undefined, true);

  res.status(201).json({
    reservation: sanitizeReservation(record, false),
  });
});

app.get('/api/staff/reservations', requireAdminOrReception, (_req, res) => {
  res.json({
    reservations: reservations.map((r) => sanitizeReservation(r, true)),
  });
});

app.patch('/api/staff/reservations/:reservationId', requireAdminOrReception, async (req, res) => {
  const id = String(req.params.reservationId || '').trim().toUpperCase();
  const { status } = req.body as { status?: unknown };
  const validStatuses: StoredReservation['status'][] = ['pending', 'confirmed', 'seated', 'cancelled'];
  if (typeof status !== 'string' || !validStatuses.includes(status as StoredReservation['status'])) {
    res.status(400).json({ error: 'Invalid reservation status.' });
    return;
  }
  const found = reservations.find((r) => r.reservationId === id);
  if (!found) {
    res.status(404).json({ error: 'Reservation not found.' });
    return;
  }
  found.status = status as StoredReservation['status'];
  found.updatedAt = Date.now();
  await queueAtomicWrite(RESERVATIONS_FILE, reservations);

  const enriched = sanitizeReservation(found, true);
  broadcastScoped({ type: 'reservation:updated', reservation: enriched }, undefined, true);
  res.json({ reservation: enriched });
});

app.delete('/api/staff/reservations/:reservationId', requireAdminOrReception, async (req, res) => {
  const id = String(req.params.reservationId || '').trim().toUpperCase();
  const idx = reservations.findIndex((r) => r.reservationId === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Reservation not found.' });
    return;
  }
  reservations.splice(idx, 1);
  await queueAtomicWrite(RESERVATIONS_FILE, reservations);
  broadcastScoped({ type: 'reservation:deleted', reservationId: id }, undefined, true);
  res.json({ deleted: true, reservationId: id });
});

// Add a new dish dynamically to hotel_catalog/catalog.json (Admin/Reception)
app.post('/api/staff/catalog', requireAdminOrReception, async (req, res) => {
  const {
    nameEn,
    nameTa,
    category,
    price,
    prepMinutes,
    spice,
    descriptionEn,
    descriptionTa,
    image,
    popular,
    available,
  } = req.body as {
    nameEn?: unknown;
    nameTa?: unknown;
    category?: unknown;
    price?: unknown;
    prepMinutes?: unknown;
    spice?: unknown;
    descriptionEn?: unknown;
    descriptionTa?: unknown;
    image?: unknown;
    popular?: unknown;
    available?: unknown;
  };
  const validCategories = ['tiffin', 'dosa', 'rice', 'snacks', 'beverages', 'sweets'];
  const cleanNameEn = typeof nameEn === 'string' ? stripControlChars(nameEn).slice(0, 60) : '';
  const cleanNameTa = typeof nameTa === 'string' && stripControlChars(nameTa) ? stripControlChars(nameTa).slice(0, 60) : cleanNameEn;
  const cleanDescEn = typeof descriptionEn === 'string' && stripControlChars(descriptionEn)
    ? stripControlChars(descriptionEn).slice(0, 180)
    : 'Traditional Tamil vegetarian preparation.';
  const cleanDescTa = typeof descriptionTa === 'string' && stripControlChars(descriptionTa)
    ? stripControlChars(descriptionTa).slice(0, 180)
    : 'பாரம்பரிய தமிழ் சைவ உணவு.';
  const cleanPrep = typeof prepMinutes === 'number' && Number.isFinite(prepMinutes)
    ? Math.min(60, Math.max(1, Math.round(prepMinutes)))
    : 8;
  const cleanImage = typeof image === 'string' && image.trim().length > 0 ? image.trim() : '';

  if (
    cleanNameEn.length < 2 ||
    typeof category !== 'string' || !validCategories.includes(category) ||
    typeof price !== 'number' || !Number.isFinite(price) || price <= 0 || price > 10000
  ) {
    res.status(400).json({ error: 'Please provide a valid dish name, category, and price.' });
    return;
  }

  if (cleanImage && !isSafeDishImageUrl(cleanImage)) {
    res.status(400).json({ error: 'Image URL must start with https://, http://, or /src/assets/.' });
    return;
  }

  const nextNum = catalog.length + 1;
  const newDish: DishRow = {
    id: `d${String(nextNum).padStart(2, '0')}-${crypto.randomBytes(2).toString('hex')}`,
    code: `TN-${String(nextNum).padStart(2, '0')}`,
    nameEn: cleanNameEn,
    nameTa: cleanNameTa,
    category,
    price: Math.round(price),
    prepMinutes: cleanPrep,
    spice: spice === 'spicy' || spice === 'medium' ? spice : 'mild',
    descriptionEn: cleanDescEn,
    descriptionTa: cleanDescTa,
    voiceTextTa: `${cleanNameTa}, விலை ${Math.round(price)} ரூபாய்`,
    voiceTextEn: `${cleanNameEn}, ${Math.round(price)} rupees`,
    ...(cleanImage ? { image: cleanImage } : {}),
    illustrationKey: category === 'beverages' ? 'masala_chai' : category === 'sweets' ? 'kesari' : 'plain_roast',
    popular: Boolean(popular),
    available: available === undefined ? true : Boolean(available),
  };

  catalog.push(newDish);
  await queueAtomicWrite(CATALOG_FILE, catalog);
  broadcastPublic({ type: 'catalog:updated', catalog });
  res.status(201).json({ dish: newDish });
});

// Edit/alter any existing dish or price in hotel_catalog/catalog.json (Admin/Reception)
app.patch('/api/staff/catalog/:dishId', requireAdminOrReception, async (req, res) => {
  const dishId = String(req.params.dishId || '').trim();
  const dish = catalog.find((d) => d.id === dishId);
  if (!dish) {
    res.status(404).json({ error: 'Dish not found in catalog.' });
    return;
  }

  const body = req.body as {
    nameEn?: unknown;
    nameTa?: unknown;
    category?: unknown;
    price?: unknown;
    prepMinutes?: unknown;
    spice?: unknown;
    descriptionEn?: unknown;
    descriptionTa?: unknown;
    image?: unknown;
    popular?: unknown;
    available?: unknown;
  };
  const validCategories = ['tiffin', 'dosa', 'rice', 'snacks', 'beverages', 'sweets'];

  if (body.nameEn !== undefined) {
    if (typeof body.nameEn !== 'string' || stripControlChars(body.nameEn).length < 2) {
      res.status(400).json({ error: 'English dish name must be at least 2 characters.' });
      return;
    }
    dish.nameEn = stripControlChars(body.nameEn).slice(0, 60);
  }
  if (body.nameTa !== undefined && typeof body.nameTa === 'string') {
    const clean = stripControlChars(body.nameTa).slice(0, 60);
    if (clean) dish.nameTa = clean;
  }
  if (body.category !== undefined) {
    if (typeof body.category !== 'string' || !validCategories.includes(body.category)) {
      res.status(400).json({ error: 'Invalid dish category.' });
      return;
    }
    dish.category = body.category;
  }
  if (body.price !== undefined) {
    if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price <= 0 || body.price > 10000) {
      res.status(400).json({ error: 'Price must be between ₹1 and ₹10,000.' });
      return;
    }
    dish.price = Math.round(body.price);
  }
  if (body.prepMinutes !== undefined && typeof body.prepMinutes === 'number' && Number.isFinite(body.prepMinutes)) {
    dish.prepMinutes = Math.min(60, Math.max(1, Math.round(body.prepMinutes)));
  }
  if (body.spice === 'mild' || body.spice === 'medium' || body.spice === 'spicy') {
    dish.spice = body.spice;
  }
  if (body.descriptionEn !== undefined && typeof body.descriptionEn === 'string') {
    dish.descriptionEn = stripControlChars(body.descriptionEn).slice(0, 180);
  }
  if (body.descriptionTa !== undefined && typeof body.descriptionTa === 'string') {
    dish.descriptionTa = stripControlChars(body.descriptionTa).slice(0, 180);
  }
  if (body.image !== undefined && typeof body.image === 'string') {
    const cleanImg = body.image.trim();
    if (!cleanImg) {
      delete dish.image;
    } else if (isSafeDishImageUrl(cleanImg)) {
      dish.image = cleanImg;
    } else {
      res.status(400).json({ error: 'Image URL must start with https://, http://, or /src/assets/.' });
      return;
    }
  }
  if (typeof body.popular === 'boolean') dish.popular = body.popular;
  if (typeof body.available === 'boolean') dish.available = body.available;

  // Keep voice prompt prices & names synchronized automatically
  dish.voiceTextEn = `${dish.nameEn}, ${dish.price} rupees`;
  dish.voiceTextTa = `${dish.nameTa}, விலை ${dish.price} ரூபாய்`;

  await queueAtomicWrite(CATALOG_FILE, catalog);
  broadcastPublic({ type: 'catalog:updated', catalog });
  res.json({ dish });
});

// Delete a dish from hotel_catalog/catalog.json (Admin/Reception)
app.delete('/api/staff/catalog/:dishId', requireAdminOrReception, async (req, res) => {
  const dishId = String(req.params.dishId || '').trim();
  const idx = catalog.findIndex((d) => d.id === dishId);
  if (idx === -1) {
    res.status(404).json({ error: 'Dish not found.' });
    return;
  }
  catalog.splice(idx, 1);
  await queueAtomicWrite(CATALOG_FILE, catalog);
  broadcastPublic({ type: 'catalog:updated', catalog });
  res.json({ deleted: true, dishId });
});

// Downloadable Windows script to create C:\Hotel folder structure instantly
app.get('/api/staff/windows-setup-script', requireAdminOrReception, (_req, res) => {
  const bat = [
    '@echo off',
    'title Crown Hotel - Setup C:\\Hotel Database Folder',
    'echo Creating C:\\Hotel folder structure...',
    'mkdir "C:\\Hotel" 2>nul',
    'mkdir "C:\\Hotel\\bills" 2>nul',
    'mkdir "C:\\Hotel\\catalog" 2>nul',
    'mkdir "C:\\Hotel\\qr_codes" 2>nul',
    'mkdir "C:\\Hotel\\backups" 2>nul',
    'echo.',
    'echo Done! C:\\Hotel is ready.',
    'echo Open Crown Hotel Reception -> Database Folder -> click "Connect C:\\Hotel Folder" in Chrome or Edge.',
    'pause',
    '',
  ].join('\r\n');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="Setup_C_Hotel_Folder.bat"');
  res.send(bat);
});

// Unknown API paths return JSON 404 instead of SPA index.html
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Safe global error handler so malformed JSON / unexpected errors never leak stack traces
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const syntaxErr = err as { status?: number; type?: string };
  if (syntaxErr?.type === 'entity.parse.failed' || syntaxErr?.status === 400) {
    res.status(400).json({ error: 'Invalid request payload.' });
    return;
  }
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
});

// ---------- Frontend Serving (Vite Dev Middleware or Static Production Build) ----------
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Crown Hotel server listening on http://localhost:${PORT}`);
    console.log(`Storage directory ready: ${CATALOG_DIR}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

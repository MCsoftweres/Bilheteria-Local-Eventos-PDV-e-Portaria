import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import {
  AuditLog,
  CashSession,
  CashSessionStatus,
  DiscountCoupon,
  DiscountType,
  EventItem,
  EventLocation,
  EventPageConfig,
  EventTheme,
  PaymentMethod,
  SeatItem,
  SeatStatus,
  Ticket,
  TicketBatch,
  TicketType,
  ValidationLog,
  ValidationResult,
  ValidationStatus,
} from '../types/ticket';
import { UserAccount, UserRole } from '../types/auth';
import {
  formatTimeOnlyBR,
  generateTicketCode,
  generateUniqueId,
} from '../utils/codeAndQr';
import {
  computeSha256Hex,
  generateRandomHex,
  importHmacKeyFromHex,
  parseSignedQrInput,
  sanitizeText,
  signTicketPayload,
  verifyTicketSignature,
} from '../utils/security';

const SQLITE_STORAGE_KEY = 'bilheteria_sqlite_db_v1';
const SQLITE_CHECKSUM_KEY = 'bilheteria_sqlite_checksum_v1';

export type IntegrityStatus = 'verified' | 'tampered' | 'imported';

export interface DatabaseState {
  events: EventItem[];
  tickets: Ticket[];
  seats: SeatItem[];
  batches: TicketBatch[];
  coupons: DiscountCoupon[];
  cashSessions: CashSession[];
  validationLogs: ValidationLog[];
  auditLogs: AuditLog[];
  checksumHex: string;
  integrityStatus: IntegrityStatus;
}

let sqlJsPromise: Promise<SqlJsStatic> | null = null;
let dbInstance: Database | null = null;
let hmacKeyCache: CryptoKey | null = null;
let currentChecksumHex = '';
let currentIntegrityStatus: IntegrityStatus = 'verified';

function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs({
      locateFile: () => sqlWasmUrl,
    });
  }
  return sqlJsPromise;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...chunk));
  }
  return btoa(parts.join(''));
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function persistSnapshot(
  db: Database,
  status: IntegrityStatus = 'verified'
): Promise<void> {
  const binary = db.export();
  const checksum = await computeSha256Hex(binary);
  const encoded = uint8ToBase64(binary);
  localStorage.setItem(SQLITE_STORAGE_KEY, encoded);
  localStorage.setItem(SQLITE_CHECKSUM_KEY, checksum);
  currentChecksumHex = checksum;
  currentIntegrityStatus = status;
}

export function formatSeatIdentifier(
  sectorName: string,
  rowLabel: string,
  seatNumber: number
): string {
  const padded = String(seatNumber).padStart(2, '0');
  return `Setor ${sectorName} - Fileira ${rowLabel} - Assento ${padded}`;
}

function ensureColumnExists(
  db: Database,
  tableName: string,
  columnName: string,
  columnDef: string
): void {
  const res = db.exec(`PRAGMA table_info(${tableName});`);
  const existingCols = new Set<string>(
    (res[0]?.values ?? []).map((row) => String(row[1]))
  );
  if (!existingCols.has(columnName)) {
    db.run(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef};`);
  }
}

function createSchema(db: Database): void {
  db.run('PRAGMA foreign_keys = ON;');

  db.run(`
    CREATE TABLE IF NOT EXISTS system_meta (
      meta_key TEXT PRIMARY KEY,
      meta_value TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('organizador', 'caixa', 'portaria', 'cliente')),
      created_at TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      event_date TEXT NOT NULL DEFAULT '',
      event_time TEXT NOT NULL DEFAULT '',
      venue TEXT NOT NULL DEFAULT '',
      location_json TEXT,
      price REAL NOT NULL DEFAULT 0,
      stock_total INTEGER NOT NULL DEFAULT 0,
      stock_remaining INTEGER NOT NULL DEFAULT 0,
      rules TEXT NOT NULL DEFAULT '',
      theme_json TEXT NOT NULL,
      page_config_json TEXT NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS ticket_batches (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      name TEXT NOT NULL,
      price REAL NOT NULL DEFAULT 0,
      stock_total INTEGER NOT NULL DEFAULT 0,
      stock_remaining INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (event_id) REFERENCES events(id)
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS coupons (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'fixed')),
      discount_value REAL NOT NULL DEFAULT 0,
      max_uses INTEGER NOT NULL DEFAULT 1,
      used_count INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (event_id) REFERENCES events(id)
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS cash_sessions (
      id TEXT PRIMARY KEY,
      operator_name TEXT NOT NULL,
      opened_at TEXT NOT NULL,
      closed_at TEXT,
      opening_amount REAL NOT NULL DEFAULT 0,
      expected_amount REAL NOT NULL DEFAULT 0,
      counted_amount REAL,
      difference REAL,
      status TEXT NOT NULL CHECK(status IN ('open', 'closed'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      signature TEXT NOT NULL DEFAULT '',
      event_id TEXT NOT NULL,
      event_name TEXT NOT NULL,
      event_date TEXT NOT NULL DEFAULT '',
      event_time TEXT NOT NULL DEFAULT '',
      event_venue TEXT NOT NULL DEFAULT '',
      buyer_name TEXT NOT NULL,
      buyer_email TEXT,
      buyer_user_id TEXT,
      payment_method TEXT NOT NULL,
      price_paid REAL NOT NULL,
      seat_id TEXT,
      seat_label TEXT,
      batch_id TEXT,
      batch_name TEXT,
      ticket_type TEXT NOT NULL DEFAULT 'Inteira',
      coupon_code TEXT,
      discount_amount REAL NOT NULL DEFAULT 0,
      cash_session_id TEXT,
      issued_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      used_at TEXT,
      FOREIGN KEY (event_id) REFERENCES events(id)
    );
  `);

  ensureColumnExists(db, 'tickets', 'signature', "TEXT NOT NULL DEFAULT ''");
  ensureColumnExists(db, 'tickets', 'buyer_email', 'TEXT');
  ensureColumnExists(db, 'tickets', 'buyer_user_id', 'TEXT');
  ensureColumnExists(db, 'tickets', 'seat_id', 'TEXT');
  ensureColumnExists(db, 'tickets', 'seat_label', 'TEXT');
  ensureColumnExists(db, 'tickets', 'batch_id', 'TEXT');
  ensureColumnExists(db, 'tickets', 'batch_name', 'TEXT');
  ensureColumnExists(
    db,
    'tickets',
    'ticket_type',
    "TEXT NOT NULL DEFAULT 'Inteira'"
  );
  ensureColumnExists(db, 'tickets', 'coupon_code', 'TEXT');
  ensureColumnExists(
    db,
    'tickets',
    'discount_amount',
    'REAL NOT NULL DEFAULT 0'
  );
  ensureColumnExists(db, 'tickets', 'cash_session_id', 'TEXT');

  db.run(`
    CREATE TABLE IF NOT EXISTS seats (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      sector_name TEXT NOT NULL,
      row_label TEXT NOT NULL,
      seat_number INTEGER NOT NULL,
      label TEXT NOT NULL,
      price_override REAL,
      status TEXT NOT NULL CHECK(status IN ('available', 'reserved', 'sold', 'blocked')),
      ticket_id TEXT,
      FOREIGN KEY (event_id) REFERENCES events(id),
      FOREIGN KEY (ticket_id) REFERENCES tickets(id)
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS validation_logs (
      id TEXT PRIMARY KEY,
      code_attempted TEXT NOT NULL,
      ticket_id TEXT,
      status TEXT NOT NULL CHECK(status IN ('valid', 'already_used', 'invalid')),
      message TEXT NOT NULL,
      validated_at TEXT NOT NULL,
      FOREIGN KEY (ticket_id) REFERENCES tickets(id)
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  db.run('CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);');
  db.run('CREATE INDEX IF NOT EXISTS idx_tickets_code ON tickets(code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_tickets_event_id ON tickets(event_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_seats_event_id ON seats(event_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_seats_ticket_id ON seats(ticket_id);');
  db.run(
    'CREATE INDEX IF NOT EXISTS idx_batches_event_id ON ticket_batches(event_id);'
  );
  db.run('CREATE INDEX IF NOT EXISTS idx_coupons_code ON coupons(code);');
  db.run(
    'CREATE INDEX IF NOT EXISTS idx_validation_logs_validated_at ON validation_logs(validated_at DESC);'
  );
  db.run(
    'CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);'
  );
}

async function ensureHmacKey(db: Database): Promise<CryptoKey> {
  if (hmacKeyCache) return hmacKeyCache;

  const stmt = db.prepare(
    "SELECT meta_value FROM system_meta WHERE meta_key = 'hmac_secret_hex'"
  );
  let secretHex: string | null = null;
  if (stmt.step()) {
    const row = stmt.getAsObject() as { meta_value?: string };
    secretHex = row.meta_value ? String(row.meta_value) : null;
  }
  stmt.free();

  if (!secretHex) {
    secretHex = generateRandomHex(32);
    db.run(
      "INSERT OR REPLACE INTO system_meta (meta_key, meta_value) VALUES ('hmac_secret_hex', ?)",
      [secretHex]
    );
  }

  hmacKeyCache = await importHmacKeyFromHex(secretHex);
  return hmacKeyCache;
}

function appendAuditRow(
  db: Database,
  params: { userId: string; userName: string; action: string; details: string }
): void {
  db.run(
    `INSERT INTO audit_logs (id, user_id, user_name, action, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      generateUniqueId(),
      sanitizeText(params.userId, 80) || 'sistema',
      sanitizeText(params.userName, 120) || 'Sistema',
      sanitizeText(params.action, 60),
      sanitizeText(params.details, 400),
      new Date().toISOString(),
    ]
  );
}

async function seedDemoEventsOnly(db: Database, hmacKey: CryptoKey): Promise<void> {
  const countRes = db.exec('SELECT COUNT(*) FROM events;');
  const existingCount = Number(countRes[0]?.values[0]?.[0] ?? 0);
  if (existingCount > 0) return;

  const now = new Date();
  const isoNow = now.toISOString();

  const nextFriday = new Date(now);
  nextFriday.setDate(now.getDate() + 5);
  const dateOne = nextFriday.toISOString().slice(0, 10);

  const nextSaturday = new Date(now);
  nextSaturday.setDate(now.getDate() + 12);
  const dateTwo = nextSaturday.toISOString().slice(0, 10);

  const sig1 = await signTicketPayload(
    hmacKey,
    'TKT-8F4K2M',
    'evt-session-jazz-01',
    isoNow
  );
  const sig2 = await signTicketPayload(
    hmacKey,
    'TKT-3N9P7X',
    'evt-session-jazz-01',
    isoNow
  );

  db.run('BEGIN TRANSACTION;');
  try {
    db.run(
      `INSERT INTO events (
        id, title, subtitle, event_date, event_time, venue, location_json,
        price, stock_total, stock_remaining, rules, theme_json, page_config_json,
        archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        'evt-session-jazz-01',
        'Noite de Jazz & Vinil — Edição Centro',
        'Quarteto instrumental ao vivo com discotecagem em vinil na abertura da casa.',
        dateOne,
        '20:30',
        'Galpão 14 — Rua da Assembleia, 240, Centro',
        JSON.stringify({
          lat: -22.905639,
          lng: -43.176389,
          reference: 'Próximo ao metrô Carioca, acesso pela portaria lateral',
        }),
        45,
        120,
        118,
        'Classificação 18 anos. Apresentar documento com foto e QR Code na portaria.',
        JSON.stringify({
          accentColor: '#1F5C43',
          backgroundColor: '#F6F5F0',
          coverStyle: 'solid',
          layout: 'two-column',
          ctaText: 'Garantir ingresso',
        } satisfies EventTheme),
        JSON.stringify({
          showAddress: true,
          showRemainingStock: true,
          showRules: true,
          showSoldCount: true,
          showMap: true,
        } satisfies EventPageConfig),
        isoNow,
        isoNow,
      ]
    );

    db.run(
      `INSERT INTO ticket_batches (id, event_id, name, price, stock_total, stock_remaining, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['batch-jazz-01', 'evt-session-jazz-01', '1º Lote Antecipado', 45, 60, 58, 1]
    );
    db.run(
      `INSERT INTO ticket_batches (id, event_id, name, price, stock_total, stock_remaining, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['batch-jazz-02', 'evt-session-jazz-01', '2º Lote Geral', 60, 60, 60, 1]
    );

    db.run(
      `INSERT INTO coupons (id, event_id, code, discount_type, discount_value, max_uses, used_count, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['cpn-jazz-10', 'evt-session-jazz-01', 'JAZZ10', 'percent', 10, 50, 0, 1]
    );

    db.run(
      `INSERT INTO events (
        id, title, subtitle, event_date, event_time, venue, location_json,
        price, stock_total, stock_remaining, rules, theme_json, page_config_json,
        archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        'evt-cinema-mostra-02',
        'Mostra Cinema Independente — Sessão Única',
        'Exibição em 35mm comentada com escolha de poltrona numerada.',
        dateTwo,
        '19:00',
        'Cine Teatro Municipal — Praça da Matriz, 88',
        JSON.stringify({
          lat: -23.545322,
          lng: -46.638641,
          reference: 'Entrada principal pela praça',
        }),
        25,
        30,
        30,
        'Portas abrem 30 min antes. Assento marcado no ingresso. Sem reentrada.',
        JSON.stringify({
          accentColor: '#161615',
          backgroundColor: '#FFFFFF',
          coverStyle: 'minimal',
          layout: 'classic',
          ctaText: 'Confirmar assento',
        } satisfies EventTheme),
        JSON.stringify({
          showAddress: true,
          showRemainingStock: true,
          showRules: true,
          showSoldCount: true,
          showMap: true,
        } satisfies EventPageConfig),
        isoNow,
        isoNow,
      ]
    );

    db.run(
      `INSERT INTO ticket_batches (id, event_id, name, price, stock_total, stock_remaining, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['batch-cine-01', 'evt-cinema-mostra-02', 'Lote Único', 25, 30, 30, 1]
    );

    db.run(
      `INSERT INTO coupons (id, event_id, code, discount_type, discount_value, max_uses, used_count, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['cpn-cine-5', 'evt-cinema-mostra-02', 'CINE5', 'fixed', 5, 25, 0, 1]
    );

    const rowLetters = ['A', 'B', 'C', 'D'];
    for (const rowLetter of rowLetters) {
      for (let num = 1; num <= 8; num++) {
        const padded = String(num).padStart(2, '0');
        const label = `${rowLetter}-${padded}`;
        const isTechBlocked = rowLetter === 'D' && (num === 4 || num === 5);
        db.run(
          `INSERT INTO seats (
            id, event_id, sector_name, row_label, seat_number, label,
            price_override, status, ticket_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
          [
            `seat-demo-${rowLetter}-${padded}`,
            'evt-cinema-mostra-02',
            'Plateia',
            rowLetter,
            num,
            label,
            rowLetter === 'A' ? 35 : null,
            isTechBlocked ? 'blocked' : 'available',
          ]
        );
      }
    }

    db.run(
      `INSERT INTO tickets (
        id, code, signature, event_id, event_name, event_date, event_time, event_venue,
        buyer_name, buyer_email, buyer_user_id, payment_method, price_paid, seat_id, seat_label,
        batch_id, batch_name, ticket_type, coupon_code, discount_amount,
        cash_session_id, issued_at, used, used_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, NULL, NULL, ?, ?, 'Inteira', NULL, 0, NULL, ?, ?, ?)`,
      [
        'tkt-demo-001',
        'TKT-8F4K2M',
        sig1,
        'evt-session-jazz-01',
        'Noite de Jazz & Vinil — Edição Centro',
        dateOne,
        '20:30',
        'Galpão 14 — Rua da Assembleia, 240, Centro',
        'Mariana Costa',
        'Pix',
        45,
        'batch-jazz-01',
        '1º Lote Antecipado',
        isoNow,
        0,
        null,
      ]
    );

    db.run(
      `INSERT INTO tickets (
        id, code, signature, event_id, event_name, event_date, event_time, event_venue,
        buyer_name, buyer_email, buyer_user_id, payment_method, price_paid, seat_id, seat_label,
        batch_id, batch_name, ticket_type, coupon_code, discount_amount,
        cash_session_id, issued_at, used, used_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, NULL, NULL, ?, ?, 'Inteira', NULL, 0, NULL, ?, ?, ?)`,
      [
        'tkt-demo-002',
        'TKT-3N9P7X',
        sig2,
        'evt-session-jazz-01',
        'Noite de Jazz & Vinil — Edição Centro',
        dateOne,
        '20:30',
        'Galpão 14 — Rua da Assembleia, 240, Centro',
        'Balcão',
        'Dinheiro',
        45,
        'batch-jazz-01',
        '1º Lote Antecipado',
        isoNow,
        1,
        isoNow,
      ]
    );

    db.run(
      `INSERT INTO validation_logs (
        id, code_attempted, ticket_id, status, message, validated_at
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        'log-demo-001',
        'TKT-3N9P7X',
        'tkt-demo-002',
        'valid',
        'Entrada liberada',
        isoNow,
      ]
    );

    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export async function initDatabase(): Promise<Database> {
  if (dbInstance) return dbInstance;

  const SQL = await getSqlJs();
  const saved = localStorage.getItem(SQLITE_STORAGE_KEY);
  const savedChecksum = localStorage.getItem(SQLITE_CHECKSUM_KEY);

  let db: Database;
  let initialStatus: IntegrityStatus = 'verified';

  if (saved) {
    try {
      const bytes = base64ToUint8(saved);
      const actualChecksum = await computeSha256Hex(bytes);
      if (savedChecksum && savedChecksum !== actualChecksum) {
        initialStatus = 'tampered';
      }
      db = new SQL.Database(bytes);
      createSchema(db);
      await ensureHmacKey(db);

      if (initialStatus === 'tampered') {
        appendAuditRow(db, {
          userId: 'sistema',
          userName: 'Sistema',
          action: 'DB_CHECKSUM_MISMATCH',
          details: 'Divergência detectada entre o snapshot SQLite local e o checksum SHA-256 esperado.',
        });
      }
      await persistSnapshot(db, initialStatus);
    } catch {
      db = new SQL.Database();
      createSchema(db);
      const key = await ensureHmacKey(db);
      await seedDemoEventsOnly(db, key);
      await persistSnapshot(db, 'verified');
    }
  } else {
    db = new SQL.Database();
    createSchema(db);
    const key = await ensureHmacKey(db);
    await seedDemoEventsOnly(db, key);
    await persistSnapshot(db, 'verified');
  }

  dbInstance = db;
  return db;
}

function getDbOrThrow(): Database {
  if (!dbInstance) {
    throw new Error('Banco de dados SQLite ainda não inicializado.');
  }
  return dbInstance;
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function readDatabaseState(): DatabaseState {
  const db = getDbOrThrow();

  const eventsStmt = db.prepare(`
    SELECT id, title, subtitle, event_date, event_time, venue, location_json,
           price, stock_total, stock_remaining, rules, theme_json, page_config_json,
           created_at, updated_at
    FROM events
    WHERE archived = 0
    ORDER BY created_at DESC
  `);

  const events: EventItem[] = [];
  while (eventsStmt.step()) {
    const row = eventsStmt.getAsObject() as Record<string, unknown>;
    const location = row.location_json
      ? parseJsonSafe<EventLocation | undefined>(row.location_json, undefined)
      : undefined;
    const theme = parseJsonSafe<EventTheme>(row.theme_json, {
      accentColor: '#161615',
      backgroundColor: '#F6F5F0',
      coverStyle: 'solid',
      layout: 'classic',
      ctaText: 'Garantir ingresso',
    });
    const pageConfig = parseJsonSafe<EventPageConfig>(row.page_config_json, {
      showAddress: true,
      showRemainingStock: true,
      showRules: true,
      showSoldCount: false,
      showMap: true,
    });

    events.push({
      id: String(row.id),
      title: String(row.title),
      subtitle: String(row.subtitle ?? ''),
      date: String(row.event_date ?? ''),
      time: String(row.event_time ?? ''),
      venue: String(row.venue ?? ''),
      location,
      price: Number(row.price ?? 0),
      initialStock: Number(row.stock_total ?? 0),
      rules: String(row.rules ?? ''),
      theme,
      pageConfig,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    });
  }
  eventsStmt.free();

  const ticketsStmt = db.prepare(`
    SELECT id, code, signature, event_id, event_name, event_date, event_time, event_venue,
           buyer_name, buyer_email, buyer_user_id, payment_method, price_paid, seat_id, seat_label,
           batch_id, batch_name, ticket_type, coupon_code, discount_amount,
           cash_session_id, issued_at, used, used_at
    FROM tickets
    ORDER BY issued_at DESC
  `);

  const tickets: Ticket[] = [];
  while (ticketsStmt.step()) {
    const row = ticketsStmt.getAsObject() as Record<string, unknown>;
    tickets.push({
      id: String(row.id),
      code: String(row.code),
      signature: String(row.signature ?? ''),
      eventId: String(row.event_id),
      eventName: String(row.event_name),
      eventDate: String(row.event_date ?? ''),
      eventTime: String(row.event_time ?? ''),
      eventVenue: String(row.event_venue ?? ''),
      buyerName: String(row.buyer_name),
      buyerEmail: row.buyer_email ? String(row.buyer_email) : null,
      buyerUserId: row.buyer_user_id ? String(row.buyer_user_id) : null,
      paymentMethod: String(row.payment_method) as PaymentMethod,
      price: Number(row.price_paid ?? 0),
      seatId: row.seat_id ? String(row.seat_id) : null,
      seatLabel: row.seat_label ? String(row.seat_label) : null,
      batchId: row.batch_id ? String(row.batch_id) : null,
      batchName: row.batch_name ? String(row.batch_name) : null,
      ticketType: (row.ticket_type
        ? String(row.ticket_type)
        : 'Inteira') as TicketType,
      couponCode: row.coupon_code ? String(row.coupon_code) : null,
      discountAmount: Number(row.discount_amount ?? 0),
      cashSessionId: row.cash_session_id ? String(row.cash_session_id) : null,
      issuedAt: String(row.issued_at),
      used: Number(row.used) === 1,
      usedAt: row.used_at ? String(row.used_at) : null,
    });
  }
  ticketsStmt.free();

  const seatsStmt = db.prepare(`
    SELECT id, event_id, sector_name, row_label, seat_number, label,
           price_override, status, ticket_id
    FROM seats
    ORDER BY sector_name ASC, row_label ASC, seat_number ASC
  `);

  const seats: SeatItem[] = [];
  while (seatsStmt.step()) {
    const row = seatsStmt.getAsObject() as Record<string, unknown>;
    seats.push({
      id: String(row.id),
      eventId: String(row.event_id),
      sectorName: String(row.sector_name),
      rowLabel: String(row.row_label),
      seatNumber: Number(row.seat_number),
      label: String(row.label),
      priceOverride:
        row.price_override !== null && row.price_override !== undefined
          ? Number(row.price_override)
          : null,
      status: String(row.status) as SeatStatus,
      ticketId: row.ticket_id ? String(row.ticket_id) : null,
    });
  }
  seatsStmt.free();

  const batchesStmt = db.prepare(`
    SELECT id, event_id, name, price, stock_total, stock_remaining, is_active
    FROM ticket_batches
    ORDER BY price ASC, name ASC
  `);

  const batches: TicketBatch[] = [];
  while (batchesStmt.step()) {
    const row = batchesStmt.getAsObject() as Record<string, unknown>;
    batches.push({
      id: String(row.id),
      eventId: String(row.event_id),
      name: String(row.name),
      price: Number(row.price ?? 0),
      stockTotal: Number(row.stock_total ?? 0),
      stockRemaining: Number(row.stock_remaining ?? 0),
      isActive: Number(row.is_active) === 1,
    });
  }
  batchesStmt.free();

  const couponsStmt = db.prepare(`
    SELECT id, event_id, code, discount_type, discount_value, max_uses, used_count, active
    FROM coupons
    ORDER BY code ASC
  `);

  const coupons: DiscountCoupon[] = [];
  while (couponsStmt.step()) {
    const row = couponsStmt.getAsObject() as Record<string, unknown>;
    coupons.push({
      id: String(row.id),
      eventId: String(row.event_id),
      code: String(row.code),
      discountType: String(row.discount_type) as DiscountType,
      discountValue: Number(row.discount_value ?? 0),
      maxUses: Number(row.max_uses ?? 1),
      usedCount: Number(row.used_count ?? 0),
      active: Number(row.active) === 1,
    });
  }
  couponsStmt.free();

  const cashStmt = db.prepare(`
    SELECT id, operator_name, opened_at, closed_at, opening_amount,
           expected_amount, counted_amount, difference, status
    FROM cash_sessions
    ORDER BY opened_at DESC
  `);

  const cashSessions: CashSession[] = [];
  while (cashStmt.step()) {
    const row = cashStmt.getAsObject() as Record<string, unknown>;
    cashSessions.push({
      id: String(row.id),
      operatorName: String(row.operator_name),
      openedAt: String(row.opened_at),
      closedAt: row.closed_at ? String(row.closed_at) : null,
      openingAmount: Number(row.opening_amount ?? 0),
      expectedAmount: Number(row.expected_amount ?? 0),
      countedAmount:
        row.counted_amount !== null && row.counted_amount !== undefined
          ? Number(row.counted_amount)
          : null,
      difference:
        row.difference !== null && row.difference !== undefined
          ? Number(row.difference)
          : null,
      status: String(row.status) as CashSessionStatus,
    });
  }
  cashStmt.free();

  const logsStmt = db.prepare(`
    SELECT l.id, l.code_attempted, l.ticket_id, l.status, l.message, l.validated_at,
           t.event_name, t.buyer_name, t.seat_label, t.batch_name, t.ticket_type, t.discount_amount
    FROM validation_logs l
    LEFT JOIN tickets t ON l.ticket_id = t.id
    ORDER BY l.validated_at DESC
    LIMIT 200
  `);

  const validationLogs: ValidationLog[] = [];
  while (logsStmt.step()) {
    const row = logsStmt.getAsObject() as Record<string, unknown>;
    validationLogs.push({
      id: String(row.id),
      code: String(row.code_attempted),
      ticketId: row.ticket_id ? String(row.ticket_id) : undefined,
      status: String(row.status) as ValidationStatus,
      message: String(row.message),
      eventName: row.event_name ? String(row.event_name) : undefined,
      buyerName: row.buyer_name ? String(row.buyer_name) : undefined,
      seatLabel: row.seat_label ? String(row.seat_label) : null,
      batchName: row.batch_name ? String(row.batch_name) : null,
      ticketType: row.ticket_type ? (String(row.ticket_type) as TicketType) : null,
      discountAmount:
        row.discount_amount !== null && row.discount_amount !== undefined
          ? Number(row.discount_amount)
          : 0,
      validatedAt: String(row.validated_at),
    });
  }
  logsStmt.free();

  const auditStmt = db.prepare(`
    SELECT id, user_id, user_name, action, details, created_at
    FROM audit_logs
    ORDER BY created_at DESC
    LIMIT 300
  `);

  const auditLogs: AuditLog[] = [];
  while (auditStmt.step()) {
    const row = auditStmt.getAsObject() as Record<string, unknown>;
    auditLogs.push({
      id: String(row.id),
      userId: String(row.user_id),
      userName: String(row.user_name),
      action: String(row.action),
      details: String(row.details),
      createdAt: String(row.created_at),
    });
  }
  auditStmt.free();

  return {
    events,
    tickets,
    seats,
    batches,
    coupons,
    cashSessions,
    validationLogs,
    auditLogs,
    checksumHex: currentChecksumHex,
    integrityStatus: currentIntegrityStatus,
  };
}

// ---------- Operações de Usuário (SQLite) ----------

export function findUserByEmailInDb(email: string): UserAccount | null {
  const db = getDbOrThrow();
  const stmt = db.prepare(
    'SELECT id, name, email, salt, password_hash, role, created_at FROM users WHERE email = ?'
  );
  stmt.bind([email.trim().toLowerCase()]);
  if (!stmt.step()) {
    stmt.free();
    return null;
  }
  const row = stmt.getAsObject() as Record<string, unknown>;
  stmt.free();
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    salt: String(row.salt),
    passwordHash: String(row.password_hash),
    role: String(row.role) as UserRole,
    createdAt: String(row.created_at),
  };
}

export async function createUserInDb(params: {
  id: string;
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
  role: UserRole;
  createdAt: string;
}): Promise<void> {
  const db = getDbOrThrow();
  db.run('BEGIN TRANSACTION;');
  try {
    db.run(
      `INSERT INTO users (id, name, email, salt, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        params.id,
        sanitizeText(params.name, 120),
        params.email.trim().toLowerCase(),
        params.salt,
        params.passwordHash,
        params.role,
        params.createdAt,
      ]
    );
    appendAuditRow(db, {
      userId: params.id,
      userName: params.name,
      action: 'REGISTER_SUCCESS',
      details: `Nova conta criada (${params.email.toLowerCase()}) com perfil ${params.role}.`,
    });
    db.run('COMMIT;');
    await persistSnapshot(db);
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export async function recordAuditEventInDb(params: {
  userId: string;
  userName: string;
  action: string;
  details: string;
}): Promise<DatabaseState> {
  const db = getDbOrThrow();
  appendAuditRow(db, params);
  await persistSnapshot(db);
  return readDatabaseState();
}

// ---------- Eventos, Assentos, Lotes e Cupons ----------

function syncSeatsInsideTransaction(
  db: Database,
  eventId: string,
  draftSeats: SeatItem[]
): void {
  const soldStmt = db.prepare(
    "SELECT id FROM seats WHERE event_id = ? AND status = 'sold'"
  );
  soldStmt.bind([eventId]);
  const soldIds = new Set<string>();
  while (soldStmt.step()) {
    const r = soldStmt.getAsObject() as { id: string };
    soldIds.add(String(r.id));
  }
  soldStmt.free();

  db.run("DELETE FROM seats WHERE event_id = ? AND status != 'sold'", [eventId]);

  for (const seat of draftSeats) {
    if (soldIds.has(seat.id)) continue;
    const safeStatus: SeatStatus =
      seat.status === 'sold' ? 'available' : seat.status;
    db.run(
      `INSERT INTO seats (
        id, event_id, sector_name, row_label, seat_number, label,
        price_override, status, ticket_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        seat.id,
        eventId,
        sanitizeText(seat.sectorName, 40),
        sanitizeText(seat.rowLabel, 10),
        seat.seatNumber,
        sanitizeText(seat.label, 20),
        seat.priceOverride,
        safeStatus,
      ]
    );
  }

  if (draftSeats.length > 0 || soldIds.size > 0) {
    const countsRes = db.exec(
      `SELECT
        SUM(CASE WHEN status IN ('available', 'sold', 'reserved') THEN 1 ELSE 0 END),
        SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END)
       FROM seats
       WHERE event_id = ?`,
      [eventId]
    );
    const totalUsable = Number(countsRes[0]?.values[0]?.[0] ?? 0);
    const availableCount = Number(countsRes[0]?.values[0]?.[1] ?? 0);
    db.run(
      'UPDATE events SET stock_total = ?, stock_remaining = ? WHERE id = ?',
      [totalUsable, availableCount, eventId]
    );
  }
}

function syncBatchesInsideTransaction(
  db: Database,
  eventId: string,
  draftBatches: TicketBatch[]
): void {
  const existingStmt = db.prepare(
    'SELECT id, stock_total, stock_remaining FROM ticket_batches WHERE event_id = ?'
  );
  existingStmt.bind([eventId]);
  const existingSoldMap = new Map<string, number>();
  while (existingStmt.step()) {
    const r = existingStmt.getAsObject() as {
      id: string;
      stock_total: number;
      stock_remaining: number;
    };
    const sold = Math.max(0, Number(r.stock_total) - Number(r.stock_remaining));
    existingSoldMap.set(String(r.id), sold);
  }
  existingStmt.free();

  db.run('DELETE FROM ticket_batches WHERE event_id = ?', [eventId]);

  for (const batch of draftBatches) {
    const soldAlready = existingSoldMap.get(batch.id) ?? 0;
    const stockTotal = Math.max(soldAlready, Math.floor(batch.stockTotal));
    const stockRemaining = Math.max(0, stockTotal - soldAlready);
    db.run(
      `INSERT INTO ticket_batches (
        id, event_id, name, price, stock_total, stock_remaining, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        batch.id,
        eventId,
        sanitizeText(batch.name, 80) || 'Lote Padrão',
        Math.max(0, batch.price),
        stockTotal,
        stockRemaining,
        batch.isActive ? 1 : 0,
      ]
    );
  }
}

function syncCouponsInsideTransaction(
  db: Database,
  eventId: string,
  draftCoupons: DiscountCoupon[]
): void {
  const existingStmt = db.prepare(
    'SELECT id, used_count FROM coupons WHERE event_id = ?'
  );
  existingStmt.bind([eventId]);
  const usedMap = new Map<string, number>();
  while (existingStmt.step()) {
    const r = existingStmt.getAsObject() as { id: string; used_count: number };
    usedMap.set(String(r.id), Number(r.used_count));
  }
  existingStmt.free();

  db.run('DELETE FROM coupons WHERE event_id = ?', [eventId]);

  for (const coupon of draftCoupons) {
    const cleanCode = sanitizeText(coupon.code, 40)
      .toUpperCase()
      .replace(/\s+/g, '');
    if (!cleanCode) continue;
    const usedCount = usedMap.get(coupon.id) ?? coupon.usedCount ?? 0;
    db.run(
      `INSERT INTO coupons (
        id, event_id, code, discount_type, discount_value, max_uses, used_count, active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        coupon.id,
        eventId,
        cleanCode,
        coupon.discountType,
        Math.max(0, coupon.discountValue),
        Math.max(1, Math.floor(coupon.maxUses)),
        usedCount,
        coupon.active ? 1 : 0,
      ]
    );
  }
}

export async function upsertEventInDb(
  eventInput: Omit<EventItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  options?: {
    draftSeats?: SeatItem[];
    draftBatches?: TicketBatch[];
    draftCoupons?: DiscountCoupon[];
    actor?: { userId: string; userName: string };
  }
): Promise<{ state: DatabaseState; savedEventId: string }> {
  const db = getDbOrThrow();
  const now = new Date().toISOString();

  const cleanTitle = sanitizeText(eventInput.title, 160);
  const cleanSubtitle = sanitizeText(eventInput.subtitle, 400);
  const cleanVenue = sanitizeText(eventInput.venue, 200);
  const cleanRules = sanitizeText(eventInput.rules, 600);

  db.run('BEGIN TRANSACTION;');
  try {
    const savedEventId = eventInput.id ?? generateUniqueId();

    let existingRow: { price: number; stock_total: number } | null = null;
    if (eventInput.id) {
      const checkStmt = db.prepare(
        'SELECT price, stock_total FROM events WHERE id = ?'
      );
      checkStmt.bind([eventInput.id]);
      if (checkStmt.step()) {
        const r = checkStmt.getAsObject() as {
          price: number;
          stock_total: number;
        };
        existingRow = {
          price: Number(r.price),
          stock_total: Number(r.stock_total),
        };
      }
      checkStmt.free();
    }

    if (existingRow && eventInput.id) {
      const soldRes = db.exec(
        'SELECT COUNT(*) FROM tickets WHERE event_id = ?',
        [eventInput.id]
      );
      const soldCount = Number(soldRes[0]?.values[0]?.[0] ?? 0);
      const remaining = Math.max(0, eventInput.initialStock - soldCount);

      db.run(
        `UPDATE events
         SET title = ?, subtitle = ?, event_date = ?, event_time = ?, venue = ?,
             location_json = ?, price = ?, stock_total = ?, stock_remaining = ?,
             rules = ?, theme_json = ?, page_config_json = ?, archived = 0, updated_at = ?
         WHERE id = ?`,
        [
          cleanTitle,
          cleanSubtitle,
          eventInput.date,
          eventInput.time,
          cleanVenue,
          eventInput.location ? JSON.stringify(eventInput.location) : null,
          eventInput.price,
          eventInput.initialStock,
          remaining,
          cleanRules,
          JSON.stringify(eventInput.theme),
          JSON.stringify(eventInput.pageConfig),
          now,
          eventInput.id,
        ]
      );

      if (options?.actor) {
        const changes: string[] = [];
        if (existingRow.price !== eventInput.price) {
          changes.push(`preço ${existingRow.price} -> ${eventInput.price}`);
        }
        if (existingRow.stock_total !== eventInput.initialStock) {
          changes.push(
            `estoque ${existingRow.stock_total} -> ${eventInput.initialStock}`
          );
        }
        appendAuditRow(db, {
          userId: options.actor.userId,
          userName: options.actor.userName,
          action: 'EVENT_UPDATED',
          details: `Evento "${cleanTitle}" atualizado${
            changes.length > 0 ? ` (${changes.join(', ')})` : ''
          }.`,
        });
      }
    } else {
      db.run(
        `INSERT INTO events (
          id, title, subtitle, event_date, event_time, venue, location_json,
          price, stock_total, stock_remaining, rules, theme_json, page_config_json,
          archived, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          savedEventId,
          cleanTitle,
          cleanSubtitle,
          eventInput.date,
          eventInput.time,
          cleanVenue,
          eventInput.location ? JSON.stringify(eventInput.location) : null,
          eventInput.price,
          eventInput.initialStock,
          eventInput.initialStock,
          cleanRules,
          JSON.stringify(eventInput.theme),
          JSON.stringify(eventInput.pageConfig),
          now,
          now,
        ]
      );

      if (options?.actor) {
        appendAuditRow(db, {
          userId: options.actor.userId,
          userName: options.actor.userName,
          action: 'EVENT_CREATED',
          details: `Evento "${cleanTitle}" criado (preço R$ ${eventInput.price.toFixed(
            2
          )}, estoque ${eventInput.initialStock}).`,
        });
      }
    }

    if (options?.draftSeats !== undefined) {
      syncSeatsInsideTransaction(db, savedEventId, options.draftSeats);
    }
    if (options?.draftBatches !== undefined) {
      syncBatchesInsideTransaction(db, savedEventId, options.draftBatches);
    }
    if (options?.draftCoupons !== undefined) {
      syncCouponsInsideTransaction(db, savedEventId, options.draftCoupons);
    }

    db.run('COMMIT;');
    await persistSnapshot(db);
    return { state: readDatabaseState(), savedEventId };
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export async function deleteEventInDb(
  eventId: string,
  actor?: { userId: string; userName: string }
): Promise<DatabaseState> {
  const db = getDbOrThrow();
  const now = new Date().toISOString();

  db.run('BEGIN TRANSACTION;');
  try {
    const titleRes = db.exec('SELECT title FROM events WHERE id = ?', [eventId]);
    const eventTitle = String(titleRes[0]?.values[0]?.[0] ?? eventId);

    const soldRes = db.exec('SELECT COUNT(*) FROM tickets WHERE event_id = ?', [
      eventId,
    ]);
    const soldCount = Number(soldRes[0]?.values[0]?.[0] ?? 0);

    if (soldCount > 0) {
      db.run('UPDATE events SET archived = 1, updated_at = ? WHERE id = ?', [
        now,
        eventId,
      ]);
    } else {
      db.run('DELETE FROM coupons WHERE event_id = ?', [eventId]);
      db.run('DELETE FROM ticket_batches WHERE event_id = ?', [eventId]);
      db.run('DELETE FROM seats WHERE event_id = ?', [eventId]);
      db.run('DELETE FROM events WHERE id = ?', [eventId]);
    }

    if (actor) {
      appendAuditRow(db, {
        userId: actor.userId,
        userName: actor.userName,
        action: 'EVENT_DELETED',
        details: `Evento "${eventTitle}" ${
          soldCount > 0 ? 'arquivado (histórico preservado)' : 'removido'
        }.`,
      });
    }

    db.run('COMMIT;');
    await persistSnapshot(db);
    return readDatabaseState();
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function computeTicketUnitPrice(params: {
  baseUnitPrice: number;
  ticketType: TicketType;
  coupon?: { discountType: DiscountType; discountValue: number } | null;
}): { finalPrice: number; discountAmount: number } {
  if (params.ticketType === 'Cortesia') {
    return { finalPrice: 0, discountAmount: params.baseUnitPrice };
  }

  const afterType =
    params.ticketType === 'Meia-Entrada'
      ? Math.round(params.baseUnitPrice * 0.5 * 100) / 100
      : params.baseUnitPrice;

  let couponDiscount = 0;
  if (params.coupon) {
    if (params.coupon.discountType === 'percent') {
      couponDiscount =
        Math.round(afterType * (params.coupon.discountValue / 100) * 100) / 100;
    } else {
      couponDiscount = Math.min(afterType, params.coupon.discountValue);
    }
  }

  const finalPrice = Math.max(
    0,
    Math.round((afterType - couponDiscount) * 100) / 100
  );
  const totalDiscount =
    Math.round(Math.max(0, params.baseUnitPrice - finalPrice) * 100) / 100;

  return { finalPrice, discountAmount: totalDiscount };
}

export async function issueTicketsInDb(params: {
  eventId: string;
  quantity: number;
  buyerName: string;
  buyerEmail?: string | null;
  buyerUserId?: string | null;
  paymentMethod: PaymentMethod;
  defaultBuyerFallback?: string;
  seatIds?: string[];
  batchId?: string | null;
  ticketType?: TicketType;
  couponCode?: string | null;
  actor?: { userId: string; userName: string };
}): Promise<{ state: DatabaseState; issuedTickets: Ticket[]; error?: string }> {
  const db = getDbOrThrow();
  const hmacKey = await ensureHmacKey(db);

  const selectedSeatIds = params.seatIds ?? [];
  const hasSeatSelection = selectedSeatIds.length > 0;
  const qty = hasSeatSelection ? selectedSeatIds.length : Math.floor(params.quantity);
  const ticketType: TicketType = params.ticketType ?? 'Inteira';

  if (qty < 1) {
    return {
      state: readDatabaseState(),
      issuedTickets: [],
      error: 'Informe uma quantidade válida ou selecione ao menos 1 assento.',
    };
  }

  db.run('BEGIN TRANSACTION;');
  try {
    const evtStmt = db.prepare(`
      SELECT id, title, event_date, event_time, venue, price, stock_remaining, archived
      FROM events
      WHERE id = ?
    `);
    evtStmt.bind([params.eventId]);

    if (!evtStmt.step()) {
      evtStmt.free();
      db.run('ROLLBACK;');
      return {
        state: readDatabaseState(),
        issuedTickets: [],
        error: 'Evento não encontrado no banco local.',
      };
    }

    const row = evtStmt.getAsObject() as Record<string, unknown>;
    evtStmt.free();

    if (Number(row.archived) === 1) {
      db.run('ROLLBACK;');
      return {
        state: readDatabaseState(),
        issuedTickets: [],
        error: 'Este evento foi encerrado/excluído.',
      };
    }

    let selectedBatch: {
      id: string;
      name: string;
      price: number;
      stockRemaining: number;
    } | null = null;

    if (params.batchId) {
      const batchStmt = db.prepare(`
        SELECT id, name, price, stock_remaining, is_active
        FROM ticket_batches
        WHERE id = ? AND event_id = ?
      `);
      batchStmt.bind([params.batchId, params.eventId]);
      if (!batchStmt.step()) {
        batchStmt.free();
        db.run('ROLLBACK;');
        return {
          state: readDatabaseState(),
          issuedTickets: [],
          error: 'Lote selecionado não encontrado para este evento.',
        };
      }
      const bRow = batchStmt.getAsObject() as Record<string, unknown>;
      batchStmt.free();

      if (Number(bRow.is_active) !== 1) {
        db.run('ROLLBACK;');
        return {
          state: readDatabaseState(),
          issuedTickets: [],
          error: 'O lote selecionado está inativo.',
        };
      }

      const bRemaining = Number(bRow.stock_remaining ?? 0);
      if (bRemaining < qty) {
        db.run('ROLLBACK;');
        return {
          state: readDatabaseState(),
          issuedTickets: [],
          error:
            bRemaining === 0
              ? `O lote "${String(bRow.name)}" está esgotado.`
              : `O lote "${String(bRow.name)}" possui apenas ${bRemaining} ingresso(s).`,
        };
      }

      selectedBatch = {
        id: String(bRow.id),
        name: String(bRow.name),
        price: Number(bRow.price ?? 0),
        stockRemaining: bRemaining,
      };
    }

    let appliedCoupon: {
      id: string;
      code: string;
      discountType: DiscountType;
      discountValue: number;
    } | null = null;

    const cleanCouponCode = params.couponCode
      ? sanitizeText(params.couponCode, 40).toUpperCase().replace(/\s+/g, '')
      : '';

    if (cleanCouponCode) {
      const cpnStmt = db.prepare(`
        SELECT id, code, discount_type, discount_value, max_uses, used_count, active
        FROM coupons
        WHERE UPPER(code) = ? AND event_id = ?
      `);
      cpnStmt.bind([cleanCouponCode, params.eventId]);

      if (!cpnStmt.step()) {
        cpnStmt.free();
        db.run('ROLLBACK;');
        return {
          state: readDatabaseState(),
          issuedTickets: [],
          error: `Cupom "${cleanCouponCode}" não encontrado para este evento.`,
        };
      }

      const cRow = cpnStmt.getAsObject() as Record<string, unknown>;
      cpnStmt.free();

      if (Number(cRow.active) !== 1) {
        db.run('ROLLBACK;');
        return {
          state: readDatabaseState(),
          issuedTickets: [],
          error: `Cupom "${cleanCouponCode}" está desativado.`,
        };
      }

      const usedCount = Number(cRow.used_count ?? 0);
      const maxUses = Number(cRow.max_uses ?? 0);
      if (usedCount >= maxUses) {
        db.run('ROLLBACK;');
        return {
          state: readDatabaseState(),
          issuedTickets: [],
          error: `Cupom "${cleanCouponCode}" atingiu o limite máximo de ${maxUses} uso(s).`,
        };
      }

      appliedCoupon = {
        id: String(cRow.id),
        code: String(cRow.code),
        discountType: String(cRow.discount_type) as DiscountType,
        discountValue: Number(cRow.discount_value ?? 0),
      };
    }

    const seatCountRes = db.exec(
      'SELECT COUNT(*) FROM seats WHERE event_id = ?',
      [params.eventId]
    );
    const totalSeatsConfigured = Number(seatCountRes[0]?.values[0]?.[0] ?? 0);

    if (totalSeatsConfigured > 0 && !hasSeatSelection) {
      db.run('ROLLBACK;');
      return {
        state: readDatabaseState(),
        issuedTickets: [],
        error: 'Selecione ao menos um assento livre no mapa para este evento.',
      };
    }

    const stockRemaining = Number(row.stock_remaining ?? 0);
    if (stockRemaining <= 0) {
      db.run('ROLLBACK;');
      return {
        state: readDatabaseState(),
        issuedTickets: [],
        error: 'Ingressos esgotados para este evento.',
      };
    }

    if (qty > stockRemaining) {
      db.run('ROLLBACK;');
      return {
        state: readDatabaseState(),
        issuedTickets: [],
        error: `Estoque insuficiente. Restam apenas ${stockRemaining} ingresso(s).`,
      };
    }

    const seatRowsToSell: Array<{
      id: string;
      sectorName: string;
      rowLabel: string;
      seatNumber: number;
      priceOverride: number | null;
      seatLabel: string;
    }> = [];

    if (hasSeatSelection) {
      const uniqueIds = Array.from(new Set(selectedSeatIds));
      if (uniqueIds.length !== selectedSeatIds.length) {
        db.run('ROLLBACK;');
        return {
          state: readDatabaseState(),
          issuedTickets: [],
          error: 'Seleção de assentos duplicada.',
        };
      }

      for (const seatId of uniqueIds) {
        const seatStmt = db.prepare(`
          SELECT id, sector_name, row_label, seat_number, label, price_override, status
          FROM seats
          WHERE id = ? AND event_id = ?
        `);
        seatStmt.bind([seatId, params.eventId]);

        if (!seatStmt.step()) {
          seatStmt.free();
          db.run('ROLLBACK;');
          return {
            state: readDatabaseState(),
            issuedTickets: [],
            error: 'Um dos assentos selecionados não pertence a este evento.',
          };
        }

        const seatRow = seatStmt.getAsObject() as Record<string, unknown>;
        seatStmt.free();

        const seatStatus = String(seatRow.status) as SeatStatus;
        if (seatStatus !== 'available') {
          db.run('ROLLBACK;');
          return {
            state: readDatabaseState(),
            issuedTickets: [],
            error: `O assento ${String(seatRow.label)} não está mais disponível.`,
          };
        }

        const sectorName = String(seatRow.sector_name);
        const rowLabel = String(seatRow.row_label);
        const seatNumber = Number(seatRow.seat_number);

        seatRowsToSell.push({
          id: String(seatRow.id),
          sectorName,
          rowLabel,
          seatNumber,
          priceOverride:
            seatRow.price_override !== null && seatRow.price_override !== undefined
              ? Number(seatRow.price_override)
              : null,
          seatLabel: formatSeatIdentifier(sectorName, rowLabel, seatNumber),
        });
      }
    }

    const openCashRes = db.exec(
      "SELECT id FROM cash_sessions WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1"
    );
    const activeCashSessionId = openCashRes[0]?.values[0]?.[0]
      ? String(openCashRes[0].values[0][0])
      : null;

    const existingCodes = new Set<string>();
    const codeStmt = db.prepare('SELECT code FROM tickets');
    while (codeStmt.step()) {
      const r = codeStmt.getAsObject() as { code?: string };
      if (r.code) existingCodes.add(r.code);
    }
    codeStmt.free();

    const cleanBuyer =
      sanitizeText(params.buyerName, 120) ||
      params.defaultBuyerFallback ||
      'Balcão';
    const cleanBuyerEmail = params.buyerEmail
      ? sanitizeText(params.buyerEmail, 160).toLowerCase()
      : null;
    const issuedAt = new Date().toISOString();
    const eventBasePrice = Number(row.price ?? 0);
    const eventTitle = String(row.title);
    const eventDate = String(row.event_date ?? '');
    const eventTime = String(row.event_time ?? '');
    const eventVenue = String(row.venue ?? '');

    const preparedTickets: Array<{
      ticketId: string;
      code: string;
      seatInfo: (typeof seatRowsToSell)[number] | null;
      ticketPrice: number;
      discountAmount: number;
    }> = [];

    for (let i = 0; i < qty; i++) {
      const code = generateTicketCode(existingCodes);
      existingCodes.add(code);
      const ticketId = generateUniqueId();
      const seatInfo = hasSeatSelection ? seatRowsToSell[i] : null;
      const rawUnitPrice =
        seatInfo && seatInfo.priceOverride !== null
          ? seatInfo.priceOverride
          : selectedBatch
            ? selectedBatch.price
            : eventBasePrice;

      const { finalPrice, discountAmount } = computeTicketUnitPrice({
        baseUnitPrice: rawUnitPrice,
        ticketType,
        coupon: appliedCoupon,
      });

      preparedTickets.push({
        ticketId,
        code,
        seatInfo,
        ticketPrice: finalPrice,
        discountAmount,
      });
    }

    // Gera assinaturas HMAC-SHA256 antes dos inserts SQL
    const signatures = await Promise.all(
      preparedTickets.map((item) =>
        signTicketPayload(hmacKey, item.code, params.eventId, issuedAt)
      )
    );

    const issuedTickets: Ticket[] = [];

    for (let i = 0; i < preparedTickets.length; i++) {
      const item = preparedTickets[i];
      const signature = signatures[i];

      db.run(
        `INSERT INTO tickets (
          id, code, signature, event_id, event_name, event_date, event_time, event_venue,
          buyer_name, buyer_email, buyer_user_id, payment_method, price_paid, seat_id, seat_label,
          batch_id, batch_name, ticket_type, coupon_code, discount_amount,
          cash_session_id, issued_at, used, used_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL)`,
        [
          item.ticketId,
          item.code,
          signature,
          params.eventId,
          eventTitle,
          eventDate,
          eventTime,
          eventVenue,
          cleanBuyer,
          cleanBuyerEmail,
          params.buyerUserId ?? null,
          params.paymentMethod,
          item.ticketPrice,
          item.seatInfo ? item.seatInfo.id : null,
          item.seatInfo ? item.seatInfo.seatLabel : null,
          selectedBatch ? selectedBatch.id : null,
          selectedBatch ? selectedBatch.name : null,
          ticketType,
          appliedCoupon ? appliedCoupon.code : null,
          item.discountAmount,
          activeCashSessionId,
          issuedAt,
        ]
      );

      if (item.seatInfo) {
        db.run(
          `UPDATE seats
           SET status = 'sold', ticket_id = ?
           WHERE id = ? AND event_id = ? AND status = 'available'`,
          [item.ticketId, item.seatInfo.id, params.eventId]
        );
        if (db.getRowsModified() !== 1) {
          db.run('ROLLBACK;');
          return {
            state: readDatabaseState(),
            issuedTickets: [],
            error: `Conflito ao reservar ${item.seatInfo.seatLabel}. Tente novamente.`,
          };
        }
      }

      issuedTickets.push({
        id: item.ticketId,
        code: item.code,
        signature,
        eventId: params.eventId,
        eventName: eventTitle,
        eventDate,
        eventTime,
        eventVenue,
        price: item.ticketPrice,
        paymentMethod: params.paymentMethod,
        buyerName: cleanBuyer,
        buyerEmail: cleanBuyerEmail,
        buyerUserId: params.buyerUserId ?? null,
        seatId: item.seatInfo ? item.seatInfo.id : null,
        seatLabel: item.seatInfo ? item.seatInfo.seatLabel : null,
        batchId: selectedBatch ? selectedBatch.id : null,
        batchName: selectedBatch ? selectedBatch.name : null,
        ticketType,
        couponCode: appliedCoupon ? appliedCoupon.code : null,
        discountAmount: item.discountAmount,
        cashSessionId: activeCashSessionId,
        issuedAt,
        used: false,
        usedAt: null,
      });
    }

    db.run(
      `UPDATE events
       SET stock_remaining = stock_remaining - ?, updated_at = ?
       WHERE id = ? AND stock_remaining >= ?`,
      [qty, issuedAt, params.eventId, qty]
    );

    if (selectedBatch) {
      db.run(
        `UPDATE ticket_batches
         SET stock_remaining = stock_remaining - ?
         WHERE id = ? AND stock_remaining >= ?`,
        [qty, selectedBatch.id, qty]
      );
    }

    if (appliedCoupon) {
      db.run(
        `UPDATE coupons
         SET used_count = used_count + 1
         WHERE id = ? AND used_count < max_uses`,
        [appliedCoupon.id]
      );
      if (db.getRowsModified() !== 1) {
        db.run('ROLLBACK;');
        return {
          state: readDatabaseState(),
          issuedTickets: [],
          error: `Cupom "${appliedCoupon.code}" atingiu o limite de usos.`,
        };
      }
    }

    if (activeCashSessionId && params.paymentMethod === 'Dinheiro') {
      const cashAdded = issuedTickets.reduce((sum, t) => sum + t.price, 0);
      db.run(
        'UPDATE cash_sessions SET expected_amount = expected_amount + ? WHERE id = ?',
        [cashAdded, activeCashSessionId]
      );
    }

    if (params.actor) {
      appendAuditRow(db, {
        userId: params.actor.userId,
        userName: params.actor.userName,
        action: 'TICKET_ISSUED',
        details: `${qty} ingresso(s) emitido(s) para "${eventTitle}" (${ticketType}, ${params.paymentMethod}${
          appliedCoupon ? `, cupom ${appliedCoupon.code}` : ''
        }).`,
      });
    }

    db.run('COMMIT;');
    await persistSnapshot(db);

    return {
      state: readDatabaseState(),
      issuedTickets,
    };
  } catch (err) {
    db.run('ROLLBACK;');
    return {
      state: readDatabaseState(),
      issuedTickets: [],
      error:
        err instanceof Error
          ? err.message
          : 'Erro ao registrar venda no banco SQLite.',
    };
  }
}

export async function openCashSessionInDb(params: {
  operatorName: string;
  openingAmount: number;
  actor?: { userId: string; userName: string };
}): Promise<{ state: DatabaseState; error?: string }> {
  const db = getDbOrThrow();
  const openRes = db.exec("SELECT id FROM cash_sessions WHERE status = 'open'");
  if ((openRes[0]?.values ?? []).length > 0) {
    return {
      state: readDatabaseState(),
      error:
        'Já existe um turno de caixa aberto. Feche o turno atual antes de abrir outro.',
    };
  }

  const opening = Math.max(0, Number(params.openingAmount) || 0);
  const id = generateUniqueId();
  const openedAt = new Date().toISOString();
  const cleanOperator = sanitizeText(params.operatorName, 120) || 'Operador';

  db.run('BEGIN TRANSACTION;');
  try {
    db.run(
      `INSERT INTO cash_sessions (
        id, operator_name, opened_at, closed_at, opening_amount,
        expected_amount, counted_amount, difference, status
      ) VALUES (?, ?, ?, NULL, ?, ?, NULL, NULL, 'open')`,
      [id, cleanOperator, openedAt, opening, opening]
    );

    if (params.actor) {
      appendAuditRow(db, {
        userId: params.actor.userId,
        userName: params.actor.userName,
        action: 'CASH_SESSION_OPENED',
        details: `Caixa aberto por ${cleanOperator} com fundo inicial R$ ${opening.toFixed(
          2
        )}.`,
      });
    }

    db.run('COMMIT;');
    await persistSnapshot(db);
    return { state: readDatabaseState() };
  } catch (err) {
    db.run('ROLLBACK;');
    return {
      state: readDatabaseState(),
      error: err instanceof Error ? err.message : 'Erro ao abrir turno de caixa.',
    };
  }
}

export async function closeCashSessionInDb(params: {
  sessionId: string;
  countedAmount: number;
  actor?: { userId: string; userName: string };
}): Promise<{
  state: DatabaseState;
  closedSession?: CashSession;
  error?: string;
}> {
  const db = getDbOrThrow();
  const counted = Math.max(0, Number(params.countedAmount) || 0);
  const closedAt = new Date().toISOString();

  db.run('BEGIN TRANSACTION;');
  try {
    const stmt = db.prepare(
      "SELECT id, operator_name, opened_at, opening_amount FROM cash_sessions WHERE id = ? AND status = 'open'"
    );
    stmt.bind([params.sessionId]);
    if (!stmt.step()) {
      stmt.free();
      db.run('ROLLBACK;');
      return {
        state: readDatabaseState(),
        error: 'Turno de caixa não encontrado ou já encerrado.',
      };
    }

    const row = stmt.getAsObject() as Record<string, unknown>;
    stmt.free();

    const openingAmount = Number(row.opening_amount ?? 0);
    const cashSumRes = db.exec(
      "SELECT COALESCE(SUM(price_paid), 0) FROM tickets WHERE cash_session_id = ? AND payment_method = 'Dinheiro'",
      [params.sessionId]
    );
    const cashSales = Number(cashSumRes[0]?.values[0]?.[0] ?? 0);
    const expectedAmount = Math.round((openingAmount + cashSales) * 100) / 100;
    const difference = Math.round((counted - expectedAmount) * 100) / 100;

    db.run(
      `UPDATE cash_sessions
       SET closed_at = ?, expected_amount = ?, counted_amount = ?, difference = ?, status = 'closed'
       WHERE id = ?`,
      [closedAt, expectedAmount, counted, difference, params.sessionId]
    );

    if (params.actor) {
      appendAuditRow(db, {
        userId: params.actor.userId,
        userName: params.actor.userName,
        action: 'CASH_SESSION_CLOSED',
        details: `Caixa encerrado. Esperado: R$ ${expectedAmount.toFixed(
          2
        )} | Contado: R$ ${counted.toFixed(2)} | Diferença: R$ ${difference.toFixed(
          2
        )}.`,
      });
    }

    db.run('COMMIT;');
    await persistSnapshot(db);

    const nextState = readDatabaseState();
    const closedSession = nextState.cashSessions.find(
      (s) => s.id === params.sessionId
    );
    return { state: nextState, closedSession };
  } catch (err) {
    db.run('ROLLBACK;');
    return {
      state: readDatabaseState(),
      error:
        err instanceof Error ? err.message : 'Erro ao fechar turno de caixa.',
    };
  }
}

export async function validateTicketInDb(
  rawInput: string,
  actor?: { userId: string; userName: string }
): Promise<{
  state: DatabaseState;
  result: ValidationResult;
}> {
  const db = getDbOrThrow();
  const hmacKey = await ensureHmacKey(db);
  const { code, signature } = parseSignedQrInput(rawInput);
  const validatedAt = new Date().toISOString();

  if (!code) {
    return {
      state: readDatabaseState(),
      result: {
        status: 'invalid',
        message: 'Código vazio. Leia ou informe o QR Code assinado.',
        validatedAt,
      },
    };
  }

  // Rejeição matemática imediata caso não possua assinatura ou assinatura malformada
  if (!signature || !/^[0-9A-F]{16}$/.test(signature)) {
    const message = 'Assinatura inválida ou ingresso adulterado';
    db.run('BEGIN TRANSACTION;');
    try {
      db.run(
        `INSERT INTO validation_logs (id, code_attempted, ticket_id, status, message, validated_at)
         VALUES (?, ?, NULL, 'invalid', ?, ?)`,
        [generateUniqueId(), sanitizeText(rawInput, 80), message, validatedAt]
      );
      if (actor) {
        appendAuditRow(db, {
          userId: actor.userId,
          userName: actor.userName,
          action: 'GATE_INVALID_SIGNATURE',
          details: `Leitura rejeitada antes da consulta: "${sanitizeText(
            rawInput,
            80
          )}" (assinatura ausente ou malformada).`,
        });
      }
      db.run('COMMIT;');
      await persistSnapshot(db);
    } catch {
      db.run('ROLLBACK;');
    }

    return {
      state: readDatabaseState(),
      result: {
        status: 'invalid',
        message,
        validatedAt,
      },
    };
  }

  db.run('BEGIN TRANSACTION;');
  try {
    const stmt = db.prepare(`
      SELECT id, code, signature, event_id, event_name, event_date, event_time, event_venue,
             buyer_name, buyer_email, buyer_user_id, payment_method, price_paid, seat_id, seat_label,
             batch_id, batch_name, ticket_type, coupon_code, discount_amount,
             cash_session_id, issued_at, used, used_at
      FROM tickets
      WHERE UPPER(code) = ?
    `);
    stmt.bind([code]);

    if (!stmt.step()) {
      stmt.free();
      const message = 'Assinatura inválida ou ingresso adulterado';
      db.run(
        `INSERT INTO validation_logs (id, code_attempted, ticket_id, status, message, validated_at)
         VALUES (?, ?, NULL, 'invalid', ?, ?)`,
        [generateUniqueId(), `${code}.${signature}`, message, validatedAt]
      );
      if (actor) {
        appendAuditRow(db, {
          userId: actor.userId,
          userName: actor.userName,
          action: 'GATE_INVALID_SIGNATURE',
          details: `Código "${code}" não reconhecido com assinatura ${signature}.`,
        });
      }
      db.run('COMMIT;');
      await persistSnapshot(db);
      return {
        state: readDatabaseState(),
        result: {
          status: 'invalid',
          message,
          validatedAt,
        },
      };
    }

    const row = stmt.getAsObject() as Record<string, unknown>;
    stmt.free();

    const ticket: Ticket = {
      id: String(row.id),
      code: String(row.code),
      signature: String(row.signature ?? ''),
      eventId: String(row.event_id),
      eventName: String(row.event_name),
      eventDate: String(row.event_date ?? ''),
      eventTime: String(row.event_time ?? ''),
      eventVenue: String(row.event_venue ?? ''),
      buyerName: String(row.buyer_name),
      buyerEmail: row.buyer_email ? String(row.buyer_email) : null,
      buyerUserId: row.buyer_user_id ? String(row.buyer_user_id) : null,
      paymentMethod: String(row.payment_method) as PaymentMethod,
      price: Number(row.price_paid ?? 0),
      seatId: row.seat_id ? String(row.seat_id) : null,
      seatLabel: row.seat_label ? String(row.seat_label) : null,
      batchId: row.batch_id ? String(row.batch_id) : null,
      batchName: row.batch_name ? String(row.batch_name) : null,
      ticketType: (row.ticket_type
        ? String(row.ticket_type)
        : 'Inteira') as TicketType,
      couponCode: row.coupon_code ? String(row.coupon_code) : null,
      discountAmount: Number(row.discount_amount ?? 0),
      cashSessionId: row.cash_session_id ? String(row.cash_session_id) : null,
      issuedAt: String(row.issued_at),
      used: Number(row.used) === 1,
      usedAt: row.used_at ? String(row.used_at) : null,
    };

    // Verificação criptográfica HMAC-SHA256 sobre payload canônico (code|eventId|issuedAt)
    const isAuthentic = await verifyTicketSignature(
      hmacKey,
      ticket.code,
      ticket.eventId,
      ticket.issuedAt,
      signature
    );

    if (!isAuthentic) {
      const message = 'Assinatura inválida ou ingresso adulterado';
      db.run(
        `INSERT INTO validation_logs (id, code_attempted, ticket_id, status, message, validated_at)
         VALUES (?, ?, NULL, 'invalid', ?, ?)`,
        [generateUniqueId(), `${code}.${signature}`, message, validatedAt]
      );
      if (actor) {
        appendAuditRow(db, {
          userId: actor.userId,
          userName: actor.userName,
          action: 'GATE_INVALID_SIGNATURE',
          details: `Assinatura adulterada detectada para o código ${code}.`,
        });
      }
      db.run('COMMIT;');
      await persistSnapshot(db);
      return {
        state: readDatabaseState(),
        result: {
          status: 'invalid',
          message,
          validatedAt,
        },
      };
    }

    if (ticket.used) {
      const usedTimeLabel = ticket.usedAt
        ? formatTimeOnlyBR(ticket.usedAt)
        : 'horário não registrado';
      const message = `Ingresso já utilizado em ${usedTimeLabel}`;

      db.run(
        `INSERT INTO validation_logs (id, code_attempted, ticket_id, status, message, validated_at)
         VALUES (?, ?, ?, 'already_used', ?, ?)`,
        [generateUniqueId(), ticket.code, ticket.id, message, validatedAt]
      );

      db.run('COMMIT;');
      await persistSnapshot(db);

      return {
        state: readDatabaseState(),
        result: {
          status: 'already_used',
          message,
          ticket,
          validatedAt,
        },
      };
    }

    db.run('UPDATE tickets SET used = 1, used_at = ? WHERE id = ? AND used = 0', [
      validatedAt,
      ticket.id,
    ]);

    const message = 'Entrada liberada';
    db.run(
      `INSERT INTO validation_logs (id, code_attempted, ticket_id, status, message, validated_at)
       VALUES (?, ?, ?, 'valid', ?, ?)`,
      [generateUniqueId(), ticket.code, ticket.id, message, validatedAt]
    );

    db.run('COMMIT;');
    await persistSnapshot(db);

    return {
      state: readDatabaseState(),
      result: {
        status: 'valid',
        message,
        ticket: {
          ...ticket,
          used: true,
          usedAt: validatedAt,
        },
        validatedAt,
      },
    };
  } catch (err) {
    db.run('ROLLBACK;');
    return {
      state: readDatabaseState(),
      result: {
        status: 'invalid',
        message:
          err instanceof Error
            ? err.message
            : 'Erro ao validar ingresso no SQLite.',
        validatedAt,
      },
    };
  }
}

export async function exportSqliteBinary(actor?: {
  userId: string;
  userName: string;
}): Promise<Uint8Array> {
  const db = getDbOrThrow();
  if (actor) {
    appendAuditRow(db, {
      userId: actor.userId,
      userName: actor.userName,
      action: 'DB_EXPORTED',
      details: `Backup binário .sqlite exportado (checksum ${currentChecksumHex.slice(
        0,
        12
      )}...).`,
    });
    await persistSnapshot(db);
  }
  return db.export();
}

export async function importSqliteBinary(
  bytes: Uint8Array,
  actor?: { userId: string; userName: string }
): Promise<DatabaseState> {
  const SQL = await getSqlJs();
  const importedChecksum = await computeSha256Hex(bytes);
  const importedDb = new SQL.Database(bytes);

  try {
    const tablesRes = importedDb.exec(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('events', 'tickets');"
    );
    const names = new Set<string>(
      (tablesRes[0]?.values ?? []).map((v) => String(v[0]))
    );
    if (!names.has('events') || !names.has('tickets')) {
      throw new Error(
        'O arquivo .sqlite não contém as tabelas esperadas (events, tickets).'
      );
    }

    createSchema(importedDb);
    hmacKeyCache = null;
    await ensureHmacKey(importedDb);

    if (actor) {
      appendAuditRow(importedDb, {
        userId: actor.userId,
        userName: actor.userName,
        action: 'DB_IMPORTED',
        details: `Banco .sqlite importado (SHA-256 original: ${importedChecksum.slice(
          0,
          16
        )}...).`,
      });
    }

    dbInstance?.close();
    dbInstance = importedDb;
    await persistSnapshot(importedDb, 'imported');
    return readDatabaseState();
  } catch (err) {
    importedDb.close();
    throw err;
  }
}

export async function resetSqliteDatabase(actor?: {
  userId: string;
  userName: string;
}): Promise<DatabaseState> {
  const SQL = await getSqlJs();
  dbInstance?.close();
  hmacKeyCache = null;
  const freshDb = new SQL.Database();
  createSchema(freshDb);
  const key = await ensureHmacKey(freshDb);
  await seedDemoEventsOnly(freshDb, key);
  if (actor) {
    appendAuditRow(freshDb, {
      userId: actor.userId,
      userName: actor.userName,
      action: 'DB_RESET',
      details: 'Banco de dados SQLite reiniciado para os registros iniciais.',
    });
  }
  await persistSnapshot(freshDb, 'verified');
  dbInstance = freshDb;
  return readDatabaseState();
}

export function exportStateAsJson(): string {
  const state = readDatabaseState();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 3,
      checksumSha256: state.checksumHex,
      events: state.events,
      tickets: state.tickets,
      seats: state.seats,
      batches: state.batches,
      coupons: state.coupons,
      cashSessions: state.cashSessions,
      validationLogs: state.validationLogs,
      auditLogs: state.auditLogs,
    },
    null,
    2
  );
}

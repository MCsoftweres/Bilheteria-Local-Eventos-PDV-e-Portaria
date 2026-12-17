import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import {
  EventItem,
  EventLocation,
  EventPageConfig,
  EventTheme,
  PaymentMethod,
  Ticket,
  ValidationLog,
  ValidationResult,
  ValidationStatus,
} from '../types/ticket';
import {
  formatTimeOnlyBR,
  generateTicketCode,
  generateUniqueId,
  normalizeTicketCode,
} from '../utils/codeAndQr';

const SQLITE_STORAGE_KEY = 'bilheteria_sqlite_db_v1';

export interface DatabaseState {
  events: EventItem[];
  tickets: Ticket[];
  validationLogs: ValidationLog[];
}

let sqlJsPromise: Promise<SqlJsStatic> | null = null;
let dbInstance: Database | null = null;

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

function persistSnapshot(db: Database): void {
  const binary = db.export();
  const encoded = uint8ToBase64(binary);
  localStorage.setItem(SQLITE_STORAGE_KEY, encoded);
}

function createSchema(db: Database): void {
  db.run('PRAGMA foreign_keys = ON;');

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
    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      event_id TEXT NOT NULL,
      event_name TEXT NOT NULL,
      event_date TEXT NOT NULL DEFAULT '',
      event_time TEXT NOT NULL DEFAULT '',
      event_venue TEXT NOT NULL DEFAULT '',
      buyer_name TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      price_paid REAL NOT NULL,
      issued_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      used_at TEXT,
      FOREIGN KEY (event_id) REFERENCES events(id)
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

  db.run('CREATE INDEX IF NOT EXISTS idx_tickets_code ON tickets(code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_tickets_event_id ON tickets(event_id);');
  db.run(
    'CREATE INDEX IF NOT EXISTS idx_validation_logs_validated_at ON validation_logs(validated_at DESC);'
  );
}

function seedDemoRecords(db: Database): void {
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
      `INSERT INTO events (
        id, title, subtitle, event_date, event_time, venue, location_json,
        price, stock_total, stock_remaining, rules, theme_json, page_config_json,
        archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        'evt-cinema-mostra-02',
        'Mostra Cinema Independente — Sessão Única',
        'Exibição em 35mm comentada seguida de debate com a equipe técnica.',
        dateTwo,
        '19:00',
        'Cine Teatro Municipal — Praça da Matriz, 88',
        JSON.stringify({
          lat: -23.545322,
          lng: -46.638641,
          reference: 'Entrada principal pela praça',
        }),
        25,
        80,
        80,
        'Portas abrem 30 min antes. Lugares por ordem de chegada. Sem reentrada.',
        JSON.stringify({
          accentColor: '#161615',
          backgroundColor: '#FFFFFF',
          coverStyle: 'minimal',
          layout: 'classic',
          ctaText: 'Retirar entrada',
        } satisfies EventTheme),
        JSON.stringify({
          showAddress: true,
          showRemainingStock: true,
          showRules: true,
          showSoldCount: false,
          showMap: true,
        } satisfies EventPageConfig),
        isoNow,
        isoNow,
      ]
    );

    db.run(
      `INSERT INTO tickets (
        id, code, event_id, event_name, event_date, event_time, event_venue,
        buyer_name, payment_method, price_paid, issued_at, used, used_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'tkt-demo-001',
        'TKT-8F4K2M',
        'evt-session-jazz-01',
        'Noite de Jazz & Vinil — Edição Centro',
        dateOne,
        '20:30',
        'Galpão 14 — Rua da Assembleia, 240, Centro',
        'Mariana Costa',
        'Pix',
        45,
        isoNow,
        0,
        null,
      ]
    );

    db.run(
      `INSERT INTO tickets (
        id, code, event_id, event_name, event_date, event_time, event_venue,
        buyer_name, payment_method, price_paid, issued_at, used, used_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'tkt-demo-002',
        'TKT-3N9P7X',
        'evt-session-jazz-01',
        'Noite de Jazz & Vinil — Edição Centro',
        dateOne,
        '20:30',
        'Galpão 14 — Rua da Assembleia, 240, Centro',
        'Balcão',
        'Dinheiro',
        45,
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
    persistSnapshot(db);
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export async function initDatabase(): Promise<Database> {
  if (dbInstance) return dbInstance;

  const SQL = await getSqlJs();
  const saved = localStorage.getItem(SQLITE_STORAGE_KEY);

  let db: Database;
  if (saved) {
    try {
      const bytes = base64ToUint8(saved);
      db = new SQL.Database(bytes);
      createSchema(db);
    } catch {
      db = new SQL.Database();
      createSchema(db);
      seedDemoRecords(db);
    }
  } else {
    db = new SQL.Database();
    createSchema(db);
    seedDemoRecords(db);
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
    SELECT id, code, event_id, event_name, event_date, event_time, event_venue,
           buyer_name, payment_method, price_paid, issued_at, used, used_at
    FROM tickets
    ORDER BY issued_at DESC
  `);

  const tickets: Ticket[] = [];
  while (ticketsStmt.step()) {
    const row = ticketsStmt.getAsObject() as Record<string, unknown>;
    tickets.push({
      id: String(row.id),
      code: String(row.code),
      eventId: String(row.event_id),
      eventName: String(row.event_name),
      eventDate: String(row.event_date ?? ''),
      eventTime: String(row.event_time ?? ''),
      eventVenue: String(row.event_venue ?? ''),
      buyerName: String(row.buyer_name),
      paymentMethod: String(row.payment_method) as PaymentMethod,
      price: Number(row.price_paid ?? 0),
      issuedAt: String(row.issued_at),
      used: Number(row.used) === 1,
      usedAt: row.used_at ? String(row.used_at) : null,
    });
  }
  ticketsStmt.free();

  const logsStmt = db.prepare(`
    SELECT l.id, l.code_attempted, l.ticket_id, l.status, l.message, l.validated_at,
           t.event_name, t.buyer_name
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
      validatedAt: String(row.validated_at),
    });
  }
  logsStmt.free();

  return { events, tickets, validationLogs };
}

export function upsertEventInDb(
  eventInput: Omit<EventItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): { state: DatabaseState; savedEventId: string } {
  const db = getDbOrThrow();
  const now = new Date().toISOString();

  db.run('BEGIN TRANSACTION;');
  try {
    let savedEventId = eventInput.id ?? generateUniqueId();

    if (eventInput.id) {
      const checkStmt = db.prepare(
        'SELECT id, created_at FROM events WHERE id = ?'
      );
      checkStmt.bind([eventInput.id]);
      const exists = checkStmt.step();
      checkStmt.free();

      if (exists) {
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
            eventInput.title,
            eventInput.subtitle,
            eventInput.date,
            eventInput.time,
            eventInput.venue,
            eventInput.location ? JSON.stringify(eventInput.location) : null,
            eventInput.price,
            eventInput.initialStock,
            remaining,
            eventInput.rules,
            JSON.stringify(eventInput.theme),
            JSON.stringify(eventInput.pageConfig),
            now,
            eventInput.id,
          ]
        );
        db.run('COMMIT;');
        persistSnapshot(db);
        return { state: readDatabaseState(), savedEventId };
      }
    }

    db.run(
      `INSERT INTO events (
        id, title, subtitle, event_date, event_time, venue, location_json,
        price, stock_total, stock_remaining, rules, theme_json, page_config_json,
        archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        savedEventId,
        eventInput.title,
        eventInput.subtitle,
        eventInput.date,
        eventInput.time,
        eventInput.venue,
        eventInput.location ? JSON.stringify(eventInput.location) : null,
        eventInput.price,
        eventInput.initialStock,
        eventInput.initialStock,
        eventInput.rules,
        JSON.stringify(eventInput.theme),
        JSON.stringify(eventInput.pageConfig),
        now,
        now,
      ]
    );

    db.run('COMMIT;');
    persistSnapshot(db);
    return { state: readDatabaseState(), savedEventId };
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function deleteEventInDb(eventId: string): DatabaseState {
  const db = getDbOrThrow();
  const now = new Date().toISOString();

  db.run('BEGIN TRANSACTION;');
  try {
    const soldRes = db.exec('SELECT COUNT(*) FROM tickets WHERE event_id = ?', [
      eventId,
    ]);
    const soldCount = Number(soldRes[0]?.values[0]?.[0] ?? 0);

    if (soldCount > 0) {
      // Preserva a linha do evento para integridade da chave estrangeira e histórico de ingressos
      db.run('UPDATE events SET archived = 1, updated_at = ? WHERE id = ?', [
        now,
        eventId,
      ]);
    } else {
      db.run('DELETE FROM events WHERE id = ?', [eventId]);
    }

    db.run('COMMIT;');
    persistSnapshot(db);
    return readDatabaseState();
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function issueTicketsInDb(params: {
  eventId: string;
  quantity: number;
  buyerName: string;
  paymentMethod: PaymentMethod;
  defaultBuyerFallback?: string;
}): { state: DatabaseState; issuedTickets: Ticket[]; error?: string } {
  const db = getDbOrThrow();
  const qty = Math.floor(params.quantity);

  if (qty < 1) {
    return {
      state: readDatabaseState(),
      issuedTickets: [],
      error: 'Informe uma quantidade válida (mínimo 1 ingresso).',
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

    // Carrega códigos existentes para evitar qualquer colisão antes do INSERT UNIQUE
    const existingCodes = new Set<string>();
    const codeStmt = db.prepare('SELECT code FROM tickets');
    while (codeStmt.step()) {
      const r = codeStmt.getAsObject() as { code?: string };
      if (r.code) existingCodes.add(r.code);
    }
    codeStmt.free();

    const cleanBuyer =
      params.buyerName.trim() || params.defaultBuyerFallback || 'Balcão';
    const issuedAt = new Date().toISOString();
    const unitPrice = Number(row.price ?? 0);
    const eventTitle = String(row.title);
    const eventDate = String(row.event_date ?? '');
    const eventTime = String(row.event_time ?? '');
    const eventVenue = String(row.venue ?? '');

    const issuedTickets: Ticket[] = [];

    for (let i = 0; i < qty; i++) {
      const code = generateTicketCode(existingCodes);
      existingCodes.add(code);
      const ticketId = generateUniqueId();

      db.run(
        `INSERT INTO tickets (
          id, code, event_id, event_name, event_date, event_time, event_venue,
          buyer_name, payment_method, price_paid, issued_at, used, used_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL)`,
        [
          ticketId,
          code,
          params.eventId,
          eventTitle,
          eventDate,
          eventTime,
          eventVenue,
          cleanBuyer,
          params.paymentMethod,
          unitPrice,
          issuedAt,
        ]
      );

      issuedTickets.push({
        id: ticketId,
        code,
        eventId: params.eventId,
        eventName: eventTitle,
        eventDate,
        eventTime,
        eventVenue,
        price: unitPrice,
        paymentMethod: params.paymentMethod,
        buyerName: cleanBuyer,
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

    db.run('COMMIT;');
    persistSnapshot(db);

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

export function validateTicketInDb(rawInput: string): {
  state: DatabaseState;
  result: ValidationResult;
} {
  const db = getDbOrThrow();
  const code = normalizeTicketCode(rawInput);
  const validatedAt = new Date().toISOString();

  if (!code) {
    return {
      state: readDatabaseState(),
      result: {
        status: 'invalid',
        message: 'Código vazio. Digite ou leia um QR Code válido.',
        validatedAt,
      },
    };
  }

  db.run('BEGIN TRANSACTION;');
  try {
    const stmt = db.prepare(`
      SELECT id, code, event_id, event_name, event_date, event_time, event_venue,
             buyer_name, payment_method, price_paid, issued_at, used, used_at
      FROM tickets
      WHERE UPPER(code) = ?
    `);
    stmt.bind([code]);

    if (!stmt.step()) {
      stmt.free();
      const message = 'Código não encontrado';
      db.run(
        `INSERT INTO validation_logs (id, code_attempted, ticket_id, status, message, validated_at)
         VALUES (?, ?, NULL, 'invalid', ?, ?)`,
        [generateUniqueId(), code, message, validatedAt]
      );
      db.run('COMMIT;');
      persistSnapshot(db);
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
      eventId: String(row.event_id),
      eventName: String(row.event_name),
      eventDate: String(row.event_date ?? ''),
      eventTime: String(row.event_time ?? ''),
      eventVenue: String(row.event_venue ?? ''),
      buyerName: String(row.buyer_name),
      paymentMethod: String(row.payment_method) as PaymentMethod,
      price: Number(row.price_paid ?? 0),
      issuedAt: String(row.issued_at),
      used: Number(row.used) === 1,
      usedAt: row.used_at ? String(row.used_at) : null,
    };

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
      persistSnapshot(db);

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
    persistSnapshot(db);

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

export function exportSqliteBinary(): Uint8Array {
  const db = getDbOrThrow();
  return db.export();
}

export async function importSqliteBinary(bytes: Uint8Array): Promise<DatabaseState> {
  const SQL = await getSqlJs();
  const importedDb = new SQL.Database(bytes);

  try {
    // Valida presença das tabelas principais
    const tablesRes = importedDb.exec(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('events', 'tickets', 'validation_logs');"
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
    dbInstance?.close();
    dbInstance = importedDb;
    persistSnapshot(importedDb);
    return readDatabaseState();
  } catch (err) {
    importedDb.close();
    throw err;
  }
}

export async function resetSqliteDatabase(): Promise<DatabaseState> {
  const SQL = await getSqlJs();
  dbInstance?.close();
  const freshDb = new SQL.Database();
  createSchema(freshDb);
  seedDemoRecords(freshDb);
  dbInstance = freshDb;
  return readDatabaseState();
}

export function exportStateAsJson(): string {
  const state = readDatabaseState();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 1,
      events: state.events,
      tickets: state.tickets,
      validationLogs: state.validationLogs,
    },
    null,
    2
  );
}

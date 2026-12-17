import {
  EventItem,
  PaymentMethod,
  Ticket,
  ValidationLog,
  ValidationResult,
} from '../types/ticket';
import {
  formatTimeOnlyBR,
  generateTicketCode,
  generateUniqueId,
  normalizeTicketCode,
} from '../utils/codeAndQr';

const STORAGE_KEYS = {
  events: 'bilheteria_events_v1',
  tickets: 'bilheteria_tickets_v1',
  logs: 'bilheteria_validation_logs_v1',
} as const;

export interface StoreSnapshot {
  events: EventItem[];
  tickets: Ticket[];
  validationLogs: ValidationLog[];
}

function getDefaultDemoData(): StoreSnapshot {
  const now = new Date();
  const isoNow = now.toISOString();

  const nextFriday = new Date(now);
  nextFriday.setDate(now.getDate() + 5);
  const dateOne = nextFriday.toISOString().slice(0, 10);

  const nextSaturday = new Date(now);
  nextSaturday.setDate(now.getDate() + 12);
  const dateTwo = nextSaturday.toISOString().slice(0, 10);

  const events: EventItem[] = [
    {
      id: 'evt-session-jazz-01',
      title: 'Noite de Jazz & Vinil — Edição Centro',
      subtitle: 'Quarteto instrumental ao vivo com discotecagem em vinil na abertura da casa.',
      date: dateOne,
      time: '20:30',
      venue: 'Galpão 14 — Rua da Assembleia, 240, Centro',
      location: {
        lat: -22.905639,
        lng: -43.176389,
        reference: 'Próximo ao metrô Carioca, acesso pela portaria lateral',
      },
      price: 45,
      initialStock: 120,
      rules: 'Classificação 18 anos. Apresentar documento com foto e QR Code na portaria.',
      theme: {
        accentColor: '#1F5C43',
        backgroundColor: '#F6F5F0',
        coverStyle: 'solid',
        layout: 'two-column',
        ctaText: 'Garantir ingresso',
      },
      pageConfig: {
        showAddress: true,
        showRemainingStock: true,
        showRules: true,
        showSoldCount: true,
        showMap: true,
      },
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'evt-cinema-mostra-02',
      title: 'Mostra Cinema Independente — Sessão Única',
      subtitle: 'Exibição em 35mm comentada seguida de debate com a equipe técnica.',
      date: dateTwo,
      time: '19:00',
      venue: 'Cine Teatro Municipal — Praça da Matriz, 88',
      location: {
        lat: -23.545322,
        lng: -46.638641,
        reference: 'Entrada principal pela praça',
      },
      price: 25,
      initialStock: 80,
      rules: 'Portas abrem 30 min antes. Lugares por ordem de chegada. Sem reentrada.',
      theme: {
        accentColor: '#161615',
        backgroundColor: '#FFFFFF',
        coverStyle: 'minimal',
        layout: 'classic',
        ctaText: 'Retirar entrada',
      },
      pageConfig: {
        showAddress: true,
        showRemainingStock: true,
        showRules: true,
        showSoldCount: false,
        showMap: true,
      },
      createdAt: isoNow,
      updatedAt: isoNow,
    },
  ];

  const tickets: Ticket[] = [
    {
      id: 'tkt-demo-001',
      code: 'TKT-8F4K2M',
      eventId: 'evt-session-jazz-01',
      eventName: 'Noite de Jazz & Vinil — Edição Centro',
      eventDate: dateOne,
      eventTime: '20:30',
      eventVenue: 'Galpão 14 — Rua da Assembleia, 240, Centro',
      price: 45,
      paymentMethod: 'Pix',
      buyerName: 'Mariana Costa',
      issuedAt: isoNow,
      used: false,
      usedAt: null,
    },
    {
      id: 'tkt-demo-002',
      code: 'TKT-3N9P7X',
      eventId: 'evt-session-jazz-01',
      eventName: 'Noite de Jazz & Vinil — Edição Centro',
      eventDate: dateOne,
      eventTime: '20:30',
      eventVenue: 'Galpão 14 — Rua da Assembleia, 240, Centro',
      price: 45,
      paymentMethod: 'Dinheiro',
      buyerName: 'Balcão',
      issuedAt: isoNow,
      used: true,
      usedAt: isoNow,
    },
  ];

  const validationLogs: ValidationLog[] = [
    {
      id: 'log-demo-001',
      code: 'TKT-3N9P7X',
      status: 'valid',
      message: 'Entrada liberada',
      ticketId: 'tkt-demo-002',
      eventName: 'Noite de Jazz & Vinil — Edição Centro',
      buyerName: 'Balcão',
      validatedAt: isoNow,
    },
  ];

  return { events, tickets, validationLogs };
}

function safeReadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export function loadStore(): StoreSnapshot {
  const hasEvents = localStorage.getItem(STORAGE_KEYS.events) !== null;
  const hasTickets = localStorage.getItem(STORAGE_KEYS.tickets) !== null;

  if (!hasEvents && !hasTickets) {
    const demo = getDefaultDemoData();
    saveStore(demo);
    return demo;
  }

  const events = safeReadJson<EventItem[]>(STORAGE_KEYS.events) ?? [];
  const tickets = safeReadJson<Ticket[]>(STORAGE_KEYS.tickets) ?? [];
  const validationLogs = safeReadJson<ValidationLog[]>(STORAGE_KEYS.logs) ?? [];

  return { events, tickets, validationLogs };
}

export function saveStore(snapshot: StoreSnapshot): void {
  safeWriteJson(STORAGE_KEYS.events, snapshot.events);
  safeWriteJson(STORAGE_KEYS.tickets, snapshot.tickets);
  safeWriteJson(STORAGE_KEYS.logs, snapshot.validationLogs);
}

export function getEventSalesStats(
  eventId: string,
  initialStock: number,
  tickets: Ticket[]
): { soldCount: number; usedCount: number; remainingStock: number; revenue: number } {
  const eventTickets = tickets.filter((t) => t.eventId === eventId);
  const soldCount = eventTickets.length;
  const usedCount = eventTickets.filter((t) => t.used).length;
  const remainingStock = Math.max(0, initialStock - soldCount);
  const revenue = eventTickets.reduce((acc, t) => acc + t.price, 0);
  return { soldCount, usedCount, remainingStock, revenue };
}

export function upsertEvent(
  snapshot: StoreSnapshot,
  eventInput: Omit<EventItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): { snapshot: StoreSnapshot; savedEvent: EventItem } {
  const now = new Date().toISOString();
  const existing = eventInput.id
    ? snapshot.events.find((e) => e.id === eventInput.id)
    : undefined;

  const savedEvent: EventItem = existing
    ? {
        ...eventInput,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: now,
      }
    : {
        ...eventInput,
        id: generateUniqueId(),
        createdAt: now,
        updatedAt: now,
      };

  const nextEvents = existing
    ? snapshot.events.map((e) => (e.id === savedEvent.id ? savedEvent : e))
    : [savedEvent, ...snapshot.events];

  const nextSnapshot: StoreSnapshot = {
    ...snapshot,
    events: nextEvents,
  };
  saveStore(nextSnapshot);
  return { snapshot: nextSnapshot, savedEvent };
}

export function deleteEventKeepingTickets(
  snapshot: StoreSnapshot,
  eventId: string
): StoreSnapshot {
  // Remove apenas o evento da lista ativa; ingressos emitidos permanecem íntegros para auditoria e portaria.
  const nextSnapshot: StoreSnapshot = {
    ...snapshot,
    events: snapshot.events.filter((e) => e.id !== eventId),
  };
  saveStore(nextSnapshot);
  return nextSnapshot;
}

export interface IssueTicketsParams {
  eventId: string;
  quantity: number;
  buyerName: string;
  paymentMethod: PaymentMethod;
  defaultBuyerFallback?: string;
}

export function issueTickets(
  snapshot: StoreSnapshot,
  params: IssueTicketsParams
): { snapshot: StoreSnapshot; issuedTickets: Ticket[]; error?: string } {
  const event = snapshot.events.find((e) => e.id === params.eventId);
  if (!event) {
    return {
      snapshot,
      issuedTickets: [],
      error: 'Evento não encontrado.',
    };
  }

  const qty = Math.floor(params.quantity);
  if (qty < 1) {
    return {
      snapshot,
      issuedTickets: [],
      error: 'Informe uma quantidade válida (mínimo 1 ingresso).',
    };
  }

  const { remainingStock } = getEventSalesStats(
    event.id,
    event.initialStock,
    snapshot.tickets
  );

  if (qty > remainingStock) {
    return {
      snapshot,
      issuedTickets: [],
      error:
        remainingStock === 0
          ? 'Ingressos esgotados para este evento.'
          : `Estoque insuficiente. Restam apenas ${remainingStock} ingresso(s).`,
    };
  }

  const existingCodes = new Set(snapshot.tickets.map((t) => t.code));
  const cleanBuyer =
    params.buyerName.trim() || params.defaultBuyerFallback || 'Balcão';
  const issuedAt = new Date().toISOString();

  const issuedTickets: Ticket[] = [];
  for (let i = 0; i < qty; i++) {
    const code = generateTicketCode(existingCodes);
    existingCodes.add(code);
    issuedTickets.push({
      id: generateUniqueId(),
      code,
      eventId: event.id,
      eventName: event.title,
      eventDate: event.date,
      eventTime: event.time,
      eventVenue: event.venue,
      price: event.price,
      paymentMethod: params.paymentMethod,
      buyerName: cleanBuyer,
      issuedAt,
      used: false,
      usedAt: null,
    });
  }

  const nextSnapshot: StoreSnapshot = {
    ...snapshot,
    tickets: [...issuedTickets, ...snapshot.tickets],
  };
  saveStore(nextSnapshot);

  return { snapshot: nextSnapshot, issuedTickets };
}

export function validateTicketCode(
  snapshot: StoreSnapshot,
  rawInput: string
): { snapshot: StoreSnapshot; result: ValidationResult } {
  const code = normalizeTicketCode(rawInput);
  const validatedAt = new Date().toISOString();

  if (!code) {
    return {
      snapshot,
      result: {
        status: 'invalid',
        message: 'Código vazio. Digite ou leia um QR Code válido.',
        validatedAt,
      },
    };
  }

  const targetTicket = snapshot.tickets.find((t) => t.code.toUpperCase() === code);

  if (!targetTicket) {
    const log: ValidationLog = {
      id: generateUniqueId(),
      code,
      status: 'invalid',
      message: 'Código não encontrado',
      validatedAt,
    };
    const nextSnapshot: StoreSnapshot = {
      ...snapshot,
      validationLogs: [log, ...snapshot.validationLogs].slice(0, 200),
    };
    saveStore(nextSnapshot);
    return {
      snapshot: nextSnapshot,
      result: {
        status: 'invalid',
        message: 'Código não encontrado',
        validatedAt,
      },
    };
  }

  if (targetTicket.used) {
    const usedTimeLabel = targetTicket.usedAt
      ? formatTimeOnlyBR(targetTicket.usedAt)
      : 'horário não registrado';
    const message = `Ingresso já utilizado em ${usedTimeLabel}`;
    const log: ValidationLog = {
      id: generateUniqueId(),
      code: targetTicket.code,
      status: 'already_used',
      message,
      ticketId: targetTicket.id,
      eventName: targetTicket.eventName,
      buyerName: targetTicket.buyerName,
      validatedAt,
    };
    const nextSnapshot: StoreSnapshot = {
      ...snapshot,
      validationLogs: [log, ...snapshot.validationLogs].slice(0, 200),
    };
    saveStore(nextSnapshot);
    return {
      snapshot: nextSnapshot,
      result: {
        status: 'already_used',
        message,
        ticket: targetTicket,
        validatedAt,
      },
    };
  }

  const updatedTicket: Ticket = {
    ...targetTicket,
    used: true,
    usedAt: validatedAt,
  };

  const log: ValidationLog = {
    id: generateUniqueId(),
    code: updatedTicket.code,
    status: 'valid',
    message: 'Entrada liberada',
    ticketId: updatedTicket.id,
    eventName: updatedTicket.eventName,
    buyerName: updatedTicket.buyerName,
    validatedAt,
  };

  const nextSnapshot: StoreSnapshot = {
    ...snapshot,
    tickets: snapshot.tickets.map((t) =>
      t.id === updatedTicket.id ? updatedTicket : t
    ),
    validationLogs: [log, ...snapshot.validationLogs].slice(0, 200),
  };
  saveStore(nextSnapshot);

  return {
    snapshot: nextSnapshot,
    result: {
      status: 'valid',
      message: 'Entrada liberada',
      ticket: updatedTicket,
      validatedAt,
    },
  };
}

export function exportStoreJson(snapshot: StoreSnapshot): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 1,
      events: snapshot.events,
      tickets: snapshot.tickets,
      validationLogs: snapshot.validationLogs,
    },
    null,
    2
  );
}

export function importStoreJson(rawJson: string): StoreSnapshot {
  const parsed = JSON.parse(rawJson) as Partial<StoreSnapshot>;
  if (
    !parsed ||
    !Array.isArray(parsed.events) ||
    !Array.isArray(parsed.tickets)
  ) {
    throw new Error('Arquivo JSON inválido: estrutura de eventos ou ingressos ausente.');
  }

  const nextSnapshot: StoreSnapshot = {
    events: parsed.events,
    tickets: parsed.tickets,
    validationLogs: Array.isArray(parsed.validationLogs)
      ? parsed.validationLogs
      : [],
  };
  saveStore(nextSnapshot);
  return nextSnapshot;
}

export function resetDemoData(): StoreSnapshot {
  const demo = getDefaultDemoData();
  saveStore(demo);
  return demo;
}

import { Ticket } from '../types/ticket';

export function getEventSalesStats(
  eventId: string,
  initialStock: number,
  tickets: Ticket[]
): {
  soldCount: number;
  usedCount: number;
  remainingStock: number;
  revenue: number;
} {
  const eventTickets = tickets.filter((t) => t.eventId === eventId);
  const soldCount = eventTickets.length;
  const usedCount = eventTickets.filter((t) => t.used).length;
  const remainingStock = Math.max(0, initialStock - soldCount);
  const revenue = eventTickets.reduce((acc, t) => acc + t.price, 0);
  return { soldCount, usedCount, remainingStock, revenue };
}

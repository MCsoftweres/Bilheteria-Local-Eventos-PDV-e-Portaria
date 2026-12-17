export type CoverStyle = 'image' | 'solid' | 'minimal';

export type PublicPageLayout = 'classic' | 'two-column';

export interface EventTheme {
  accentColor: string;
  backgroundColor: string;
  coverStyle: CoverStyle;
  coverImageDataUrl?: string;
  layout: PublicPageLayout;
  ctaText: string;
}

export interface EventLocation {
  lat: number;
  lng: number;
  reference?: string;
}

export interface EventPageConfig {
  showAddress: boolean;
  showRemainingStock: boolean;
  showRules: boolean;
  showSoldCount: boolean;
  showMap?: boolean;
}

export interface EventItem {
  id: string;
  title: string;
  subtitle: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  venue: string;
  location?: EventLocation;
  price: number;
  initialStock: number;
  rules: string;
  theme: EventTheme;
  pageConfig: EventPageConfig;
  createdAt: string;
  updatedAt: string;
}

export type SeatStatus = 'available' | 'reserved' | 'sold' | 'blocked';

export interface SeatItem {
  id: string;
  eventId: string;
  sectorName: string;
  rowLabel: string;
  seatNumber: number;
  label: string; // Ex.: "A-01"
  priceOverride: number | null;
  status: SeatStatus;
  ticketId: string | null;
}

export interface TicketBatch {
  id: string;
  eventId: string;
  name: string;
  price: number;
  stockTotal: number;
  stockRemaining: number;
  isActive: boolean;
}

export type DiscountType = 'percent' | 'fixed';

export interface DiscountCoupon {
  id: string;
  eventId: string;
  code: string; // uppercase UNIQUE
  discountType: DiscountType;
  discountValue: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
}

export type TicketType = 'Inteira' | 'Meia-Entrada' | 'Cortesia';

export type PaymentMethod =
  | 'Dinheiro'
  | 'Pix'
  | 'Débito'
  | 'Crédito'
  | 'Página Pública';

export interface Ticket {
  id: string;
  code: string;
  signature: string;
  eventId: string;
  eventName: string;
  eventDate: string;
  eventTime: string;
  eventVenue: string;
  price: number;
  paymentMethod: PaymentMethod;
  buyerName: string;
  buyerEmail?: string | null;
  buyerUserId?: string | null;
  seatId?: string | null;
  seatLabel?: string | null;
  batchId?: string | null;
  batchName?: string | null;
  ticketType: TicketType;
  couponCode?: string | null;
  discountAmount: number;
  cashSessionId?: string | null;
  issuedAt: string;
  used: boolean;
  usedAt: string | null;
}

export type CashSessionStatus = 'open' | 'closed';

export interface CashSession {
  id: string;
  operatorName: string;
  openedAt: string;
  closedAt: string | null;
  openingAmount: number;
  expectedAmount: number;
  countedAmount: number | null;
  difference: number | null;
  status: CashSessionStatus;
}

export type ValidationStatus = 'valid' | 'already_used' | 'invalid';

export interface ValidationLog {
  id: string;
  code: string;
  status: ValidationStatus;
  message: string;
  ticketId?: string;
  eventName?: string;
  buyerName?: string;
  seatLabel?: string | null;
  batchName?: string | null;
  ticketType?: TicketType | null;
  discountAmount?: number;
  validatedAt: string;
}

export interface ValidationResult {
  status: ValidationStatus;
  message: string;
  ticket?: Ticket;
  validatedAt: string;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  action: string;
  details: string;
  createdAt: string;
}

export type AppTab =
  | 'events'
  | 'builder'
  | 'pos'
  | 'gate'
  | 'sales'
  | 'audit'
  | 'storefront'
  | 'my_tickets';

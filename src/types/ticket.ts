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

export type PaymentMethod =
  | 'Dinheiro'
  | 'Pix'
  | 'Débito'
  | 'Crédito'
  | 'Página Pública';

export interface Ticket {
  id: string;
  code: string;
  eventId: string;
  eventName: string;
  eventDate: string;
  eventTime: string;
  eventVenue: string;
  price: number;
  paymentMethod: PaymentMethod;
  buyerName: string;
  issuedAt: string;
  used: boolean;
  usedAt: string | null;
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
  validatedAt: string;
}

export interface ValidationResult {
  status: ValidationStatus;
  message: string;
  ticket?: Ticket;
  validatedAt: string;
}

export type AppTab = 'events' | 'builder' | 'pos' | 'gate' | 'sales';

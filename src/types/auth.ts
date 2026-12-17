import { AppTab } from './ticket';

export type UserRole = 'organizador' | 'caixa' | 'portaria' | 'cliente';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
  role: UserRole;
  createdAt: string;
}

export interface AuthSession {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  loggedInAt: string;
  lastActivityAt: number;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  organizador: 'Organizador',
  caixa: 'Caixa / PDV',
  portaria: 'Portaria',
  cliente: 'Cliente',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  organizador:
    'Acesso completo: eventos, assentos, lotes, caixa, portaria, vendas e auditoria.',
  caixa: 'Operação de caixa: PDV, mapa de assentos, fechamento de turno e vendas.',
  portaria: 'Operação de entrada: validação de QR Code assinado e histórico.',
  cliente: 'Site do cliente: vitrine de eventos, compra online e Meus Ingressos.',
};

export function getAllowedTabsForRole(role: UserRole): AppTab[] {
  switch (role) {
    case 'organizador':
      return ['events', 'builder', 'pos', 'gate', 'sales', 'audit', 'storefront'];
    case 'caixa':
      return ['events', 'pos', 'sales'];
    case 'portaria':
      return ['gate', 'events'];
    case 'cliente':
      return ['storefront', 'my_tickets'];
  }
}

export function getDefaultTabForRole(role: UserRole): AppTab {
  switch (role) {
    case 'organizador':
      return 'events';
    case 'caixa':
      return 'pos';
    case 'portaria':
      return 'gate';
    case 'cliente':
      return 'storefront';
  }
}

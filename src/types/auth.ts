import { AppTab } from './ticket';

export type UserRole = 'organizador' | 'caixa' | 'portaria';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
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
}

export const ROLE_LABELS: Record<UserRole, string> = {
  organizador: 'Organizador',
  caixa: 'Caixa / PDV',
  portaria: 'Portaria',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  organizador: 'Acesso total: eventos, páginas, estoque, caixa, portaria e vendas.',
  caixa: 'Operação de caixa: emissão de ingressos, cupom térmico e consulta de eventos.',
  portaria: 'Operação de entrada: validação de QR Code/código e histórico de portaria.',
};

export function getAllowedTabsForRole(role: UserRole): AppTab[] {
  switch (role) {
    case 'organizador':
      return ['events', 'builder', 'pos', 'gate', 'sales'];
    case 'caixa':
      return ['events', 'pos', 'sales'];
    case 'portaria':
      return ['gate', 'events'];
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
  }
}

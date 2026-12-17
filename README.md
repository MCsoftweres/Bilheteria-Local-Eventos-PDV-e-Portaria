# Bilheteria Local — Sistema Offline de Eventos, PDV, Vitrine e Portaria

Aplicação web 100% em **TypeScript (React + Vite)** para gestão de eventos, criação de páginas públicas customizáveis, mapa de assentos, lotes, cupons, PDV/caixa com fechamento de turno, vitrine do cliente e validação de ingressos na portaria via QR Code assinado.

Todo o sistema executa localmente no navegador utilizando **SQLite em WebAssembly (`sql.js`)** e **Web Crypto API (`crypto.subtle`)**, sem uso de inteligência artificial para geração de dados e sem dependência de servidores remotos, bancos pagos ou APIs proprietárias.

---

## Funcionalidades Implementadas

### 1. Site do Cliente (Vitrine Pública e Meus Ingressos)
- **Vitrine de Eventos (`ClientStorefront`)**: listagem dos eventos publicados diretamente do SQLite local, com busca por nome/local e filtros de data (*Próximos 7 dias*, *Este mês*) e disponibilidade (*Disponíveis*, *Esgotados*).
- **Página Pública do Evento (`EventPublicPage`)**: renderizada com o tema salvo em `theme_json`, endereço, mapa interativo (OpenStreetMap), regras de acesso, escolha de lote, tipo de ingresso (*Inteira* ou *Meia-Entrada* 50%), aplicação de cupom, seleção de assentos numerados (quando configurado) e pagamento (*Pix*, *Crédito*, *Débito*).
- **Meus Ingressos (`MyTickets`)**: histórico de ingressos vinculados à conta autenticada e consulta por código (`TKT-...`), evento ou e-mail, exibindo status (*Válido* / *Já utilizado*) e reabertura do QR Code / cupom.

### 2. Criador e Customizador de Eventos (`EventBuilder`)
- Criação e edição de eventos com título, subtítulo, data, horário, endereço, regras, preço base e estoque total.
- **Customização visual**: seleção de cor de destaque, cor de fundo, estilo de capa (`solid`, `minimal` ou `image` com redimensionamento local em `<canvas>`), layout (`classic` ou `two-column`), texto do botão de compra e toggles de visibilidade de blocos públicos, acompanhados de pré-visualização em tempo real.
- **Lotes e Cupons**: gerenciamento de múltiplos lotes (`ticket_batches`) com preço/estoque independentes e cupons de desconto (`coupons`) percentuais ou fixos com limite de usos.

### 3. Mapa de Assentos (`SeatMapEditor` e `SeatMapPicker`)
- Grade configurável por setor, quantidade de fileiras (`A`, `B`, `C`...) e assentos por fileira, com preço específico por setor (`price_override`).
- Clique simples alterna assentos entre disponível e bloqueado (ex.: área técnica), preservando assentos já vendidos.
- Seleção interativa no PDV e na página pública com bloqueio transacional para impedir venda duplicada.

### 4. Mapas Gratuitos com OpenStreetMap (`EventMapPicker` e `EventMapView`)
- Seletor de coordenadas via Leaflet com marcador arrastável, clique no mapa, geolocalização do navegador (`navigator.geolocation`), entrada manual de latitude/longitude e busca de endereços via **Nominatim** (OpenStreetMap).
- Exibição pública com marcador personalizado, popup seguro construído via DOM (`textContent`) e link direto para rotas no OpenStreetMap.

### 5. PDV / Caixa e Fechamento de Turno (`TicketDesk` e `SalesLedger`)
- Emissão no balcão com escolha de lote, tipo de ingresso (*Inteira*, *Meia-Entrada* 50%, *Cortesia* R$ 0,00), cupom de desconto, seleção de assentos ou quantidade e forma de pagamento (*Dinheiro*, *Pix*, *Débito*, *Crédito*).
- **Cupom Térmico (`ThermalReceipt`)**: layout dedicado para impressão em **58mm** e **80mm** (`@media print`), além de download em PNG e TXT e cópia do token assinado.
- **Fechamento de Caixa (`cash_sessions`)**: abertura de turno com fundo de troco inicial, cálculo automático do valor esperado em gaveta para vendas em dinheiro, fechamento com conferência de diferença e impressão térmica (58mm/80mm) do resumo do turno.
- **Relatórios e Exportação**: quebra de vendas por forma de pagamento, evento e lote em fonte monospace tabular (`tabular-nums`), exportação de CSV (UTF-8 BOM) e JSON via `Blob`.

### 6. Portaria com Leitura de QR Code (`GateValidator`)
- Validação via leitor USB/entrada manual ou leitura pela câmera do dispositivo (`html5-qrcode`).
- Verificação criptográfica prévia da assinatura HMAC-SHA256 antes de confirmar entrada no SQLite, exibindo resultados distintos para **Entrada liberada**, **Ingresso já utilizado** (com horário) e **Inválido / Assinatura adulterada**.
- Registro contínuo de tentativas na tabela `validation_logs`.

### 7. PWA e Operação Offline
- Configurado com `vite-plugin-pwa` (Workbox) para precache dos assets estáticos, incluindo o binário `sql-wasm.wasm`, e cache de tiles do OpenStreetMap.
- Indicador de conectividade (`NetworkStatusBadge`) no cabeçalho via `navigator.onLine` e botão contextual de instalação (`PWAInstallButton`).

---

## Stack e Bibliotecas Utilizadas

| Biblioteca / API | Função no Projeto |
| --- | --- |
| **React 19 + TypeScript** | Interface modular e tipagem estática |
| **Vite 8** | Empacotamento, servidor de desenvolvimento e build de produção |
| **Tailwind CSS v4** | Estilização utilitária baseada em variáveis CSS |
| **sql.js** (`@types/sql.js`) | Motor SQLite compilado para WebAssembly rodando localmente no navegador |
| **Web Crypto API (`crypto.subtle`)** | Hash de senhas (`PBKDF2`), assinatura anti-falsificação de QR Codes (`HMAC-SHA256`), checksum do banco (`SHA-256`) e geração aleatória (`CSPRNG`) |
| **qrcode** (`@types/qrcode`) | Geração offline de QR Codes em Data URL / imagem |
| **html5-qrcode** | Leitura de QR Code via câmera no módulo de portaria |
| **Leaflet** (`@types/leaflet`) | Renderização de mapas interativos com tiles gratuitos do OpenStreetMap |
| **lucide-react** | Iconografia vetorial leve |
| **vite-plugin-pwa** | Manifesto Web App e Service Worker para instalação e uso offline |

---

## Estrutura de Pastas

```text
├── index.html                        # Entry HTML com metadados da aplicação
├── metadata.json                     # Nome e descrição do projeto
├── package.json                      # Dependências e scripts de build/lint
├── vite.config.ts                    # Configuração Vite + Tailwind + VitePWA
├── public/                           # Ícones PWA (SVG, PNG 192/512/maskable, Apple Touch)
└── src/
    ├── App.tsx                       # Shell principal, bloqueio de sessão, RBAC e roteamento por perfil
    ├── main.tsx                      # Montagem React
    ├── index.css                     # Tokens de cor utilitários e regras @media print (58mm/80mm)
    ├── types/
    │   ├── auth.ts                   # Tipos de usuário, sessão, perfis e permissões de abas
    │   └── ticket.ts                 # Tipos de evento, assento, lote, cupom, ingresso, caixa e auditoria
    ├── db/
    │   └── database.ts               # Camada SQLite (sql.js): schema, transações, assinaturas HMAC e backup
    ├── storage/
    │   ├── authStore.ts              # Registro/login PBKDF2, bloqueio de força bruta e sessão (30 min)
    │   └── localStore.ts             # Cálculo auxiliar de estatísticas de venda por evento
    ├── utils/
    │   ├── codeAndQr.ts              # Geração CSPRNG de códigos TKT-*, QR Code, formatação BRL/datas e resize de imagem
    │   └── security.ts               # PBKDF2, comparação em tempo constante, HMAC-SHA256, SHA-256 e sanitização
    ├── hooks/
    │   ├── useOnlineStatus.ts        # Monitoramento de navigator.onLine
    │   └── usePWAInstall.ts          # Captura de beforeinstallprompt e detecção iOS/standalone
    └── components/
        ├── AuthModal.tsx             # Tela única obrigatória de Entrar / Criar conta
        ├── AuditLogsView.tsx         # Visualização de trilha de auditoria e status SHA-256 do SQLite
        ├── ClientStorefront.tsx      # Vitrine pública de eventos para compra online
        ├── EventBuilder.tsx          # Criador e editor visual de eventos, lotes, cupons, mapa e assentos
        ├── EventMapPicker.tsx        # Seletor de localização no mapa OpenStreetMap (Leaflet)
        ├── EventMapView.tsx          # Exibição pública da localização do evento
        ├── EventPublicPage.tsx       # Página pública de compra de ingressos
        ├── EventsList.tsx            # Listagem operacional de eventos cadastrados
        ├── GateValidator.tsx         # Portaria: leitura de QR Code assinado (câmera/manual) e logs
        ├── MyTickets.tsx             # Área de ingressos do cliente
        ├── NetworkStatusBadge.tsx    # Indicador Online/Offline no cabeçalho
        ├── PWAInstallButton.tsx      # Botão de instalação PWA / instruções iOS
        ├── SalesLedger.tsx           # Relatórios, fechamento de caixa, exportação CSV/JSON e backup .sqlite
        ├── SeatMapEditor.tsx         # Gerador e editor de grade de assentos por setor
        ├── SeatMapPicker.tsx         # Seletor interativo de assentos livres na venda
        ├── ThermalReceipt.tsx        # Cupom térmico 58mm/80mm com QR assinado, PNG e TXT
        └── TicketDesk.tsx            # PDV / Balcão de emissão de ingressos
```

---

## Esquema do Banco de Dados SQLite

Todas as consultas utilizam prepared statements com parâmetros (`?`) e transações explícitas (`BEGIN TRANSACTION` ... `COMMIT` / `ROLLBACK`) nas operações críticas.

- **`system_meta`**: armazena parâmetros internos, incluindo a chave secreta CSPRNG `hmac_secret_hex`.
- **`users`**: `id`, `name`, `email` (UNIQUE), `salt`, `password_hash` (PBKDF2), `role` (`organizador` | `caixa` | `portaria` | `cliente`), `created_at`.
- **`events`**: `id`, `title`, `subtitle`, `event_date`, `event_time`, `venue`, `location_json`, `price`, `stock_total`, `stock_remaining`, `rules`, `theme_json`, `page_config_json`, `archived`, `created_at`, `updated_at`.
- **`ticket_batches`**: `id`, `event_id` (FK -> `events.id`), `name`, `price`, `stock_total`, `stock_remaining`, `is_active`.
- **`coupons`**: `id`, `event_id` (FK -> `events.id`), `code` (UNIQUE), `discount_type` (`percent` | `fixed`), `discount_value`, `max_uses`, `used_count`, `active`.
- **`cash_sessions`**: `id`, `operator_name`, `opened_at`, `closed_at`, `opening_amount`, `expected_amount`, `counted_amount`, `difference`, `status` (`open` | `closed`).
- **`tickets`**: `id`, `code` (UNIQUE), `signature`, `event_id` (FK -> `events.id`), `event_name`, `event_date`, `event_time`, `event_venue`, `buyer_name`, `buyer_email`, `buyer_user_id`, `payment_method`, `price_paid`, `seat_id`, `seat_label`, `batch_id`, `batch_name`, `ticket_type`, `coupon_code`, `discount_amount`, `cash_session_id`, `issued_at`, `used`, `used_at`.
- **`seats`**: `id`, `event_id` (FK -> `events.id`), `sector_name`, `row_label`, `seat_number`, `label`, `price_override`, `status` (`available` | `reserved` | `sold` | `blocked`), `ticket_id` (FK -> `tickets.id`).
- **`validation_logs`**: `id`, `code_attempted`, `ticket_id` (FK -> `tickets.id`), `status` (`valid` | `already_used` | `invalid`), `message`, `validated_at`.
- **`audit_logs`**: `id`, `user_id`, `user_name`, `action`, `details`, `created_at`.

---

## Modelo de Segurança e Perfis de Acesso (RBAC)

- **Bloqueio total sem login**: ao acessar a aplicação sem sessão ativa, apenas a tela de **Entrar / Criar conta** é renderizada. Não existem botões de acesso rápido de demonstração ou atalhos sem senha.
- **Armazenamento de senhas**: cada conta possui `salt` aleatório de 16 bytes e hash derivado via **PBKDF2 (SHA-256, 120.000 iterações)** com verificação em tempo constante.
- **Proteção contra força bruta e expiração**: 5 erros consecutivos de senha bloqueiam o e-mail por 60 segundos; sessões expiram automaticamente após 30 minutos de inatividade.
- **Assinatura anti-falsificação no QR Code**: cada ingresso recebe assinatura `HMAC-SHA256` truncada sobre o payload canônico `code|eventId|issuedAt`, codificada no formato `CODIGO.ASSINATURA`. Na portaria, códigos adulterados ou sem assinatura válida são rejeitados imediatamente antes da liberação.
- **Integridade do snapshot local**: a cada gravação, o binário exportado do SQLite tem seu hash `SHA-256` salvo e conferido no carregamento inicial.

### Perfis de Acesso
- **`organizador`**: acesso completo a Eventos, Criador/Editor de Página, PDV/Caixa, Portaria, Vendas & Fechamento de Caixa, Auditoria e Vitrine Pública.
- **`caixa`**: acesso a Eventos, PDV/Caixa, emissão com assentos/lotes/cupons, abertura/fechamento de turno e relatório de vendas.
- **`portaria`**: acesso à validação na Portaria (QR Code/código) e consulta básica de Eventos.
- **`cliente`**: acesso exclusivo ao Site do Cliente (*Vitrine de Eventos* e *Meus Ingressos*).

---

## Como Rodar Localmente

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar servidor de desenvolvimento (porta 3000)
npm run dev

# 3. Verificação de tipagem TypeScript
npm run lint

# 4. Build de produção (inclui geração do Service Worker PWA)
npm run build
```

---

## Backup, Restauração (`.sqlite`) e Identidade Visual

- **Exportar / Importar `.sqlite`**: na aba **Vendas & Caixa**, é possível baixar o arquivo binário completo do banco (`bilheteria-YYYY-MM-DD.sqlite`) ou restaurá-lo (perfil `organizador`). O snapshot também permanece salvo no `localStorage` sob a chave `bilheteria_sqlite_db_v1`.
- **Identidade Visual Utilitária**:
  - Fundo principal: `#F6F5F0` | Cartões: `#FFFFFF` | Superfícies secundárias: `#ECEAE2`
  - Bordas: `1px solid #D6D3C9`
  - Textos: `#161615` e `#5A5955` | Destaques: `#161615` e `#1F5C43`
  - Tipografia: sans-serif para interface e monospace com `tabular-nums` para valores, estoque, horários e códigos.

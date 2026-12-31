# Shift Olama — Documentação Técnica de Referência

> Gerado a 2026-12-30. Atualizar quando houver alterações estruturais.

---

## 1. Visão Geral

**Shift Olama** (nome comercial: **Turnos PSP**) é uma aplicação de gestão de turnos, gratificações, ocorrências e ferramentas de patrulha, desenvolvida para profissionais da Polícia de Segurança Pública (PSP) em Portugal. Funciona como aplicação web (Vercel) e móvel (Expo Go / React Native).

- **Repositório**: `https://github.com/flaviomiguel92-collab/Shifts-by-PSP.git`
- **Branch principal**: `master`
- **Último commit**: `2a86b9f` — Fix occurrence actions and annual gratified totals

---

## 2. Arquitetura

```
┌─────────────────────────────────────────────────────┐
│                     Frontend                         │
│  React Native + Expo (web + mobile)                 │
│  Zustand (state) · expo-router (navigation)         │
│  AsyncStorage/localStorage + IndexedDB (cache)      │
└───────────────────────┬─────────────────────────────┘
                        │ HTTPS (Bearer token)
                        ▼
┌─────────────────────────────────────────────────────┐
│                     Backend                          │
│  FastAPI + Uvicorn (Python 3.11)                    │
│  Motor (async MongoDB driver) · Pydantic v2         │
│  bcrypt (passwords) · Fernet (PII encryption)       │
│  slowapi (rate limiting) · Sentry (optional)        │
└───────────────────────┬─────────────────────────────┘
                        │
                        ▼
┌─────────────────────────────────────────────────────┐
│                   MongoDB                            │
│  Coleções: users, user_sessions, shifts,            │
│  shift_types, cycles, occurrences, gratifications,  │
│  gratified_entries, events, audit_logs              │
└─────────────────────────────────────────────────────┘
```

**Padrão**: Cliente → API REST (JSON) → MongoDB. Sem ORM; queries diretas via Motor.
**Autenticação**: Session tokens (SHA-256 hash armazenado), sliding expiration (30 dias).
**Deploy**: Frontend em Vercel (static export via Expo), Backend em Render (Docker).

---

## 3. Mapa de Ficheiros Importantes

### Backend (`backend/`)

| Ficheiro | Responsabilidade |
|----------|-----------------|
| `server.py` | Entry point FastAPI, middleware (CORS, security headers, request logging), Sentry |
| `config.py` | Variáveis de ambiente, rate limiting, validação de datas, constantes |
| `db.py` | Conexão MongoDB (Motor), lifespan (índices), migração de índices |
| `audit.py` | Logging de auditoria fire-and-forget (login, logout, delete) |
| `auth/dependencies.py` | `get_current_user`, `require_header_auth`, sliding session renewal |
| `security/crypto.py` | Encriptação PII com Fernet (flag-gated via `PII_ENC_KEY`) |
| `security/photos.py` | Validação, limpeza EXIF e normalização de fotos (data URIs) |
| `models/auth.py` | User, UserPublic, UserSession, RegisterRequest, LoginRequest |
| `models/shifts.py` | Shift, ShiftCreate, ShiftUpdate, BulkShiftsRequest |
| `models/occurrences.py` | Occurrence, PersonInOccurrence, OccurrenceCreate, PersonCreate/Update |
| `models/gratifications.py` | Gratification, GratifiedCalendarEntry + Create models |
| `models/cycles.py` | CustomCycle, CustomCycleCreate/Update |
| `models/events.py` | Event, EventCreate/Update |
| `models/shift_types.py` | CustomShiftType, CustomShiftTypeCreate/Update |
| `routers/auth.py` | Register, login, logout, /me, sessions list/revoke, delete account |
| `routers/shifts.py` | CRUD shifts, bulk upsert, reset |
| `routers/occurrences.py` | CRUD occurrences, persons (add/update/remove), photos |
| `routers/gratifications.py` | CRUD gratifications + gratified calendar entries, reset |
| `routers/cycles.py` | CRUD cycles, reset |
| `routers/events.py` | CRUD events, reset |
| `routers/shift_types.py` | CRUD shift types |
| `routers/stats.py` | Monthly, yearly, comparison, dashboard stats (aggregation) |
| `routers/misc.py` | Health check, cleanup all data, root |
| `tests/` | 1373 linhas de testes (auth, shifts, cycles, events, gratifications, occurrences, user isolation) |

### Frontend (`frontend/`)

| Ficheiro | Responsabilidade |
|----------|-----------------|
| `app/_layout.tsx` | Root layout: auth guard, data fetch orchestration, error banners |
| `app/(tabs)/_layout.tsx` | Tab navigator: CustomTabBar, SearchModal, PaintModeBar, Inter font |
| `app/(tabs)/index.tsx` | **Calendário** — ecrã principal (1332 linhas) |
| `app/(tabs)/gratificados.tsx` | **Gratificados** — gestão de serviços gratificados |
| `app/(tabs)/ocorrencias.tsx` | Redirect para patrulha/ocorrencias |
| `app/(tabs)/stats.tsx` | **Estatísticas** — gráficos e resumos |
| `app/(tabs)/profile.tsx` | **Perfil** — definições, backup, sessões, reset, tema |
| `app/(tabs)/patrulha/index.tsx` | **Patrulha** — menu de ferramentas |
| `app/(tabs)/patrulha/calculadora.tsx` | Calculadora de estupefacientes |
| `app/(tabs)/patrulha/ocorrencias.tsx` | Gestão de ocorrências (ecrã completo) |
| `app/login.tsx` | Ecrã de login |
| `app/register.tsx` | Ecrã de registo |
| `app/session.tsx` | Ecrã de sessão pendente/recuperação |
| `app/configuracao-estupefacientes.tsx` | Configuração de substâncias |
| `src/store/dataStore.ts` | Store principal Zustand: shifts, types, gratifications, cycles, events, occurrences, gratifiedConfig, templates, entries |
| `src/store/authStore.ts` | Store de autenticação: login, register, logout, checkAuth, deleteAccount |
| `src/store/paintStore.ts` | Modo paint (seleção rápida de turnos) |
| `src/store/preferencesStore.ts` | Preferências: idioma, tema do calendário |
| `src/store/narcoticsStore.ts` | Estado da calculadora de estupefacientes |
| `src/services/api.ts` | Todas as chamadas API (apiFetch com cache, invalidação, timeout) |
| `src/services/session.ts` | Gestão de session tokens (serialized, invalidation, subscription) |
| `src/services/dataCache.ts` | Cache local (IndexedDB web / file system native), 25MB limit, 60 entries max |
| `src/types/index.ts` | Tipos: User, Shift, ShiftTypeConfig, CalendarEvent, Gratification, stats |
| `src/types/occurrence.ts` | Tipos: Occurrence, Person, DocumentType, PersonRole, classifications |
| `src/theme/colors.ts` | Paleta de cores, cores de tipos de turno, tipografia, espaçamento |
| `src/theme/themes.ts` | Tokens semânticos dark/light, useTheme hook |
| `src/theme/tokens.ts` | Font weights, hairline constants |
| `src/utils/gratifiedCalc.ts` | Motor de cálculo de gratificados (blocos 4h, frações, descontos) |
| `src/utils/holidays.ts` | Feriados nacionais portugueses (fixos + Páscoa) |
| `src/utils/narcotics.ts` | Motor de cálculo de estupefacientes (aritmética racional exata) |
| `src/utils/exportUtils.ts` | Exportação CSV, XLSX, PDF, backup JSON completo |
| `src/utils/helpers.ts` | Formatação de datas, meses, moeda; calendário |
| `src/utils/storage.ts` | Abstração localStorage (web) / AsyncStorage (native) |
| `src/utils/cacheStorage.ts` | IndexedDB (web) / FileSystem (native) para cache de dados |
| `src/utils/search.ts` | Pesquisa global (Ctrl+K) |
| `src/utils/toast.ts` | Sistema de notificações toast |
| `src/utils/photos.ts` | Utilitários de fotos |

### Componentes UI (`frontend/src/components/`)

| Componente | Responsabilidade |
|-----------|-----------------|
| `Calendar.tsx` | Componente de calendário base |
| `calendar/CalendarGrid.tsx` | Grelha mensal do calendário |
| `calendar/CalendarHeader.tsx` | Navegação mês anterior/seguinte, botão paint |
| `calendar/DayPopover.tsx` | Popover ao tocar num dia |
| `calendar/DayContextPopup.tsx` | Menu contextual de dia |
| `calendar/DetailSheet.tsx` | Bottom sheet com detalhes do dia |
| `calendar/DayShiftEditor.tsx` | Editor de turno num dia (tipo, hora, nota) |
| `calendar/ShiftTypePicker.tsx` | Picker de tipos de turno (list → selected → edit/create) |
| `calendar/PaintModeBar.tsx` | Barra de pintura rápida de dias |
| `calendar/MultiSelectBar.tsx` | Barra de seleção múltipla |
| `calendar/GridSummary.tsx` | Resumo do mês |
| `calendar/OptionsPanel.tsx` | Painel de opções do calendário |
| `calendar/EventFormModal.tsx` | Modal de criação/edição de eventos |
| `ShiftModal.tsx` | Modal de criação/edição de turno |
| `ShiftsSummary.tsx` | Resumo de turnos do mês |
| `GratifiedModal.tsx` | Modal de gratificado |
| `GratificationModal.tsx` | Modal de gratificação |
| `CycleModal.tsx` | Modal de ciclo de trabalho |
| `SearchModal.tsx` | Modal de pesquisa global |
| `TabBar.tsx` | Tab bar personalizada |
| `PatrolPage.tsx` | Componente da página de patrulha |
| `TurnosLogo.tsx` | Logo SVG da aplicação |
| `HeaderWithBack.tsx` | Header com botão voltar |
| `StatsCard.tsx` | Card de estatísticas |
| `occurrence/CreateOccurrenceModal.tsx` | Modal de criação de ocorrência |
| `occurrence/PersonFormModal.tsx` | Modal de formulário de pessoa |
| `occurrence/PhotoGallery.tsx` | Galeria de fotos |
| `ui/Badge.tsx` | Badge reutilizável |
| `ui/Button.tsx` | Botão reutilizável |
| `ui/EmptyState.tsx` | Estado vazio |
| `ui/GlassCard.tsx` | Card com efeito glass |
| `ui/Input.tsx` | Input reutilizável |
| `ui/InstallPrompt.tsx` | Prompt de instalação PWA |
| `ui/OfflineBanner.tsx` | Banner offline |
| `ui/Skeleton.tsx` | Loading skeleton |
| `ui/Toast.tsx` | Sistema toast |
| `ui/FAB.tsx` | Floating action button |
| `ui/StatCard.tsx` | Card de estatística |
| `ui/SectionHeader.tsx` | Cabeçalho de secção |

---

## 4. Inventário de Funcionalidades

### 4.1 Autenticação e Sessões
- **Registo** com email, nome e password (validação: 8+ chars, maiúscula, número)
- **Login** com email/password
- **Sessões sliding** (30 dias TTL, renovação automática a cada 12h de uso)
- **Gestão de sessões**: listar, revogar, ver sessão atual
- **Eliminar conta**: apaga todos os dados do utilizador
- **Multi-dispositivo**: Bearer token (native) + HttpOnly cookie (web) com proteção CSRF (X-Requested-By)
- **Recuperação de sessão**: restauração automática ao abrir a app, retry com backoff exponencial

### 4.2 Calendário e Turnos
- **Calendário mensal** com grelha visual: cores por tipo de turno, feriados portugueses destacados
- **Tipos de turno personalizáveis**: nome, abreviatura, cor, horários, working/non-working, ordem
- **Criar/editar/eliminar turnos** individuais (data, tipo, hora início/fim, nota)
- **Bulk upsert**: pintar múltiplos dias com o mesmo turno (modo paint)
- **Seleção múltipla** de dias para operações em lote
- **Eventos pessoais**: título, data, hora, local, nota
- **Ciclos de trabalho**: padrão repetitivo de tipos de turno (ex: M, M, T, T, N, N, F, F)
- **Exportação**: PDF mensal, CSV de turnos, backup JSON completo
- **Navegação**: mês anterior/seguinte, ano

### 4.3 Gratificados (Serviços Extraordinários)
- **Calendário de gratificados**: registo de serviços com data, nome, horas, valor
- **Motor de cálculo**: blocos de 4h (base) + frações por hora, pequeno/grande conforme horário
- **Regras**: fim-de-semana e feriados = sempre "grande"; 3ª fração converte em base
- **Configuração parametrizável**: valores base, frações, percentagem de desconto, horários
- **Templates de gratificado**: presets reutilizáveis (nome, posto, matrícula, comando)
- **Totais anuais e mensais**: com paginação de entries por ano
- **Exportação**: CSV mensal, XLSX anual

### 4.4 Gratificações (Rendimentos Extraordinários)
- **Registo de gratificações**: data, tipo (hora_extra, gratificacao, premio), valor, nota
- **Estatísticas mensais e anuais**: totais por tipo, contagem, distribuição

### 4.5 Ocorrências
- **Criar/editar/eliminar ocorrências**: data, hora, local, descrição, classificação, status
- **Status workflow**: rascunho → em_analise → concluido → arquivado
- **Classificações personalizáveis** (armazenadas localmente)
- **Pessoas envolvidas**: suspeitos, testemunhas, lesados/vítimas
  - Dados completos de identificação (nome, NIF, morada, nacionalidade, profissão, estado civil, filiação, documento)
  - Fotos por pessoa (até 5 por ocorrência)
  - CRUD completo (adicionar, editar, remover)
- **Fotos de ocorrência**: até 5 fotos base64, com limpeza EXIF
- **Encriptação PII**: dados sensíveis de pessoas encriptados com Fernet (flag-gated)
- **Paginação e filtros**: por status, classificação

### 4.6 Ferramentas de Patrulha
- **Menu de ferramentas**: acesso centralizado a calculadora e ocorrências
- **Calculadora de estupefacientes**: 
  - Aritmética racional exata (BigInt) para evitar erros de floating point
  - 7 substâncias por defeito (baseadas na Portaria n.º 94/96)
  - Fórmulas configuráveis por substância
  - Resultado: total de dias, classificação consumo/tráfico (limiar: 10 dias)
  - Configuração de substâncias personalizáveis (adicionar/editar/remover)
  - Dados armazenados por utilizador

### 4.7 Estatísticas
- **Dashboard**: total mensal e anual de gratificações
- **Gráficos**: barras (mensal), linhas, pie charts (react-native-gifted-charts)
- **Comparação**: últimos 6 meses
- **Resumo de turnos**: contagem por tipo, horas trabalhadas
- **Gratificados**: totais anuais e mensais com breakdown

### 4.8 Perfil e Definições
- **Tema**: dark (padrão), grid, light — suporte completo para ambos os modos
- **Idioma**: PT/EN (parcial, apenas strings do perfil)
- **Gestão de tipos de turno**: criar, editar, eliminar, reordenar
- **Templates de gratificado**: CRUD de presets
- **Exportação**: PDF, CSV (turnos e gratificados), XLSX (gratificados anuais)
- **Backup**: exportar/importar JSON completo com sincronização ao servidor
- **Sessões ativas**: visualizar e revogar sessões
- **Reset de dados**: por secção (calendário, gratificados, ocorrências) ou total
- **Eliminar conta**: com confirmação

### 4.9 Dados e Sincronização
- **Cache local**: IndexedDB (web) / FileSystem (native), 25MB max, 60 entries, 30 dias TTL
- **Optimistic updates**: UI atualiza imediatamente, sync em background
- **Invalidação de cache**: após mutações, refetch automático dos scopes afetados
- **Proteção multi-tab** (web): deteta mudança de sessão via StorageEvent
- **Offline resilience**: cache serve dados em caso de network failure ou 5xx

### 4.10 Pesquisa e Navegação
- **Pesquisa global** (Ctrl+K / ⌘K): busca em turnos, ocorrências, gratificados
- **Navegação por tabs**: Calendário, Gratificados, Patrulha, Estatísticas, Perfil
- **Tab bar personalizada**: com indicador visual de tab ativa

---

## 5. Modelos de Dados

### MongoDB Collections

#### `users`
| Campo | Tipo | Notas |
|-------|------|-------|
| user_id | string (UUID) | Identificador único |
| email | string | Único (indexed) |
| name | string | Max 100 chars |
| password_hash | string | bcrypt hash |
| picture | string? | URL da foto de perfil |
| created_at | datetime | UTC |

#### `user_sessions`
| Campo | Tipo | Notas |
|-------|------|-------|
| session_id | string (UUID) | |
| user_id | string | Referência a users |
| session_token | string | SHA-256 hash (indexed, unique) |
| expires_at | datetime | Sliding renewal |
| created_at | datetime | UTC |

#### `shifts`
| Campo | Tipo | Notas |
|-------|------|-------|
| id | string (UUID) | |
| user_id | string | |
| date | string | YYYY-MM-DD (indexed com user_id, unique) |
| shift_type | string | Nome do tipo de turno |
| start_time | string? | HH:MM |
| end_time | string? | HH:MM |
| note | string? | Max 500 chars |
| created_at | datetime | UTC |

#### `shift_types`
| Campo | Tipo | Notas |
|-------|------|-------|
| id | string (UUID) | |
| user_id | string | Indexed |
| name | string | |
| short_name | string | Abreviatura |
| color | string? | Hex color |
| start_time | string? | HH:MM |
| end_time | string? | HH:MM |
| is_working | boolean | Default true |
| order | int | Default 0 |
| created_at | datetime | UTC |

#### `occurrences`
| Campo | Tipo | Notas |
|-------|------|-------|
| id | string (UUID) | |
| user_id | string | Indexed |
| date | string | YYYY-MM-DD |
| time | string? | HH:MM |
| location | string | Max 300 |
| description | string | Max 5000 |
| classification | string | Max 100 |
| status | string | rascunho/em_analise/concluido/arquivado |
| photos | string[] | Base64, max 5, limpeza EXIF |
| suspects | PersonInOccurrence[] | PII encriptado |
| witnesses | PersonInOccurrence[] | PII encriptado |
| victims | PersonInOccurrence[] | PII encriptado |
| created_at | datetime | UTC |
| updated_at | datetime | UTC |

#### `gratifications`
| Campo | Tipo | Notas |
|-------|------|-------|
| id | string (UUID) | |
| user_id | string | Indexed com date |
| date | string | YYYY-MM-DD |
| gratification_type | string | hora_extra/gratificacao/premio |
| value | float | 0 a 999999.99 |
| note | string? | |
| shift_id | string? | Referência opcional a shifts |
| created_at | datetime | UTC |

#### `gratified_entries`
| Campo | Tipo | Notas |
|-------|------|-------|
| id | string (UUID) | |
| user_id | string | Indexed com date |
| date | string | YYYY-MM-DD |
| name | string | Nome do serviço |
| start_time | string? | HH:MM |
| end_time | string? | HH:MM |
| value | float? | Valor calculado |
| subtotal | float? | |
| discount_percent | float? | 0-100 |
| is_holiday_or_weekend | boolean? | |
| note | string? | |
| created_at | string | ISO datetime |

#### `cycles`
| Campo | Tipo | Notas |
|-------|------|-------|
| id | string (UUID) | |
| user_id | string | Indexed |
| name | string | |
| pattern | string[] | Lista de tipos de turno |
| created_at | datetime | UTC |

#### `events`
| Campo | Tipo | Notas |
|-------|------|-------|
| id | string (UUID) | |
| user_id | string | Indexed com date |
| date | string | YYYY-MM-DD |
| title | string | |
| start_time | string? | HH:MM |
| end_time | string? | HH:MM |
| location | string? | |
| note | string? | |
| created_at | datetime | UTC |

#### `audit_logs`
| Campo | Tipo | Notas |
|-------|------|-------|
| event | string | login, register, logout, delete_account, etc |
| user_id | string? | |
| ip | string? | X-Forwarded-For ou client host |
| detail | string | |
| ts | datetime | UTC (indexed com user_id) |

---

## 6. Fluxos Principais

### 6.1 Autenticação
1. User abre app → `_layout.tsx` chama `checkAuth()`
2. Se há token guardado → restaura cache local (`hydrateCache`) → mostra app imediatamente
3. Em background, valida token com `GET /api/auth/me`
4. Se 401 → invalida sessão → redireciona para login
5. Se offline → mantém app com dados em cache, retry com backoff

### 6.2 Pintar Turnos (Paint Mode)
1. User clica no lápis no CalendarHeader → ativa paint mode
2. PaintModeBar aparece com tipos de turno
3. User seleciona um tipo → toca em dias no calendário
4. Cada toque faz `bulkUpsertShifts` com o tipo selecionado
5. Calendário atualiza optimisticamente

### 6.3 Gratificado
1. User regista serviço: data, nome, hora início/fim
2. `gratifiedCalc.ts` calcula automaticamente:
   - Determina se é dia útil/feriado/fim-de-semana
   - Aplica blocos de 4h (base) + frações por hora
   - Aplica desconto configurado
3. Resultado guardado como `gratified_entry` no servidor

### 6.4 Ocorrência
1. User cria ocorrência com dados básicos
2. Adiciona pessoas (suspeitos/testemunhas/lesados) com identificação completa
3. Adiciona fotos (validadas, EXIF removido)
4. PII encriptado antes de armazenar (se PII_ENC_KEY configurada)
5. Desencriptação transparente na leitura

---

## 7. Regras de Negócio

- **1 turno por dia por utilizador** (unique index user_id+date)
- **Gratificados**: blocos base de 4h, frações por hora; 3ª fração → base; feriados/fins-de-semana = sempre "grande"
- **Estupefacientes**: limiar consumo/tráfico = 10 dias (Portaria 94/96)
- **Fotos**: máximo 5 por ocorrência, 2MB cada, formatos JPEG/PNG/GIF/WEBP, EXIF removido
- **Sessões**: 30 dias idle TTL, sliding renewal (throttled a 12h)
- **Rate limiting**: 5/min em auth, 60/min em GET, 2/min em reset/cleanup
- **Isolamento de dados**: todas as queries filtram por `user_id`

---

## 8. Convenções de Programação

### Backend (Python)
- FastAPI com async/await
- Pydantic v2 para validação e serialização
- Motor (async) para MongoDB
- Sem ORM; queries diretas
- field_validator para validação de datas
- Erros em português nas mensagens para o utilizador
- _prefixo para funções/variáveis privadas do módulo

### Frontend (TypeScript/React Native)
- Expo Router (file-based routing) com tabs
- Zustand para estado global (sem Redux)
- `create<Interface>()` com tipagem explícita
- Async/await consistente em todas as API calls
- Platform.OS checks para comportamento web vs native
- date-fns para manipulação de datas
- Componentes funcionais com hooks
- StyleSheet.create para estilos

---

## 9. Sistema Visual

### Paleta de Cores
- **Background dark**: `#050816` → `#0B1120` → `#111827`
- **Background light**: `#F8FAFC` → `#FFFFFF`
- **Primary (accent)**: `#3B82F6` (blue-500) / `#2563EB` (light mode)
- **Secondary**: `#8B5CF6` (purple)
- **Success**: `#10B981` / `#059669`
- **Warning**: `#F59E0B` / `#D97706`
- **Danger**: `#EF4444` / `#DC2626`
- **Text dark**: `#F1F5F9` → `#CBD5E1` → `#94A3B8` → `#475569`
- **Text light**: `#0F172A` → `#334155` → `#64748B` → `#94A3B8`

### Tipografia
- **Família**: Inter (web inject via Google Fonts), system fallback
- **Tamanhos**: xs(11), sm(12), base(14), lg(16), xl(18), 2xl(22), 3xl(28)
- **Pesos**: 400 (normal), 500 (medium), 600 (semibold), 700 (bold), 800 (black)

### Componentes UI
- **GlassCard**: efeito glass morphism com bordas translúcidas
- **Badge, Button, Input**: componentes base reutilizáveis
- **FAB**: floating action button
- **StatCard**: card de estatística com ícone, valor e label
- **SectionHeader**: cabeçalho de secção com título e ação
- **Skeleton**: loading placeholder animado
- **Toast**: notificações temporárias (topo do ecrã)
- **EmptyState**: estado vazio com ícone e mensagem
- **OfflineBanner**: banner de conectividade
- **InstallPrompt**: prompt de instalação PWA

### Temas
- **Dark** (padrão): fundo escuro deep-space, superfícies glass
- **Light**: fundo slate-50, superfícies brancas, borders visíveis
- **Semantic tokens** (`ThemeColors`): bg, surface, border, text hierarchy
- **Accents e status**: iguais em ambos os temas (mantém identidade)
- Troca via `usePreferencesStore` → `useTheme()` hook reativo

### Layouts e Navegação
- Tab bar personalizada com 5 tabs: Calendário, Gratificados, Patrulha, Estatísticas, Perfil
- Stack navigation para auth (login → register → session)
- Modais bottom-sheet para formulários
- SafeAreaView para iOS notch
- Gradientes lineares em headers
- Ícones: Ionicons + lucide-react-native

---

## 10. Variáveis de Ambiente

### Backend
| Variável | Obrigatória | Descrição |
|----------|------------|-----------|
| `MONGO_URL` | Sim | Connection string MongoDB |
| `DB_NAME` | Não | Nome da BD (default: `shiftextra_db`) |
| `ENVIRONMENT` | Não | `production` ativa HSTS, secure cookies, bloqueia docs |
| `CORS_ORIGINS` | Não | Origens permitidas (default inclui localhost e Vercel) |
| `SESSION_TTL_DAYS` | Não | Dias de sessão (default: 30) |
| `PII_ENC_KEY` | Prod | Chave Fernet para encriptação PII |
| `SENTRY_DSN` | Não | DSN do Sentry para error monitoring |
| `RUN_INDEX_MIGRATION` | Não | `1` para migração destrutiva de índices |
| `TESTING` | Não | `true` desativa rate limits |

### Frontend
| Variável | Obrigatória | Descrição |
|----------|------------|-----------|
| `EXPO_PUBLIC_API_URL` | Sim | URL base da API (ex: `http://localhost:8000`) |

---

## 11. CI/CD

### Pipeline (`.github/workflows/deploy.yml`)

```
push to master → ┬→ Frontend Quality Checks (npm ci, lint, tsc, build)
                 │   → Deploy Frontend to Vercel (npx vercel --prod)
                 │
                 └→ Backend Quality Checks (pip install, py_compile, pytest)
                     → Deploy Backend to Render (curl deploy hook)
```

- Node 20 para frontend, Python 3.11 para backend
- MongoDB 7 service container para testes backend
- npm cache e pip cache para performance
- Deploy só em push to master (não em PRs)

---

## 12. Estado Atual do Desenvolvimento

### Funcionalidades Completas
- Autenticação completa (register, login, logout, session management, delete account)
- Calendário com gestão de turnos (CRUD, bulk, paint mode)
- Tipos de turno personalizáveis com sync server
- Ciclos de trabalho
- Eventos pessoais
- Gratificados com cálculo automático
- Gratificações com estatísticas
- Ocorrências completas (pessoas, fotos, PII encryption)
- Ferramentas de patrulha (calculadora estupefacientes)
- Estatísticas com gráficos
- Exportação PDF, CSV, XLSX
- Backup/restore JSON
- Cache local com offline resilience
- Temas dark e light
- CI/CD automatizado

### Funcionalidades Parciais
- **i18n**: apenas strings do Profile traduzidas (PT/EN); resto da app hardcoded em PT
- **Notificações push**: não implementadas
- **PWA**: prompt de instalação existe, mas sem service worker para true offline

---

## 13. Problemas Identificados

### Críticos
Nenhum problema crítico confirmado.

### Gravidade Elevada

1. **Fotos base64 em MongoDB** — Fotos de ocorrências e pessoas armazenadas como base64 diretamente na coleção. Com 5 fotos de 2MB cada, um documento pode atingir ~15MB (limite BSON: 16MB). Risco de atingir o limite com documentos reais.
   - Ficheiros: `backend/models/occurrences.py`, `backend/routers/occurrences.py`
   - Recomendação: migrar para object storage (S3/R2) com referências URL

2. **Metro cache no repositório** — Milhares de ficheiros binários em `frontend/.metro-cache/` tracked pelo Git, aumentando significativamente o tamanho do repo.
   - Ficheiro: `.gitignore` (deveria excluir `.metro-cache/`)
   - Recomendação: remover com `git rm -r --cached` e adicionar ao `.gitignore`

### Gravidade Média

3. **`index.tsx` do calendário excessivamente grande** (1332 linhas) — Embora já tenha sido extraído parcialmente, contém demasiada lógica numa única componente.
   - Ficheiro: `frontend/app/(tabs)/index.tsx`

4. **Tipos `any` residuais em `stats.tsx`** — Uso de `as any` em várias linhas do ecrã de estatísticas.
   - Ficheiro: `frontend/app/(tabs)/stats.tsx:40` (`useDataStore() as any`)

5. **Sem validação de comprimento em alguns campos backend** — `ShiftUpdate`, `GratificationUpdate`, `CycleCreate/Update` não têm `max_length` em todos os campos.
   - Ficheiros: `backend/models/shifts.py`, `backend/models/cycles.py`

6. **Sem TTL/cleanup automático de `audit_logs`** — A coleção cresce indefinidamente. Sem TTL index ou job de limpeza.
   - Ficheiro: `backend/db.py`

7. **`resetCalendarData` chama `resetShifts` mas não `resetShiftTypes`** — O reset do calendário limpa shift types do estado local mas não apaga os do servidor via API.
   - Ficheiro: `frontend/src/store/dataStore.ts:368-370`

8. **`delete_account` sem transação atómica** — Se o delete falhar a meio das 7+ coleções, dados ficam parcialmente eliminados. O mesmo aplica-se a `cleanup/all-data`.
   - Ficheiros: `backend/routers/auth.py:172-195`, `backend/routers/misc.py:26-47`

9. **Sem endpoint de password change** — Utilizadores não conseguem alterar a password sem eliminar a conta e criar nova.
   - Ficheiro: `backend/routers/auth.py`

10. **Listagem de ocorrências devolve fotos embutidas** — `GET /occurrences` não usa projeção `{photos: 0}`, devolvendo todo o base64 das fotos em cada item da lista. Com 5 fotos por ocorrência, a resposta pode atingir dezenas de MB.
    - Ficheiro: `backend/routers/occurrences.py:67-80`

### Gravidade Baixa

11. **Duplicação parcial de tipos entre `GratifiedEntry` (store) e `GratifiedEntryApi` (api.ts)** — Dois tipos quase idênticos mantidos em paralelo.

12. **`short_name` vs `shortLabel`** — `ShiftTypeConfig` tem ambos `shortLabel` e `short_name` (marcado como deprecated mas ambos usados).
    - Ficheiro: `frontend/src/types/index.ts:12-13`

13. **Testes backend sem cobertura de stats e shift_types** — ~71 testes existem mas sem cobertura para endpoints de estatísticas, shift types CRUD, health check, rate limiting e security headers.

14. **Testes frontend limitados** — Existem testes unitários (`tests/narcotics.test.cjs`, `cache.test.cjs`, etc.) mas sem framework de testes React (sem testes de componentes).

15. **`startTime`/`endTime` deprecated fields** — `ShiftTypeConfig` mantém campos deprecated (`startTime`, `endTime`) além dos corretos (`start_time`, `end_time`).

16. **`bulkUpsertShifts` não atualiza estado local** — A action no dataStore delega para a API mas não atualiza o array `shifts` local; callers devem fazer `fetchShifts` manualmente após.
    - Ficheiro: `frontend/src/store/dataStore.ts`

17. **`.gitconfig` na raiz do repositório** — Define `user.name` e `user.email` como `emergent-agent-e1` (de uma sessão anterior de AI agent). Pode sobrescrever a identidade do utilizador em commits.
    - Recomendação: remover ou adicionar ao `.gitignore`

18. **`cleanup_db.py` apaga dados globalmente** — O script standalone apaga todas as coleções sem filtrar por `user_id`, ao contrário do endpoint API `/api/cleanup/all-data`.
    - Ficheiro: `backend/cleanup_db.py`

---

## 14. Pontos Fortes

- **Segurança robusta**: hashing bcrypt, session tokens hasheados (SHA-256), sliding expiration, CSRF protection, rate limiting, security headers, PII encryption
- **Isolamento de dados**: todas as queries filtram por `user_id`, testes de isolamento dedicados
- **Cache inteligente**: sistema de cache local com invalidação por domínio, proteção multi-tab, fallback offline
- **Tipagem forte**: TypeScript strict mode, Pydantic v2 no backend
- **Validação de input**: datas, comprimentos, formatos, fotos (EXIF removal)
- **Auditoria**: logging de eventos sensíveis (login, logout, delete)
- **CI/CD automatizado**: lint, type check, build, testes, deploy
- **Motor de cálculo robusto**: gratificados com regras complexas, estupefacientes com aritmética racional

---

## 15. Capacidade de Expansão

### Viabilidade de Novos Módulos

A arquitetura atual suporta bem a adição de módulos independentes:

**Padrão para novo módulo backend:**
1. Criar `models/novo_modulo.py` (Pydantic models)
2. Criar `routers/novo_modulo.py` (CRUD endpoints com `Depends(get_current_user)`)
3. Registar router em `server.py`
4. Adicionar índices em `db.py`
5. Adicionar testes em `tests/test_novo_modulo.py`

**Padrão para novo módulo frontend:**
1. Criar tipos em `src/types/`
2. Adicionar actions ao `dataStore.ts` (ou criar store dedicado)
3. Adicionar endpoints em `src/services/api.ts`
4. Criar ecrã em `app/(tabs)/`
5. Adicionar componentes em `src/components/`
6. Adicionar tab no layout se necessário

### Avaliação: Gestão Financeira Pessoal
| Módulo | Viabilidade | Notas |
|--------|------------|-------|
| Gestão de despesas | Alta | Nova coleção `expenses`, CRUD standard |
| Gestão de rendimentos | Alta | Pode cruzar com gratificados/gratificações existentes |
| Orçamentos mensais | Alta | Nova coleção com target vs actual |
| Objetivos de poupança | Alta | Nova coleção com progresso |
| Despesas recorrentes | Média | Necessita sistema de recorrência (cron/scheduler) |
| Estatísticas financeiras | Alta | Pode reutilizar infraestrutura de stats existente |
| Cruzamento horas×rendimentos×despesas | Média | Requer joins client-side entre coleções |

**Limitações identificadas:**
- O `dataStore.ts` já é grande (658 linhas); novos módulos beneficiariam de stores separados
- Sem sistema de migração de schema (MongoDB schemaless mas sem versionamento)
- Sem background jobs para recorrências automáticas
- O cache de 25MB/60 entries pode ficar apertado com mais dados

---

## 16. Instruções para Futuras Sessões com Agentes de IA

1. **Ler este ficheiro primeiro** (`docs/PROJECT_CONTEXT.md`) para contexto completo
2. **Consultar `CLAUDE.md`** na raiz para estado atual e instruções de handoff
3. **Não alterar** a estrutura de autenticação sem verificar os testes de isolamento
4. **Manter isolamento de dados**: toda query deve filtrar por `user_id`
5. **Testar em ambos os temas** (dark e light) quando alterar UI
6. **Respeitar o sistema de cache**: após mutações, invalidar os scopes corretos
7. **Validação dupla**: validar no frontend E no backend (nunca confiar apenas no frontend)
8. **Datas em YYYY-MM-DD**: formato consistente em toda a app
9. **IDs são UUIDs string**: nunca ObjectId, sempre `str(uuid.uuid4())`
10. **Branch principal é `master`**, não `main`
11. **Nunca reverter commits** sem autorização do utilizador
12. **Correr `npm run lint` e `npx tsc --noEmit`** antes de considerar completo

# Handoff para Claude

Este ficheiro resume o estado atual do projeto para que qualquer assistente consiga continuar sem perder contexto.

> Para documentação técnica completa, consultar [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md).

## Estado atual

- Branch local/remota: `master`
- Repositório remoto: `origin` em `https://github.com/flaviomiguel92-collab/Shifts-by-PSP.git`
- Último commit: `2a86b9f Fix occurrence actions and annual gratified totals`
- Total de commits: 258

## Stack tecnológica

| Componente | Tecnologia |
|-----------|------------|
| Frontend | React Native 0.81.5 + Expo SDK 54 + TypeScript 5.9 (strict) |
| Backend | Python 3.11 + FastAPI 0.115.6 + Motor 3.6 (async MongoDB) |
| Base de dados | MongoDB (shiftextra_db), 10 coleções |
| State management | Zustand v5 |
| Deploy frontend | Vercel (static export) |
| Deploy backend | Render (Docker) |
| CI/CD | GitHub Actions (lint, tsc, build, pytest, deploy) |

## Histórico de commits relevantes

| Commit | Descrição |
|--------|-----------|
| `2a86b9f` | Fix occurrence actions and annual gratified totals |
| `386c2fc` | Add patrol tools menu and configurable narcotics calculator |
| `ff342c4` | Cache confirmed user data locally for immediate app startup |
| `8b6bca3` | Fix occurrence photo persistence and restore saved sessions |
| `44b25da` | Fix persistent session restoration and authentication lifecycle |
| `c13f720` | Complete security audit — phases 1-4 |
| `4b625a7` | Audit completo: segurança backend, tipagem TS, extração componentes |

## Funcionalidades implementadas

### Autenticação e Sessões
- Registo/login com sessões sliding (30 dias TTL, renewal a cada 12h de uso)
- Bearer token (prioridade) + HttpOnly cookie (web) com proteção CSRF (X-Requested-By)
- Gestão e revogação de sessões, multi-dispositivo
- Eliminação de conta com cascade delete de todos os dados
- Restauração automática de sessão ao abrir a app, retry com backoff

### Calendário e Turnos
- Calendário mensal com grelha visual, cores por tipo, feriados portugueses
- Tipos de turno personalizáveis (server-synced): nome, abreviatura, cor, horários
- Paint mode para pintura rápida de múltiplos dias
- Bulk upsert de turnos
- Ciclos de trabalho repetitivos (server-synced)
- Eventos pessoais com data, hora, local, nota

### Gratificados (Serviços Extraordinários)
- Calendário de serviços com motor de cálculo (blocos 4h + frações por hora)
- Grande/pequeno conforme horário; feriados/fins-de-semana = sempre grande
- Templates reutilizáveis (local-only), configuração parametrizável (local-only)
- Totais anuais com paginação, exportação XLSX

### Ocorrências
- CRUD completo com pessoas (suspeitos, testemunhas, lesados/vítimas)
- 14+ campos PII por pessoa, fotos (max 5, limpeza EXIF)
- Encriptação PII com Fernet (flag-gated via PII_ENC_KEY)
- Status workflow: rascunho → em_análise → concluído → arquivado

### Patrulha
- Calculadora de estupefacientes (Portaria 94/96)
- Aritmética racional exata (BigInt), 7 substâncias padrão configuráveis
- Classificação consumo/tráfico (limiar 10 dias)

### Estatísticas e Exportação
- Gráficos (barras, linhas, pie) via gifted-charts
- Comparação mensal (6 meses), dashboard
- Exportação PDF, CSV, XLSX
- Backup/restore JSON completo com sync ao servidor

### Infraestrutura
- Cache local (IndexedDB web / FileSystem native), 25MB, 60 entries, 30 dias TTL
- Offline resilience (stale-while-revalidate para GETs)
- Temas dark e light completos (ThemeColors semântico)
- CI/CD automatizado com quality gates (lint, tsc, build, pytest)
- Rate limiting (5/min auth, 60/min GET, 2/min reset)
- Security headers, audit logging, Sentry opcional

## Documentação de referência

- `docs/PROJECT_CONTEXT.md` — Contexto técnico completo (arquitetura, funcionalidades, auditoria, modelos de dados, expansão)
- `docs/ARCHITECTURE.md` — Arquitetura detalhada e fluxos de dados
- `docs/DATABASE.md` — Modelos de dados e índices MongoDB
- `docs/FEATURES.md` — Inventário de funcionalidades
- `docs/ROADMAP.md` — Roadmap técnico (parcialmente desatualizado)

## Regras obrigatórias

- Branch ativa é `master`, não `main`
- Nunca reverter commits sem autorização do utilizador
- Todos os dados isolados por `user_id` — manter em qualquer novo endpoint
- IDs são UUIDs string (`str(uuid.uuid4())`), nunca ObjectId
- Datas em formato `YYYY-MM-DD` em toda a app
- Validação dupla: frontend E backend
- Correr `npm run lint` e `npx tsc --noEmit` antes de entregar
- `PII_ENC_KEY` obrigatória em produção

## Fronteira de persistência

| Dados | Onde vive |
|-------|----------|
| shiftTypes, cycles, shifts, gratifications, gratifiedEntries, occurrences, events | Server (MongoDB) + cache local |
| gratifiedConfig, gratifiedTemplates | Local-only (AsyncStorage) |
| Dados de estupefacientes | Local por utilizador (sem endpoint backend) |
| Classificações de ocorrência | Local (AsyncStorage) |

## Problemas conhecidos

- Fotos base64 diretamente em MongoDB (risco limite BSON 16MB)
- `index.tsx` do calendário com 1332 linhas (candidato a decomposição)
- `audit_logs` sem TTL/cleanup automático
- i18n parcial (só perfil tem PT/EN)
- Sem notificações push
- `bulkUpsertShifts` no dataStore não atualiza estado local após chamada API
- Campos deprecated (`startTime`/`endTime`, `shortLabel`) coexistem com novos (`start_time`/`end_time`, `short_name`)

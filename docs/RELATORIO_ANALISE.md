# Relatório de Análise Completa — Shift Olama (Turnos PSP)

> Data: 2026-12-30 | Fase 1: Investigação e Documentação (sem alterações de código)

---

## 1. Sumário Executivo

O **Shift Olama** (Turnos PSP) é uma aplicação profissional de gestão de turnos, serviços gratificados, ocorrências policiais e ferramentas de patrulha, desenvolvida para agentes da PSP em Portugal. A aplicação funciona em modo dual — web (Vercel) e mobile (Expo Go) — e conta com 258 commits, um backend robusto em FastAPI/MongoDB, e um frontend em React Native/Expo com TypeScript strict.

**Veredicto global**: A aplicação está num estado **funcional e maduro**, com boas práticas de segurança, tipagem e isolamento de dados. Existem 18 problemas identificados (nenhum crítico, 3 de gravidade elevada, 7 médios, 8 baixos) e uma arquitetura bem preparada para expansão modular.

---

## 2. Estado Atual do Projeto

| Aspeto | Estado |
|--------|--------|
| Repositório | `master` branch, 258 commits, HEAD em `2a86b9f` |
| Backend | Funcional, 9 routers, ~51 endpoints, ~71 testes automatizados |
| Frontend | Funcional, 12 ecrãs, 63 componentes, ~7860 linhas de componentes |
| CI/CD | Automatizado (lint → tsc → build → pytest → deploy) |
| Deploy | Frontend: Vercel (static export), Backend: Render (Docker) |
| Base de dados | MongoDB com 10 coleções e índices completos |
| Segurança | Robusta (bcrypt, SHA-256 sessions, Fernet PII, rate limiting, CSRF, audit) |
| Cobertura de testes | Backend: ~71 testes (auth, shifts, cycles, events, gratifications, occurrences, isolamento). Frontend: testes unitários para utils, sem testes de componentes |

---

## 3. Tecnologias Utilizadas

### Backend
| Tecnologia | Versão | Propósito |
|-----------|--------|-----------|
| Python | 3.11 | Runtime |
| FastAPI | 0.115.6 | Framework web async |
| Motor | 3.6.0 | Driver MongoDB async |
| Pydantic | v2 (>=2.10.4) | Validação e serialização |
| bcrypt | 4.2.1 | Hashing de passwords |
| cryptography | >=43.0.0 | Encriptação PII (Fernet) |
| Pillow | >=10.0.0 | Processamento de fotos |
| slowapi | >=0.1.9 | Rate limiting |
| sentry-sdk | >=2.0.0 | Error monitoring (opcional) |
| pytest + pytest-asyncio | >=8.3.4 | Testes automatizados |
| uvicorn | 0.34.0 | ASGI server |

### Frontend
| Tecnologia | Versão | Propósito |
|-----------|--------|-----------|
| React Native | 0.81.5 | Framework UI |
| Expo SDK | 54 | Plataforma cross-platform |
| TypeScript | 5.9.3 | Tipagem (strict mode) |
| React | 19.1.0 | Library de UI |
| Zustand | 5.x | State management |
| expo-router | 6.x | Navegação file-based |
| date-fns | 4.x | Manipulação de datas |
| react-native-gifted-charts | 1.4.74 | Gráficos e visualizações |
| xlsx | 0.18.5 | Exportação Excel |
| lucide-react-native | 1.16.0 | Ícones |

### Infraestrutura
| Tecnologia | Propósito |
|-----------|-----------|
| MongoDB | Base de dados (shiftextra_db) |
| Vercel | Hosting frontend (static export) |
| Render | Hosting backend (Docker) |
| GitHub Actions | CI/CD |

---

## 4. Funcionalidades Implementadas

### 4.1 Autenticação e Gestão de Sessões
- Registo com validação (email, password 8+ chars com maiúscula e dígito)
- Login com sessões sliding (30 dias TTL, renewal automático a cada 12h)
- Bearer token (mobile) + HttpOnly cookie (web) com proteção CSRF
- Gestão de sessões múltiplas (listar, revogar)
- Eliminação de conta com cascade delete total
- Restauração automática de sessão ao abrir a app
- Retry com backoff exponencial em caso de indisponibilidade

### 4.2 Calendário e Turnos
- Calendário mensal com grelha visual colorida por tipo de turno
- 10 feriados nacionais portugueses (fixos + baseados na Páscoa)
- Tipos de turno personalizáveis (nome, abreviatura, cor, horários, working/non-working)
- Modo paint para pintura rápida de múltiplos dias
- Seleção múltipla com operações em lote
- Bulk upsert de turnos
- Ciclos de trabalho repetitivos (padrões de turnos)
- Eventos pessoais (título, data, hora, local, nota)
- Exportação PDF do calendário mensal

### 4.3 Gratificados (Serviços Extraordinários)
- Calendário dedicado de serviços gratificados
- Motor de cálculo parametrizável:
  - Blocos base de 4 horas + frações por hora
  - Distinção pequeno/grande conforme horário
  - Feriados e fins-de-semana = sempre "grande"
  - 3.ª fração converte automaticamente em base
  - Desconto configurável
- Templates reutilizáveis para preenchimento rápido
- Totais anuais com paginação (500 entries/página)
- Exportação CSV mensal e XLSX anual

### 4.4 Gratificações (Rendimentos)
- Registo de gratificações: hora extra, gratificação, prémio
- Valor monetário com validação (0 a 999999.99€)
- Estatísticas mensais e anuais com breakdown por tipo

### 4.5 Ocorrências Policiais
- CRUD completo com workflow de status (rascunho → análise → concluído → arquivado)
- Classificações personalizáveis (armazenadas localmente)
- Pessoas envolvidas (3 papéis: suspeito, testemunha, lesado/vítima):
  - 14+ campos de identificação por pessoa
  - 4 tipos de documento (CC, passaporte, título residência, carta condução)
  - Fotos por pessoa (até 5, com limpeza EXIF)
- Fotos da ocorrência (até 5, validação de formato, 3MB max cada)
- Encriptação PII com Fernet (ativada via PII_ENC_KEY)
- Paginação e filtros por status/classificação

### 4.6 Ferramentas de Patrulha
- Menu centralizado de ferramentas
- Calculadora de estupefacientes (Portaria n.º 94/96):
  - Aritmética racional exata (BigInt) — zero erros de floating point
  - 7 substâncias por defeito (heroína, cocaína, canábis, MDMA, anfetamina)
  - Fórmulas configuráveis por substância
  - Classificação automática consumo/tráfico (limiar: 10 dias)
  - Configuração de substâncias personalizáveis

### 4.7 Estatísticas e Dashboard
- Dashboard com totais mensais e anuais
- Gráficos de barras, linhas e pie (react-native-gifted-charts)
- Comparação dos últimos 6 meses
- Resumo de turnos por tipo
- Distribuição de gratificações por tipo

### 4.8 Perfil e Definições
- Temas: dark (padrão), grid, light
- Idioma: PT/EN (parcial, apenas strings do perfil)
- Gestão de tipos de turno (CRUD, reordenar)
- Templates de gratificado (CRUD)
- Exportação: PDF, CSV, XLSX
- Backup/restore JSON completo com sincronização ao servidor
- Sessões ativas: visualizar e revogar
- Reset de dados por secção ou total
- Eliminação de conta

### 4.9 Dados e Cache
- Cache local bounded: 25MB max, 60 entries, 30 dias TTL
- IndexedDB (web) / expo-file-system (native)
- Optimistic updates com sync em background
- Invalidação automática de cache após mutações
- Proteção multi-tab (web) via StorageEvent
- Offline resilience: stale-while-revalidate para GETs

### 4.10 Pesquisa e Navegação
- Pesquisa global (Ctrl+K / ⌘K)
- Tab bar personalizada: Calendário, Gratificados, Patrulha, Estatísticas, Perfil
- Stack navigation para autenticação
- Bottom sheets para formulários

---

## 5. Arquitetura

### Visão Geral
```
Frontend (React Native + Expo)
    ↓ HTTPS (Bearer token + X-Requested-By)
Backend (FastAPI + Uvicorn)
    ↓ Motor (async)
MongoDB (shiftextra_db, 10 coleções)
```

### Backend
- **Padrão**: API REST stateless com session tokens
- **Routers**: 9 módulos independentes (auth, shifts, cycles, events, gratifications, occurrences, shift_types, stats, misc)
- **Middleware stack**: request context → security headers → CORS
- **Autenticação**: SHA-256 hashed session tokens, sliding expiration, Bearer priority
- **Segurança**: bcrypt passwords, Fernet PII encryption, CSRF protection, rate limiting, audit logging
- **Validação**: Pydantic v2 models com field validators, regex para datas

### Frontend
- **Routing**: expo-router v6 (file-based) com tabs e stack
- **State**: 5 Zustand stores (data, auth, paint, preferences, narcotics) + 2 mini-stores (search, toast)
- **Serviços**: api.ts (fetch wrapper com cache), session.ts (serialized ops), dataCache.ts (IndexedDB/FS)
- **Componentes**: 63 ficheiros, ~7860 linhas total, organizados por domínio (calendar/, occurrence/, ui/)
- **Tema**: tokens semânticos via ThemeColors interface, 3 variações

### Base de Dados
10 coleções MongoDB com índices:
- `users` (email unique), `user_sessions` (session_token unique)
- `shifts` (user_id+date unique), `shift_types` (user_id), `cycles` (user_id)
- `occurrences` (user_id), `gratifications` (user_id+date)
- `gratified_entries` (user_id+date), `events` (user_id+date)
- `audit_logs` (user_id+ts desc)

---

## 6. Problemas Identificados

### Gravidade Elevada (3)

| # | Problema | Impacto | Recomendação |
|---|---------|---------|-------------|
| 1 | Fotos base64 em MongoDB | Documentos podem atingir ~15MB (limite BSON: 16MB) | Migrar para object storage (S3/R2) com referências URL |
| 2 | Listagem de ocorrências devolve fotos | Respostas de dezenas de MB em listagens | Usar projeção MongoDB `{photos: 0}` na listagem |
| 3 | Metro cache possivelmente tracked no Git | Repo inflado com binários | Verificar e limpar com `git rm -r --cached` |

### Gravidade Média (7)

| # | Problema | Impacto |
|---|---------|---------|
| 4 | `index.tsx` calendário com 1332 linhas | Manutenção difícil, re-renders desnecessários |
| 5 | Tipos `any` residuais em `stats.tsx` | Perde benefícios do strict mode |
| 6 | Campos sem `max_length` em alguns models | Input não limitado em ShiftUpdate, CycleCreate |
| 7 | `audit_logs` sem TTL automático | Coleção cresce indefinidamente |
| 8 | `resetCalendarData` incompleto | Não apaga shift types do servidor |
| 9 | `delete_account` sem transação | Dados parcialmente eliminados se falhar a meio |
| 10 | Sem endpoint de password change | Utilizadores não podem alterar password |

### Gravidade Baixa (8)

| # | Problema |
|---|---------|
| 11 | Duplicação de tipos GratifiedEntry/GratifiedEntryApi |
| 12 | Campos deprecated coexistem com novos (shortLabel/short_name, startTime/start_time) |
| 13 | Testes backend sem cobertura de stats, shift_types, health |
| 14 | Sem testes de componentes React |
| 15 | `bulkUpsertShifts` não atualiza estado local |
| 16 | `.gitconfig` na raiz com identidade de AI agent |
| 17 | `cleanup_db.py` apaga dados globalmente (sem filtro user_id) |
| 18 | Dependências dev (pytest, black, mypy) misturadas com runtime em requirements.txt |

---

## 7. Pontos Fortes e Limitações

### Pontos Fortes
1. **Segurança acima da média**: hashing bcrypt, tokens SHA-256, sliding sessions, CSRF, rate limiting, security headers, PII encryption com Fernet, EXIF stripping, audit logging
2. **Isolamento de dados completo**: toda query filtra por `user_id`, testes de isolamento dedicados
3. **Cache inteligente**: sistema local com invalidação por domínio, proteção multi-tab, offline resilience
4. **Tipagem forte end-to-end**: TypeScript strict + Pydantic v2
5. **Motor de cálculo profissional**: gratificados com regras complexas, estupefacientes com aritmética racional exata
6. **CI/CD completo**: lint, type check, build, testes, deploy automático
7. **Dual platform**: mesma codebase para web e mobile
8. **Validação de input robusta**: datas, comprimentos, formatos, fotos

### Limitações
1. **i18n incompleta**: apenas strings do perfil traduzidas (PT/EN)
2. **Sem notificações push**: não implementadas
3. **Sem service worker**: PWA limitada (sem true offline)
4. **Sem background jobs**: impossibilita despesas recorrentes automáticas
5. **Sem migração de schema**: MongoDB schemaless sem versionamento
6. **Fotos em MongoDB**: limitação arquitetural (deveria ser object storage)
7. **Sem password change**: funcionalidade básica em falta

---

## 8. Capacidade de Integração para Novos Módulos

### Avaliação da Arquitetura

A arquitetura modular permite adicionar novos módulos de forma independente sem alterar os existentes. O padrão é claro e repetível:

**Backend**: Modelo Pydantic → Router FastAPI → Índices MongoDB → Testes → Montar em server.py

**Frontend**: Tipos → API service → Store actions → Ecrã → Componentes → Tab (opcional)

### Módulos de Gestão Financeira Pessoal

| Módulo | Viabilidade | Complexidade | Notas |
|--------|------------|-------------|-------|
| Registo de despesas | **Alta** | Baixa | Nova coleção `expenses`, CRUD standard |
| Gestão de rendimentos | **Alta** | Baixa | Pode cruzar com gratificados/gratificações existentes |
| Orçamentos mensais | **Alta** | Média | Nova coleção com target vs actual por categoria |
| Objetivos de poupança | **Alta** | Baixa | Nova coleção com progresso e target |
| Despesas recorrentes | **Média** | Elevada | Necessita sistema de recorrência (cron/scheduler) |
| Estatísticas financeiras | **Alta** | Média | Pode reutilizar infraestrutura de stats e gráficos existente |
| Cruzamento horas×rendimentos×despesas | **Média** | Elevada | Requer joins client-side entre múltiplas coleções |

### Considerações para Expansão
- O `dataStore.ts` (658 linhas) beneficiaria de stores separados por módulo
- O cache local (25MB/60 entries) pode precisar de ajuste com mais dados
- A tab bar com 5 tabs pode precisar de reorganização (drawer, sub-menus)
- Recomenda-se criar um `financeStore.ts` dedicado em vez de expandir o `dataStore.ts`

---

## 9. Ficheiros Mais Importantes

### Backend (ler primeiro)
| Ficheiro | Linhas | Porquê |
|---------|--------|--------|
| `backend/server.py` | ~80 | Entry point, middleware, routers |
| `backend/db.py` | ~150 | MongoDB connection, índices |
| `backend/auth/dependencies.py` | ~110 | Auth logic, session validation |
| `backend/routers/auth.py` | ~200 | Auth endpoints completos |
| `backend/routers/occurrences.py` | ~250 | CRUD mais complexo (persons, photos, PII) |
| `backend/security/crypto.py` | ~100 | PII encryption |

### Frontend (ler primeiro)
| Ficheiro | Linhas | Porquê |
|---------|--------|--------|
| `frontend/src/store/dataStore.ts` | 658 | Store principal, toda a lógica de dados |
| `frontend/src/store/authStore.ts` | 282 | Autenticação e lifecycle |
| `frontend/src/services/api.ts` | 476 | Todas as chamadas API, cache |
| `frontend/src/services/dataCache.ts` | ~300 | Sistema de cache local |
| `frontend/app/_layout.tsx` | ~200 | Root layout, auth guard, data fetch |
| `frontend/app/(tabs)/index.tsx` | 1332 | Ecrã principal do calendário |
| `frontend/src/utils/gratifiedCalc.ts` | ~200 | Motor de cálculo de gratificados |

### Configuração
| Ficheiro | Porquê |
|---------|--------|
| `CLAUDE.md` | Handoff state, regras obrigatórias |
| `docs/PROJECT_CONTEXT.md` | Documentação técnica completa |
| `.github/workflows/deploy.yml` | Pipeline CI/CD |
| `frontend/package.json` | Dependências frontend |
| `backend/requirements.txt` | Dependências backend |

---

## 10. Recomendações Prioritárias

### Prioridade 1 — Corrigir (risco de dados/performance)
1. **Migrar fotos para object storage** (S3/R2/Cloudinary) — resolver limite BSON e performance
2. **Adicionar projeção na listagem de ocorrências** — excluir fotos base64 da listagem
3. **Implementar endpoint de password change** — funcionalidade básica em falta

### Prioridade 2 — Melhorar (qualidade/manutenção)
4. **Decompor `index.tsx` do calendário** — extrair lógica para hooks/componentes menores
5. **Remover tipos `any` residuais** em `stats.tsx`
6. **Adicionar TTL index a `audit_logs`** — evitar crescimento indefinido
7. **Separar dependências dev** do runtime em `requirements-dev.txt`
8. **Corrigir `resetCalendarData`** — incluir reset de shift types no servidor

### Prioridade 3 — Expandir (novas funcionalidades)
9. **Completar i18n** — traduzir toda a app para EN (além do perfil)
10. **Implementar notificações push** via Expo Notifications
11. **Adicionar módulo financeiro** — começar por despesas e rendimentos
12. **Adicionar service worker** para PWA offline completa

### Prioridade 4 — Dívida técnica
13. **Remover campos deprecated** (startTime/endTime, shortLabel)
14. **Unificar tipos duplicados** (GratifiedEntry/GratifiedEntryApi)
15. **Aumentar cobertura de testes** — stats, shift_types, componentes React
16. **Remover `.gitconfig`** da raiz do repositório

---

*Relatório gerado automaticamente. Nenhum código-fonte foi alterado durante esta análise.*

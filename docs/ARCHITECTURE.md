# Penny Architecture

Penny follows a strict 4-layer offline-first architecture:

1. **Presentation Layer** (`src/app/`, `src/components/`) — Screens, modals, navigation, charts, and forms. Screens read memoized derived state from hooks and invoke store actions.
2. **Application & Business Logic Layer** (`src/store/`, `src/hooks/`, `src/services/finance/`, `src/features/validation/`) — Zustand state orchestration, Zod validation, centralized minor-unit financial calculations, insights generation, CSV/JSON portability, local notifications, and biometric app-entry gate.
3. **Data Access Layer** (`src/database/repositories/`) — Strictly parameterized CRUD repositories enforcing clean domain mapping.
4. **Local Persistence Layer** (`src/database/client.ts`, `src/database/migrations/`) — On-device SQLite (`penny.db`) running in WAL mode with `PRAGMA foreign_keys = ON`.

## Database Schema

- `wallets`: Manual accounts (`cash`, `bank`, `ewallet`, `savings`, `other`) with `opening_balance_minor`, icon, color, and `is_archived`.
- `categories`: Default seeded expense (9) and income (6) categories plus user-created custom categories.
- `transactions`: Positive integer `amount_minor`, `type` (`income` | `expense`), `category_id`, `wallet_id`, `transaction_date` (`YYYY-MM-DD`), optional `notes`.
- `budgets`: Monthly category limits (`UNIQUE (category_id, month, year)`) with `alert_80_sent` and `alert_100_sent` deduplication flags.
- `settings`: Singleton configuration row (`id = 1`) holding display currency, locale, date format, theme, week start day, notification preferences, biometric toggle, and onboarding flag.

## Financial Calculation Rules

All monetary values are stored and calculated as integer minor units (100 minor units = 1.00 major unit) to prevent IEEE-754 floating-point drift.

- **Total Balance** = `SUM(active wallets opening_balance_minor) + SUM(income txns in active wallets) - SUM(expense txns in active wallets)`
- **Total Income / Expenses** = Sum of matching transactions within `[startDate, endDate]`
- **Net Savings** = `Total Income - Total Expenses`
- **Budget Remaining** = `budget.amount_minor - SUM(category expense txns in month/year)`

## Optional Sync Boundary

`src/services/sync/syncInterface.ts` defines a clean `SyncProvider` interface defaulting to `LocalOnlySyncProvider` so optional user-hosted or end-to-end encrypted sync could be added later without changing UI or repository contracts.

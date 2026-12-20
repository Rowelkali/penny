# Changelog

All notable changes to **Penny** will be documented in this file.

## [1.0.0] - 2026-12-20

### Added
- Offline-first Expo SDK 58 + React Native + TypeScript architecture with Expo Router (`src/app`).
- Normalized SQLite database (`penny.db`) with foreign keys, CHECK constraints, indexes, transactional migrations, and repository pattern.
- Centralized integer minor-unit financial calculation engine (`src/services/finance/calculations.ts`).
- Home dashboard matching the dark-navy and bright-yellow design system with hero balance card, wallet carousel, quick actions, and grouped recent transactions.
- Full transaction management (create, view, edit, delete with confirmation) with React Hook Form + Zod validation.
- Statistics dashboard with Victory Native Skia donut chart + radial ticks, 2-column category breakdown grid, interactive dual-series monthly trend line chart, and real computed financial insights.
- Monthly category budgets with 80% / 100% local notification alerts and daily spending reminder scheduling.
- Searchable, filterable, sortable transaction history grouped by date or month.
- Financial reports (daily, weekly, monthly, annual, custom) with Income vs. Expense bar chart and savings trends.
- RFC-4180 CSV export and validated JSON backup/restore (merge or replace mode) with native sharing.
- Settings screen with currency selector (PHP default), date format, Deep Navy / OLED Navy theme, week start day, optional biometric app lock, privacy documentation, and double-confirmed data clear.
- 6-step first-time onboarding flow with zero fake demo transactions.
- Automated Jest test suite using real SQLite (`node:sqlite`) covering calculations, persistence, portability, and validation.

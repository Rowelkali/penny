# Penny — Offline-First Personal Finance App

> Take control of your money. Understand your spending. Build better financial habits.

**Penny** is a modern, open-source, **100% offline-first** personal finance mobile application for **Android** and **iOS**. Built with **Expo**, **React Native**, **TypeScript**, **Expo SQLite**, and **Victory Native (Skia)**, Penny keeps all your income, expenses, wallets, budgets, and analytics privately on your device — with zero bank connections, zero accounts, and zero cloud dependency.

---

## Features

- **Home Dashboard**: Prominent total balance summary across active manual wallets, monthly income/expense indicators, net cash-flow delta, horizontally scrollable wallet cards, quick actions, and date-grouped recent transactions.
- **Add / Edit / Delete Transactions**: Fast expense & income entry with exact integer minor-unit math (centavos), React Hook Form + Zod validation, category & wallet selectors, date picker, and notes.
- **Statistics — Categories**: Interactive **Victory Native** Skia donut chart surrounded by radial tick marks, paired with a 2-column grid of category cards showing totals, transaction counts, month-over-month deltas, and progress rings. Supports custom categories with Lucide icons and colors.
- **Statistics — Monthly Spending**: Interactive dual-series line chart (Income vs. Expenses) with touch scrubbing and tappable tooltips across `7D`, `1M`, `3M`, `6M`, `1Y`, and `Custom` ranges, plus computed financial insight cards grounded solely in real SQLite records.
- **Budget Management**: Monthly category limits with real-time spent/remaining progress bars and configurable local notifications at **80%** and **100%** utilization.
- **Transaction History**: Search by title/notes/category, filter by type, category, wallet, and date range, sort by newest/oldest/highest/lowest, and group by date or month.
- **Financial Reports**: Daily, weekly, monthly, annual, and custom reporting periods with Income vs. Expense bar charts, savings trends, and category breakdowns.
- **Data Portability**: Export RFC-4180 **CSV** spreadsheets (with UTF-8 BOM) and full **JSON** backups with Zod schema validation, duplicate detection, and safe **Merge** or **Replace** transactional restores.
- **Privacy & Settings**: Default **PHP (₱)** currency with 10 supported currencies (no silent exchange conversions), custom local **profile picture** (gallery or camera), date formats, Deep Navy / OLED Navy themes, week start day, optional biometric app-entry lock, and full data reset.
- **Guided Onboarding**: 6-step offline setup without registration, email, or fabricated demo transactions.
- **Landing Page & Android APK Build**: Includes a responsive marketing/download site under `landing/` (`npm run landing:serve`) and an `eas.json` `preview` profile (`npm run build:apk`) to build a signed installable Android APK.

---

## Screenshots

> Add real device/emulator screenshots here after building on Android/iOS:
> - `docs/screenshots/dashboard.png` — Home Dashboard
> - `docs/screenshots/categories.png` — Category Spending Donut & Grid
> - `docs/screenshots/monthly.png` — Monthly Spending Trend & Insights

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Expo SDK 58 + React Native 0.88 + TypeScript (strict) |
| Navigation | Expo Router (`src/app`) with custom floating tab bar |
| Persistence | Expo SQLite (WAL mode, foreign keys, migrations, repository pattern) |
| State Management | Zustand |
| Forms & Validation | React Hook Form + Zod |
| Charts | Victory Native (`42.0.1`) + `@shopify/react-native-skia` (`2.14.0`) |
| Icons | Lucide React Native |
| Local Services | `expo-notifications`, `expo-file-system`, `expo-sharing`, `expo-document-picker`, `expo-local-authentication`, `expo-secure-store`, `expo-haptics` |
| Testing | Jest + `ts-jest` + Node 24 built-in `node:sqlite` |

---

## Architecture Overview

```text
src/
├── app/                      # Expo Router screens & modals
│   ├── _layout.tsx           # Fonts, SQLite hydration, onboarding & biometric gate
│   ├── onboarding.tsx        # 6-step first-run experience
│   ├── (tabs)/               # Bottom tabs: Home, Statistics, Settings
│   ├── transaction/          # New modal & Detail/Edit screen
│   ├── transactions.tsx      # Full searchable/filterable history
│   ├── wallets.tsx           # Manual wallet management
│   ├── budgets.tsx           # Monthly category budgets
│   ├── categories.tsx        # Default & custom categories
│   ├── reports.tsx           # Daily/weekly/monthly/annual/custom reports
│   └── notifications.tsx     # Local budget alerts & reminders
├── components/               # Reusable UI, charts, forms, tab bar
├── constants/                # Currencies, default categories, wallet types
├── database/                 # SQLite adapter, migrations, repositories
├── features/validation/      # Zod schemas (forms & JSON backup)
├── hooks/                    # Derived memoized selectors for screens
├── services/
│   ├── finance/              # Centralized minor-unit calculation engine
│   ├── dataPortability/      # CSV export & JSON backup/restore
│   ├── notifications/        # Local-only budget & reminder alerts
│   ├── security/             # Optional biometric app-entry lock
│   └── sync/                 # Optional future SyncProvider interface
├── store/                    # Zustand store backed by SQLite
├── theme/                    # Centralized colors, typography, spacing
├── types/                    # Shared TypeScript interfaces
├── utils/                    # Currency, date, and ID helpers
└── __tests__/                # Automated calculation, SQLite & backup tests
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the database schema and calculation rules, and [docs/SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md) for the storage and backup security model.

---

## Getting Started

### Prerequisites

- **Node.js** 22+ (Node 24+ recommended for `node:sqlite` unit tests)
- **npm** 10+
- Expo Go (or an Android Emulator / iOS Simulator via EAS / local toolchain)

### Installation

```bash
git clone https://github.com/Rowelkali/penny.git
cd penny
npm install
```

### Run Development Server

```bash
npm start
# or platform-specific:
npm run android
npm run ios
```

### Verification Commands

```bash
npm run typecheck       # Strict TypeScript checking
npm test                # Jest suite (calculations, SQLite persistence, CSV/JSON)
npm run verify:bundles  # Production Android + iOS Metro bundle export
npx expo-doctor         # Expo SDK compatibility diagnostics
```

---

## Privacy & Security Summary

- All financial data resides locally inside `penny.db` on your device.
- Penny has **no bank integrations**, **no user accounts**, **no cloud uploads**, **no ads**, and **no analytics SDKs**.
- Optional **biometric locking** protects app entry using Face ID / Touch ID / Android BiometricPrompt — it **does not encrypt** the SQLite database file itself.
- Exported **CSV** and **JSON** backups are unencrypted plaintext files; store them in a safe location.

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

MIT License — see [LICENSE](LICENSE).

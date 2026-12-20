# Contributing to Penny

Thank you for helping improve **Penny**! Here is how to contribute cleanly.

## Local Setup

1. Fork and clone the repository.
2. Install dependencies: `npm install`.
3. Verify the project passes typechecking and tests before making changes:
   ```bash
   npm run typecheck
   npm test
   ```

## Architectural Rules

- **Offline-first**: Never add mandatory cloud services, bank integrations, ads, or trackers.
- **Minor-unit currency math**: Store and compute all monetary values as integer minor units (e.g., centavos). Never use floating-point arithmetic for balances or totals.
- **Separation of concerns**: Keep SQL queries in `src/database/repositories/`, financial calculations in `src/services/finance/calculations.ts`, and screen components focused on presentation.
- **Parameterized SQL**: Always bind user input with `?` placeholders.
- **No fabricated stats**: Empty states must remain honest — never seed fake transactions into user databases.

## Pull Request Checklist

- [ ] `npm run typecheck` exits with `0`
- [ ] `npm test` passes (add tests for new calculations, schema migrations, or export/restore behavior)
- [ ] `npm run verify:bundles` succeeds for Android and iOS when changing dependencies, routes, or native modules
- [ ] Documentation updated if behavior or schema changed

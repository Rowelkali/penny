# Security and Privacy Model

## Core Principles

- **Offline-first & local-only**: Penny operates without internet connectivity. All wallets, categories, transactions, budgets, and settings are stored exclusively in the device's app-private SQLite database (`penny.db`).
- **No external tracking**: Penny contains no bank integrations, no user accounts, no cloud databases, no advertising SDKs, and no telemetry trackers.
- **Parameterized SQL & strict validation**: Every query uses bound parameters (`?`) and all form and backup inputs are validated with Zod before reaching SQLite.

## Biometric App Lock Scope

The optional biometric lock (Face ID / Touch ID / Android BiometricPrompt) serves **solely as an app-entry privacy gate** to deter casual viewing when someone picks up your unlocked phone.

**Important**: Enabling biometric lock **does not encrypt** the underlying `penny.db` SQLite file on disk. Platform-level full-device encryption (iOS Data Protection / Android File-Based Encryption) provides storage-level protection while your device is locked.

## Backup & Export Files

- Exported **CSV** files and **JSON** backups are **unencrypted plaintext files**.
- Store exported backups in a trusted location (for example, an encrypted password manager or private offline drive).
- Restore operations validate the JSON schema and internal foreign keys before writing inside a database transaction, and never overwrite existing records without explicit user confirmation.

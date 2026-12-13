import { neon } from '@neondatabase/serverless';

export type Row = Record<string, unknown>;
export interface Statement { text: string; values?: unknown[] }
export interface Database {
  query(text: string, values?: unknown[]): Promise<Row[]>;
  transaction(statements: Statement[]): Promise<Row[][]>;
}

export function neonDatabase(url: string): Database {
  const sql = neon(url);
  return {
    query: async (text, values = []) => await sql.query(text, values) as Row[],
    transaction: async statements => await sql.transaction(statements.map(s => sql.query(s.text, s.values ?? []))) as Row[][],
  };
}

export const SCHEMA_VERSION = 4;
export const schema: string[] = [
  `CREATE TABLE IF NOT EXISTS mewego_schema_versions (version integer PRIMARY KEY, installed_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS mewego_accounts (
    id uuid PRIMARY KEY, mode text NOT NULL CHECK (mode IN ('test','telegram')),
    telegram_user_id bigint UNIQUE, recovery_hash text UNIQUE NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS mewego_states (
    account_id uuid PRIMARY KEY REFERENCES mewego_accounts(id) ON DELETE CASCADE,
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
    schema_version integer NOT NULL DEFAULT 1, payload jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS mewego_sessions (
    token_hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES mewego_accounts(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS mewego_sessions_account_idx ON mewego_sessions(account_id)`,
  `CREATE INDEX IF NOT EXISTS mewego_sessions_expiry_idx ON mewego_sessions(expires_at)`,
  `CREATE TABLE IF NOT EXISTS mewego_operation_receipts (
    account_id uuid NOT NULL REFERENCES mewego_accounts(id) ON DELETE CASCADE,
    operation_id uuid NOT NULL, request_hash text NOT NULL, revision integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (account_id, operation_id)
  )`,
  `CREATE TABLE IF NOT EXISTS mewego_game_ledger (
    id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES mewego_accounts(id) ON DELETE CASCADE,
    operation_id uuid NOT NULL, habit_id text, local_date date NOT NULL, delta_xp integer NOT NULL, delta_coins integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE mewego_game_ledger ADD COLUMN IF NOT EXISTS habit_id text`,
  `ALTER TABLE mewego_game_ledger DROP CONSTRAINT IF EXISTS mewego_game_ledger_account_id_operation_id_local_date_key`,
  `CREATE UNIQUE INDEX IF NOT EXISTS mewego_game_ledger_op_habit_date_key ON mewego_game_ledger(account_id, operation_id, habit_id, local_date)`,
  `CREATE TABLE IF NOT EXISTS mewego_imports (
    account_id uuid PRIMARY KEY REFERENCES mewego_accounts(id) ON DELETE CASCADE,
    operation_id uuid NOT NULL, source_checksum text NOT NULL, imported_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS mewego_rate_limits (
    bucket text NOT NULL, window_start timestamptz NOT NULL, attempts integer NOT NULL,
    PRIMARY KEY (bucket, window_start)
  )`,
  `CREATE TABLE IF NOT EXISTS mewego_subscriptions (
    account_id uuid PRIMARY KEY REFERENCES mewego_accounts(id) ON DELETE CASCADE,
    active boolean NOT NULL DEFAULT false,
    expires_at timestamptz,
    auto_renew boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS mewego_payments (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES mewego_accounts(id) ON DELETE CASCADE,
    amount_kopeks integer NOT NULL CHECK (amount_kopeks > 0),
    currency text NOT NULL DEFAULT 'RUB',
    status text NOT NULL CHECK (status IN ('pending','succeeded','canceled')),
    invoice_payload text NOT NULL,
    telegram_payment_charge_id text UNIQUE,
    provider_payment_charge_id text,
    created_at timestamptz NOT NULL DEFAULT now(),
    paid_at timestamptz
  )`,
  `CREATE INDEX IF NOT EXISTS mewego_payments_account_idx ON mewego_payments(account_id)`,
  `INSERT INTO mewego_schema_versions(version) VALUES (1) ON CONFLICT DO NOTHING`,
  `INSERT INTO mewego_schema_versions(version) VALUES (2) ON CONFLICT DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS mewego_activation_codes (
    id uuid PRIMARY KEY,
    code text UNIQUE NOT NULL,
    payment_id text UNIQUE,
    status text NOT NULL CHECK (status IN ('pending','paid','redeemed')),
    days integer NOT NULL DEFAULT 30,
    account_id uuid REFERENCES mewego_accounts(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    paid_at timestamptz, redeemed_at timestamptz
  )`,
  `INSERT INTO mewego_schema_versions(version) VALUES (3) ON CONFLICT DO NOTHING`,
  `INSERT INTO mewego_schema_versions(version) VALUES (4) ON CONFLICT DO NOTHING`,
];

export async function migrateDatabase(db: Database) {
  await db.transaction([
    { text: 'SELECT pg_advisory_xact_lock(617405281)' },
    ...schema.map(text => ({ text })),
  ]);
}

let productionDb: Database | undefined;
let migration: Promise<void> | undefined;
export async function configuredDatabase(): Promise<Database> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_NOT_CONFIGURED');
  productionDb ??= neonDatabase(url);
  migration ??= migrateDatabase(productionDb).catch(error => { migration = undefined; throw error; });
  await migration;
  return productionDb;
}

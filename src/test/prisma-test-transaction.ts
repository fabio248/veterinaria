/**
 * TEST-ONLY isolation for integration tests that call services using the
 * app's global `prisma` client (src/lib/prisma.ts). Production code is not
 * touched: a test file replaces `@/lib/prisma` with `router.client`.
 *
 * How writes stay inside veterinaria_test and are never committed:
 *   1. `withRollback(fn)` opens ONE real interactive transaction and always
 *      rolls it back (it throws TestRollback at the end; any error thrown by
 *      `fn` rolls it back too and is rethrown).
 *   2. While it is open, every property of `router.client` resolves on that
 *      transaction, so all queries run on its connection.
 *   3. Services write through runAudited(), which calls `prisma.$transaction`.
 *      On a Prisma 7 transaction client that is a NESTED transaction: Prisma
 *      opens a SAVEPOINT on the same driver transaction (commit = RELEASE,
 *      rollback = ROLLBACK TO SAVEPOINT). Verified against veterinaria_test
 *      (read-only probe, and the "savepoint" integration tests): same backend
 *      pid and transaction id, and a failure inside rolls back to the
 *      savepoint only. Everything is discarded when the outer one rolls back.
 *   4. With no test transaction open, every write entry point of
 *      `router.client` REJECTS: `$transaction`, `$executeRaw`,
 *      `$executeRawUnsafe` and each model's create / update / upsert / delete
 *      methods. Reads (find*, count, aggregate, groupBy, $queryRaw) still work,
 *      e.g. to prove afterwards that nothing persisted.
 *   5. Only one withRollback can be active per router. The flag is set
 *      synchronously on entry, so concurrent calls (e.g. `it.concurrent`) fail
 *      loudly instead of sharing a transaction. Each test file gets its own
 *      module instance (Vitest isolation) and the clinical config runs files
 *      one at a time.
 *
 * The database target itself is guarded by src/test/clinical-db-env.ts.
 */

/** Thrown at the end of every withRollback transaction to force the rollback. */
export class TestRollback extends Error {}

export const OUTSIDE_ROLLBACK_MESSAGE =
  "Test isolation: write attempted outside withRollback(); refusing to run a write that would commit.";
export const CONCURRENT_ROLLBACK_MESSAGE =
  "Test isolation: another withRollback() is already active; transactions can't be nested or run concurrently.";

/** Client-level write entry points. */
const CLIENT_WRITE_METHODS = new Set<PropertyKey>(["$transaction", "$executeRaw", "$executeRawUnsafe"]);

/** Model delegate methods that write. */
const MODEL_WRITE_METHODS = new Set<PropertyKey>([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "upsert",
  "delete",
  "deleteMany",
]);

/** Anything with Prisma's `$transaction` (parameters left open so real clients and fakes both fit). */
type TransactionCapable = { $transaction: (fn: never, options?: never) => Promise<unknown> };

/** The interactive transaction client of `Client`. */
export type TransactionOf<Client extends TransactionCapable> = Parameters<
  Extract<Parameters<Client["$transaction"]>[0], (...args: never[]) => unknown>
>[0];

function refuse(): Promise<never> {
  return Promise.reject(new Error(OUTSIDE_ROLLBACK_MESSAGE));
}

/** A model delegate whose write methods reject (reads pass through). */
function readOnlyDelegate(delegate: object): object {
  return new Proxy(delegate, {
    get(target, property) {
      if (MODEL_WRITE_METHODS.has(property)) return refuse;
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export function createTransactionRouter<Client extends TransactionCapable>(real: Client) {
  let current: object | null = null;
  let active = false;

  const client = new Proxy(real, {
    get(target, property) {
      if (current === null) {
        if (CLIENT_WRITE_METHODS.has(property)) return refuse;
        const value = Reflect.get(target, property);
        if (typeof value === "function") return value.bind(target);
        // Model delegates (prisma.consultation, ...) are objects with a findMany method.
        if (value !== null && typeof value === "object" && typeof (value as { findMany?: unknown }).findMany === "function") {
          return readOnlyDelegate(value);
        }
        return value;
      }
      const value = Reflect.get(current, property);
      return typeof value === "function" ? value.bind(current) : value;
    },
  });

  /** The real client's interactive $transaction, bound to it. */
  const begin = real.$transaction.bind(real) as unknown as (
    fn: (tx: TransactionOf<Client>) => Promise<unknown>,
    options?: { timeout?: number },
  ) => Promise<unknown>;

  /** Runs `fn` inside a transaction that is always rolled back. Rethrows anything else. */
  async function withRollback(fn: (tx: TransactionOf<Client>) => Promise<void>, timeout = 60_000): Promise<void> {
    if (active) throw new Error(CONCURRENT_ROLLBACK_MESSAGE);
    active = true;
    try {
      const outcome = await begin(
        async (tx: TransactionOf<Client>) => {
          current = tx as object;
          try {
            await fn(tx);
          } finally {
            current = null;
          }
          throw new TestRollback();
        },
        { timeout },
      ).catch((error: unknown) => error);
      if (!(outcome instanceof TestRollback)) throw outcome;
    } finally {
      current = null;
      active = false;
    }
  }

  return { client, withRollback, isOpen: () => current !== null, isActive: () => active };
}

/** Unit tests of the test-only transaction router, with a fake client. No database. */
import { describe, expect, it, vi } from "vitest";
import {
  CONCURRENT_ROLLBACK_MESSAGE,
  createTransactionRouter,
  OUTSIDE_ROLLBACK_MESSAGE,
  TestRollback,
} from "./prisma-test-transaction";

function fakeDelegate(source: string) {
  return {
    findMany: vi.fn(async () => [`${source}-rows`]),
    count: vi.fn(async () => 0),
    create: vi.fn(async () => `${source}-created`),
    update: vi.fn(async () => `${source}-updated`),
    deleteMany: vi.fn(async () => `${source}-deleted`),
  };
}

function fakeClient() {
  const log: string[] = [];
  const tx = {
    name: "tx",
    consultation: fakeDelegate("tx"),
    query: vi.fn(async () => "from-tx"),
    $executeRaw: vi.fn(async () => 1),
    $transaction: vi.fn(async (fn: (inner: unknown) => Promise<unknown>) => {
      log.push("savepoint");
      return fn(tx);
    }),
  };
  const real = {
    name: "real",
    consultation: fakeDelegate("real"),
    query: vi.fn(async () => "from-real"),
    $queryRaw: vi.fn(async () => [{ ok: 1 }]),
    $executeRaw: vi.fn(async () => 1),
    $executeRawUnsafe: vi.fn(async () => 1),
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => {
      log.push("begin");
      try {
        const result = await fn(tx);
        log.push("commit");
        return result;
      } catch (error) {
        log.push("rollback");
        throw error;
      }
    }),
  };
  return { real, tx, log };
}

describe("outside withRollback: every write is refused, reads pass", () => {
  it("refuses $transaction, $executeRaw and $executeRawUnsafe", async () => {
    const { real } = fakeClient();
    const { client } = createTransactionRouter(real);
    await expect(client.$transaction(async () => "write")).rejects.toThrow(OUTSIDE_ROLLBACK_MESSAGE);
    await expect(client.$executeRaw()).rejects.toThrow(OUTSIDE_ROLLBACK_MESSAGE);
    await expect(client.$executeRawUnsafe()).rejects.toThrow(OUTSIDE_ROLLBACK_MESSAGE);
    expect(real.$transaction).not.toHaveBeenCalled();
    expect(real.$executeRaw).not.toHaveBeenCalled();
  });

  it("refuses model writes but allows model reads and raw queries", async () => {
    const { real } = fakeClient();
    const { client } = createTransactionRouter(real);
    await expect(client.consultation.create()).rejects.toThrow(OUTSIDE_ROLLBACK_MESSAGE);
    await expect(client.consultation.update()).rejects.toThrow(OUTSIDE_ROLLBACK_MESSAGE);
    await expect(client.consultation.deleteMany()).rejects.toThrow(OUTSIDE_ROLLBACK_MESSAGE);
    expect(real.consultation.create).not.toHaveBeenCalled();
    await expect(client.consultation.findMany()).resolves.toEqual(["real-rows"]);
    await expect(client.$queryRaw()).resolves.toEqual([{ ok: 1 }]);
    await expect(client.query()).resolves.toBe("from-real");
  });
});

describe("inside withRollback", () => {
  it("routes everything, including writes and nested $transaction, to the test transaction, then rolls back", async () => {
    const { real, tx, log } = fakeClient();
    const { client, withRollback, isOpen } = createTransactionRouter(real);

    await withRollback(async () => {
      expect(isOpen()).toBe(true);
      expect(client.name).toBe("tx");
      await expect(client.consultation.create()).resolves.toBe("tx-created");
      await expect(client.$executeRaw()).resolves.toBe(1);
      await expect(client.$transaction(async (inner: unknown) => inner)).resolves.toBe(tx);
    });

    expect(log).toEqual(["begin", "savepoint", "rollback"]);
    expect(real.consultation.create).not.toHaveBeenCalled();
    expect(isOpen()).toBe(false);
    expect(client.name).toBe("real");
  });

  it("never reports success: TestRollback is swallowed only as the expected outcome", async () => {
    const { real } = fakeClient();
    const { withRollback } = createTransactionRouter(real);
    await expect(withRollback(async () => undefined)).resolves.toBeUndefined();
    expect(new TestRollback()).toBeInstanceOf(Error);
  });
});

describe("cleanup after errors", () => {
  it("rolls back, rethrows, and resets the state so the next test starts clean", async () => {
    const { real, log } = fakeClient();
    const { client, withRollback, isOpen, isActive } = createTransactionRouter(real);
    const failure = new Error("assertion failed");

    await expect(
      withRollback(async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(log).toEqual(["begin", "rollback"]);
    expect(isOpen()).toBe(false);
    expect(isActive()).toBe(false);
    await expect(client.consultation.create()).rejects.toThrow(OUTSIDE_ROLLBACK_MESSAGE);

    await expect(withRollback(async () => undefined)).resolves.toBeUndefined();
  });

  it("resets the state when the transaction itself fails to start", async () => {
    const { real } = fakeClient();
    real.$transaction.mockRejectedValueOnce(new Error("could not connect"));
    const { withRollback, isActive, isOpen } = createTransactionRouter(real);
    await expect(withRollback(async () => undefined)).rejects.toThrow("could not connect");
    expect(isActive()).toBe(false);
    expect(isOpen()).toBe(false);
  });
});

describe("concurrency", () => {
  it("rejects a second withRollback while one is active, even before the first has begun", async () => {
    const { real } = fakeClient();
    const { withRollback, isActive } = createTransactionRouter(real);

    let release!: () => void;
    const first = withRollback(() => new Promise<void>((resolve) => (release = resolve)));
    expect(isActive()).toBe(true); // set synchronously on entry
    await expect(withRollback(async () => undefined)).rejects.toThrow(CONCURRENT_ROLLBACK_MESSAGE);

    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    release();
    await expect(first).resolves.toBeUndefined();
    expect(isActive()).toBe(false);
  });

  it("rejects nesting", async () => {
    const { real } = fakeClient();
    const { withRollback } = createTransactionRouter(real);
    await expect(
      withRollback(async () => {
        await withRollback(async () => undefined);
      }),
    ).rejects.toThrow(CONCURRENT_ROLLBACK_MESSAGE);
  });
});

import { err, ok, Result } from "./result.js";
import { Prisma, PrismaClient } from "../../prisma/client/client.js";

export class Rollback<const E> {
  readonly _tag = 'rollback'; // stops ordinary objects with `reason` from matching
  constructor(readonly reason: E) {}
}

export const rollback = <const E>(reason: E) => new Rollback(reason);
type RollbackFn = typeof rollback;

export class UnexpectedDbError extends Error {
  readonly _tag = 'UnexpectedDbError';
  constructor(readonly originalError: unknown) {
    super('Unexpected database error');
    this.name = 'UnexpectedDbError';
  }
}

type Success<R> = Exclude<R, Rollback<unknown>>;
type Reason<R> = Extract<R, Rollback<unknown>>['reason'];

export async function transactionWithRollback<R>(
  db: PrismaClient,
  work: (tx: Prisma.TransactionClient, rollback: RollbackFn) => Promise<R>,
): Promise<Result<Success<R>, Reason<R> | UnexpectedDbError>> {
  try {
    const data = await db.$transaction(async tx => {
      const result = await work(tx, rollback); // passed in here
      if (result instanceof Rollback) throw result;
      return result as Success<R>;
    });
    return ok(data);
  } catch (error) {
    if (error instanceof Rollback) {
      return err(error.reason as Reason<R>);
    }
    return err(new UnexpectedDbError(error));
  }
}

/**
 * Errors thrown by the audited helpers for versioned writes (expectedVersion).
 * They are raised before any failing SQL, so the transaction stays usable
 * and the caller decides whether to roll back.
 */

export class AuditedRecordNotFoundError extends Error {
  constructor(
    readonly model: string,
    readonly id: string,
  ) {
    super(`${model} ${id} not found`);
    this.name = "AuditedRecordNotFoundError";
  }
}

export class AuditedRecordDeactivatedError extends Error {
  constructor(
    readonly model: string,
    readonly id: string,
  ) {
    super(`${model} ${id} is deactivated`);
    this.name = "AuditedRecordDeactivatedError";
  }
}

/** Someone else saved the record since it was read. */
export class StaleVersionError extends Error {
  constructor(
    readonly model: string,
    readonly id: string,
    readonly expectedVersion: number,
    readonly currentVersion: number,
  ) {
    super(`${model} ${id} is at version ${currentVersion}, expected ${expectedVersion}`);
    this.name = "StaleVersionError";
  }
}

import type { ErrorCode } from '@qrm/shared'

export class GameError extends Error {
  readonly code: ErrorCode
  constructor(code: ErrorCode) {
    super(code)
    this.code = code
  }
}

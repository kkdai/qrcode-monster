import type { ErrorCode } from '@qrm/shared'

export class GameError extends Error {
  readonly code: ErrorCode
  readonly monsters?: string[]
  constructor(code: ErrorCode, monsters?: string[]) {
    super(code)
    this.code = code
    if (monsters) this.monsters = monsters
  }
}

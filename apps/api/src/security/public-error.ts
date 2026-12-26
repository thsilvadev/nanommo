import { HttpException, Logger } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';

const logger = new Logger('PublicError');
/** Our own refusals: NOT_IN_TOWN, INVALID_TARGET… */
const CODE = /^[A-Z][A-Z0-9_]{2,60}$/;
export const GENERIC_ERROR = 'Something went wrong. Please try again.';

/**
 * What a socket client may be told about an error (REST has Nest's own filter): our refusals as written, anything else
 * (SQL, a stack, a file path) only as a generic sentence, with the detail in the private log.
 */
export function publicErrorMessage(error: unknown): string {
  if (error instanceof HttpException || error instanceof WsException) return error.message;
  const message = error instanceof Error ? error.message : String(error);
  if (CODE.test(message)) return message;
  logger.error(`Hidden from the client: ${error instanceof Error ? error.stack ?? message : message}`);
  return GENERIC_ERROR;
}

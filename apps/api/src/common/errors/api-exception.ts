import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";

type ApiErrorBody = {
  error: string;
  message: string;
  details?: unknown;
};

export function badRequest(code: string, message: string) {
  return new BadRequestException({
    error: code,
    message,
  } satisfies ApiErrorBody);
}

export function conflict(code: string, message: string) {
  return new ConflictException({ error: code, message } satisfies ApiErrorBody);
}

export function conflictWithDetails(
  code: string,
  message: string,
  details: unknown,
) {
  return new ConflictException({
    error: code,
    message,
    details,
  } satisfies ApiErrorBody);
}

export function notFound(code: string, message: string) {
  return new NotFoundException({ error: code, message } satisfies ApiErrorBody);
}

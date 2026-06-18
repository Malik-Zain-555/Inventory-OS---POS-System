import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import type { Request, Response } from "express";

import { Prisma } from "../../generated/prisma/client";

type ErrorResponse = {
  message?: string | string[];
  error?: string;
  details?: unknown;
};

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();
    const isHttpException = exception instanceof HttpException;
    const prismaStatus = this.prismaStatus(exception);
    const status = isHttpException
      ? exception.getStatus()
      : (prismaStatus ?? HttpStatus.INTERNAL_SERVER_ERROR);
    const exceptionResponse = isHttpException
      ? exception.getResponse()
      : this.prismaResponse(exception);
    const payload: ErrorResponse =
      typeof exceptionResponse === "string"
        ? { message: exceptionResponse }
        : (exceptionResponse as ErrorResponse);

    response.status(status).json({
      error: {
        code: payload.error
          ? payload.error.toUpperCase().replaceAll(" ", "_")
          : HttpStatus[status],
        message: payload.message ?? "Request failed",
        ...(payload.details !== undefined ? { details: payload.details } : {}),
        path: request.url,
        timestamp: new Date().toISOString(),
      },
    });
  }

  private prismaStatus(exception: unknown): number | undefined {
    if (!(exception instanceof Prisma.PrismaClientKnownRequestError)) {
      return undefined;
    }

    if (exception.code === "P2002") {
      return HttpStatus.CONFLICT;
    }

    if (["P2003", "P2025"].includes(exception.code)) {
      return HttpStatus.BAD_REQUEST;
    }

    return undefined;
  }

  private prismaResponse(exception: unknown): ErrorResponse {
    if (!(exception instanceof Prisma.PrismaClientKnownRequestError)) {
      return { message: "Internal server error" };
    }

    if (exception.code === "P2002") {
      return {
        error: "RESOURCE_ALREADY_EXISTS",
        message: "A resource with these unique values already exists",
      };
    }

    if (exception.code === "P2003") {
      return {
        error: "RESOURCE_IN_USE",
        message: "The resource is referenced by another record",
      };
    }

    if (exception.code === "P2025") {
      return {
        error: "RESOURCE_NOT_FOUND",
        message: "The requested resource was not found",
      };
    }

    return { message: "Internal server error" };
  }
}

import { INestApplication, ValidationPipe } from "@nestjs/common";

import { HttpExceptionFilter } from "./common/filters/http-exception.filter";

export function configureApplication(
  app: INestApplication,
  corsOrigins: string[] = [],
): void {
  app.setGlobalPrefix("api/v1");
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableCors({
    origin: corsOrigins.includes("*")
      ? true
      : corsOrigins.length > 0
        ? corsOrigins
        : false,
    credentials: true,
  });
  app.enableShutdownHooks();
}

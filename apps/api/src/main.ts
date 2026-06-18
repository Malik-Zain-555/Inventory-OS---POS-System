import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";

import { AppModule } from "./app.module";
import { configureApplication } from "./app.setup";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const rawOrigins = configService
    .get<string>("CORS_ORIGINS", "*")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  configureApplication(app, rawOrigins.length ? rawOrigins : ["*"]);

  const port = process.env.PORT || configService.get<number>("PORT", 3000);
  await app.listen(port, "0.0.0.0");
}

void bootstrap().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Inventory OS API failed to start: ${message}`);
  process.exit(1);
});

type Environment = Record<string, unknown>;

function requiredString(
  config: Environment,
  key: string,
  minimumLength = 1,
): string {
  const value = config[key];

  if (typeof value !== "string" || value.trim().length < minimumLength) {
    throw new Error(
      `${key} must be a string with at least ${minimumLength} characters`,
    );
  }

  return value.trim();
}

function positiveInteger(
  config: Environment,
  key: string,
  fallback: number,
): number {
  const rawValue = config[key] ?? fallback;
  const value = Number(rawValue);

  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${key} must be a positive integer`);
  }

  return value;
}

export function validateEnvironment(config: Environment): Environment {
  const nodeEnv = String(config.NODE_ENV ?? "development");

  if (!["development", "test", "production"].includes(nodeEnv)) {
    throw new Error("NODE_ENV must be development, test, or production");
  }

  const databaseUrl = requiredString(config, "DATABASE_URL");
  let parsedDatabaseUrl: URL;

  try {
    parsedDatabaseUrl = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL");
  }

  if (!["postgres:", "postgresql:"].includes(parsedDatabaseUrl.protocol)) {
    throw new Error("DATABASE_URL must use postgres:// or postgresql://");
  }

  return {
    ...config,
    NODE_ENV: nodeEnv,
    PORT: positiveInteger(config, "PORT", 3000),
    DATABASE_URL: databaseUrl,
    JWT_ACCESS_SECRET: requiredString(config, "JWT_ACCESS_SECRET", 32),
    JWT_REFRESH_SECRET: requiredString(config, "JWT_REFRESH_SECRET", 32),
    JWT_ACCESS_TTL_SECONDS: positiveInteger(
      config,
      "JWT_ACCESS_TTL_SECONDS",
      900,
    ),
    JWT_REFRESH_TTL_SECONDS: positiveInteger(
      config,
      "JWT_REFRESH_TTL_SECONDS",
      2_592_000,
    ),
    CORS_ORIGINS: String(config.CORS_ORIGINS ?? ""),
  };
}

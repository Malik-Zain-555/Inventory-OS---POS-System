import { validateEnvironment } from "./env.validation";

const validConfig = {
  DATABASE_URL: "postgresql://user:password@localhost:5432/inventory_os",
  JWT_ACCESS_SECRET: "a".repeat(32),
  JWT_REFRESH_SECRET: "b".repeat(32),
};

describe("validateEnvironment", () => {
  it("applies safe numeric defaults", () => {
    const result = validateEnvironment(validConfig);

    expect(result.PORT).toBe(3000);
    expect(result.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(result.JWT_REFRESH_TTL_SECONDS).toBe(2_592_000);
  });

  it("rejects short JWT secrets", () => {
    expect(() =>
      validateEnvironment({
        ...validConfig,
        JWT_ACCESS_SECRET: "too-short",
      }),
    ).toThrow("JWT_ACCESS_SECRET");
  });

  it("rejects non-PostgreSQL database URLs", () => {
    expect(() =>
      validateEnvironment({
        ...validConfig,
        DATABASE_URL: "mysql://user:password@localhost:3306/inventory_os",
      }),
    ).toThrow("DATABASE_URL must use postgres:// or postgresql://");
  });
});

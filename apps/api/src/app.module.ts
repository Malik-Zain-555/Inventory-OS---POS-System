import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { AppController } from "./app.controller";
import { validateEnvironment } from "./config/env.validation";
import { PrismaModule } from "./database/prisma.module";
import { AuditModule } from "./modules/audit/audit.module";
import { AuthModule } from "./modules/auth/auth.module";
import { CategoriesModule } from "./modules/categories/categories.module";
import { CustomersModule } from "./modules/customers/customers.module";
import { DevicesModule } from "./modules/devices/devices.module";
import { InventoryModule } from "./modules/inventory/inventory.module";
import { ProductsModule } from "./modules/products/products.module";
import { ReportsModule } from "./modules/reports/reports.module";
import { SalesModule } from "./modules/sales/sales.module";
import { SettingsModule } from "./modules/settings/settings.module";
import { StoreAccessModule } from "./modules/store-access/store-access.module";
import { SuppliersModule } from "./modules/suppliers/suppliers.module";
import { UsersModule } from "./modules/users/users.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnvironment,
    }),
    PrismaModule,
    AuditModule,
    AuthModule,
    UsersModule,
    CategoriesModule,
    CustomersModule,
    DevicesModule,
    SuppliersModule,
    ProductsModule,
    InventoryModule,
    SalesModule,
    ReportsModule,
    SettingsModule,
    StoreAccessModule,
  ],
  controllers: [AppController],
})
export class AppModule {}

import { Module } from "@nestjs/common";

import { StoreAccessController } from "./store-access.controller";
import { StoreAccessService } from "./store-access.service";

@Module({
  controllers: [StoreAccessController],
  providers: [StoreAccessService],
})
export class StoreAccessModule {}

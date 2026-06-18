ALTER TABLE "Product"
  ADD CONSTRAINT "Product_purchasePrice_nonnegative" CHECK ("purchasePrice" >= 0),
  ADD CONSTRAINT "Product_salePrice_nonnegative" CHECK ("salePrice" >= 0),
  ADD CONSTRAINT "Product_stockQuantity_nonnegative" CHECK ("stockQuantity" >= 0),
  ADD CONSTRAINT "Product_minimumStock_nonnegative" CHECK ("minimumStock" >= 0);

ALTER TABLE "ProductBatch"
  ADD CONSTRAINT "ProductBatch_initialQuantity_nonnegative" CHECK ("initialQuantity" >= 0),
  ADD CONSTRAINT "ProductBatch_quantityOnHand_nonnegative" CHECK ("quantityOnHand" >= 0),
  ADD CONSTRAINT "ProductBatch_purchasePrice_nonnegative" CHECK ("purchasePrice" >= 0);

ALTER TABLE "StockMovement"
  ADD CONSTRAINT "StockMovement_quantityDelta_nonzero" CHECK ("quantityDelta" <> 0),
  ADD CONSTRAINT "StockMovement_quantityAfter_nonnegative" CHECK ("quantityAfter" >= 0),
  ADD CONSTRAINT "StockMovement_batchQuantityAfter_nonnegative" CHECK ("batchQuantityAfter" >= 0);

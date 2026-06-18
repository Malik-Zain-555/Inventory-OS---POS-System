import type { Product } from "../types/api";
import { StatusTag } from "./ui/status-tag";

export function ProductStatus({ product }: { product: Product }) {
  if (product.syncStatus === "CONFLICT") {
    return <StatusTag tone="danger">Sync conflict</StatusTag>;
  }

  if (product.syncStatus === "PENDING") {
    return <StatusTag tone="warning">Pending sync</StatusTag>;
  }

  const stock = Number(product.stockQuantity);
  const minimum = Number(product.minimumStock);

  if (stock <= 0) {
    return <StatusTag tone="danger">Out of stock</StatusTag>;
  }

  if (minimum > 0 && stock <= minimum) {
    return <StatusTag tone="warning">Low stock</StatusTag>;
  }

  return <StatusTag tone="success">In stock</StatusTag>;
}

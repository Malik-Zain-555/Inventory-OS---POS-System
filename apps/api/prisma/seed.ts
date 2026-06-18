import "dotenv/config";
import * as argon2 from "argon2";
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";
import {
  Role,
  StockMovementType,
  UserStatus,
} from "../src/generated/prisma/enums";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to seed the database");
}

const adapter = new PrismaPg({ connectionString: databaseUrl });
const prisma = new PrismaClient({ adapter });

type SeedProduct = {
  name: string;
  brand: string;
  sku: string;
  barcode: string;
  category: string;
  purchasePrice: number;
  salePrice: number;
  stock: number;
  minimumStock: number;
  trackExpiry: boolean;
  expiryInDays?: number;
  batchNumber: string;
};

type SeedStore = {
  name: string;
  slug: string;
  storeCode: string;
  businessType: string;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  currency: string;
  receiptFooterText: string;
  categories: [string, string][];
  supplier: {
    name: string;
    contactName: string;
    phone: string;
    email: string;
  };
  customers: {
    name: string;
    phone: string;
    address: string;
    notes: string;
    creditDue: number;
  }[];
  products: SeedProduct[];
};

async function main(): Promise<void> {
  const sharedPassword = process.env.SEED_ADMIN_PASSWORD ?? "ChangeMe123!";

  if (sharedPassword.length < 10) {
    throw new Error("SEED_ADMIN_PASSWORD must be at least 10 characters");
  }

  const stores: SeedStore[] = [
    {
      name: process.env.SEED_STORE_NAME ?? "Pet Store",
      slug: "pet-store",
      storeCode: "PET-STORE",
      businessType: "Pet Supplies",
      adminName: process.env.SEED_ADMIN_NAME ?? "Pet Store Owner",
      adminEmail: (
        process.env.SEED_ADMIN_EMAIL ?? "admin@inventory-os.local"
      )
        .trim()
        .toLowerCase(),
      adminPassword: sharedPassword,
      currency: process.env.SEED_CURRENCY ?? "USD",
      receiptFooterText:
        process.env.SEED_RECEIPT_FOOTER_TEXT ??
        "Thank you for shopping with Pet Store.",
      categories: [
        ["Pet Food", "Food, treats, and nutrition products"],
        ["Toys", "Toys and enrichment products"],
        ["Grooming", "Shampoo, brushes, and hygiene products"],
      ],
      supplier: {
        name: "Paws Wholesale",
        contactName: "Nadia Khan",
        phone: "+1 555 014 8820",
        email: "orders@pawswholesale.example",
      },
      customers: [
        {
          name: "Maya Chen",
          phone: "+1 555 010 3401",
          address: "12 Market Street",
          notes: "Buys monthly food supplies for two dogs.",
          creditDue: 0,
        },
        {
          name: "Happy Tails Grooming",
          phone: "+1 555 010 8844",
          address: "Corner Plaza, Unit 4",
          notes: "Business customer. Credit terms placeholder only.",
          creditDue: 42.5,
        },
      ],
      products: [
        {
          name: "Grain-Free Dog Food 5kg",
          brand: "Pawsome",
          sku: "PET-DOGFOOD-5KG",
          barcode: "200000000001",
          category: "Pet Food",
          purchasePrice: 18.5,
          salePrice: 29.99,
          stock: 12,
          minimumStock: 6,
          trackExpiry: true,
          expiryInDays: 120,
          batchNumber: "PET-FOOD-01",
        },
        {
          name: "Salmon Cat Treats 120g",
          brand: "KittyCrave",
          sku: "PET-CATTREAT-120",
          barcode: "200000000002",
          category: "Pet Food",
          purchasePrice: 2.25,
          salePrice: 4.99,
          stock: 24,
          minimumStock: 10,
          trackExpiry: true,
          expiryInDays: 45,
          batchNumber: "PET-TREAT-01",
        },
        {
          name: "Gentle Flea Shampoo 500ml",
          brand: "CleanCoat",
          sku: "PET-SHAMPOO-500",
          barcode: "200000000003",
          category: "Grooming",
          purchasePrice: 5.4,
          salePrice: 9.99,
          stock: 8,
          minimumStock: 5,
          trackExpiry: false,
          batchNumber: "PET-GROOM-01",
        },
      ],
    },
    {
      name: "Electronics Store",
      slug: "electronics-store",
      storeCode: "ELECTRONICS-STORE",
      businessType: "Electronics Retail",
      adminName: "Electronics Store Owner",
      adminEmail: (
        process.env.SEED_ELECTRONICS_ADMIN_EMAIL ??
        "electronics-admin@inventory-os.local"
      )
        .trim()
        .toLowerCase(),
      adminPassword:
        process.env.SEED_ELECTRONICS_ADMIN_PASSWORD ?? sharedPassword,
      currency: process.env.SEED_ELECTRONICS_CURRENCY ?? "USD",
      receiptFooterText:
        process.env.SEED_ELECTRONICS_RECEIPT_FOOTER_TEXT ??
        "Thank you for shopping with Electronics Store.",
      categories: [
        ["Accessories", "Cables, chargers, and add-ons"],
        ["Mobile", "Phones and mobile devices"],
        ["Computers", "Computing peripherals and hardware"],
      ],
      supplier: {
        name: "Circuit Wholesale",
        contactName: "Omar Reyes",
        phone: "+1 555 017 2200",
        email: "orders@circuitwholesale.example",
      },
      customers: [
        {
          name: "Apex Office",
          phone: "+1 555 012 4500",
          address: "88 Business Park",
          notes: "Bulk accessory buyer.",
          creditDue: 0,
        },
        {
          name: "Noah Williams",
          phone: "+1 555 019 7788",
          address: "7 Elm Avenue",
          notes: "Interested in warranty add-ons.",
          creditDue: 0,
        },
      ],
      products: [
        {
          name: "USB-C Fast Charging Cable 2m",
          brand: "VoltLine",
          sku: "ELEC-USBC-2M",
          barcode: "300000000001",
          category: "Accessories",
          purchasePrice: 3.2,
          salePrice: 8.99,
          stock: 50,
          minimumStock: 15,
          trackExpiry: false,
          batchNumber: "ELEC-CABLE-01",
        },
        {
          name: "Wireless Mouse",
          brand: "ClickPro",
          sku: "ELEC-MOUSE-WL",
          barcode: "300000000002",
          category: "Computers",
          purchasePrice: 9.75,
          salePrice: 18.5,
          stock: 18,
          minimumStock: 8,
          trackExpiry: false,
          batchNumber: "ELEC-MOUSE-01",
        },
        {
          name: "Power Bank 10000mAh",
          brand: "VoltLine",
          sku: "ELEC-PBANK-10K",
          barcode: "300000000003",
          category: "Mobile",
          purchasePrice: 13.5,
          salePrice: 24.99,
          stock: 10,
          minimumStock: 6,
          trackExpiry: false,
          batchNumber: "ELEC-PBANK-01",
        },
      ],
    },
  ];

  for (const store of stores) {
    await seedStore(store);
  }

  console.log(
    `Seeded ${stores.length} stores. Default login: ${stores[0].adminEmail} / ${sharedPassword}`,
  );
}

async function seedStore(input: SeedStore): Promise<void> {
  const passwordHash = await argon2.hash(input.adminPassword, {
    type: argon2.argon2id,
  });
  const store = await prisma.store.upsert({
    where: { slug: input.slug },
    update: {
      name: input.name,
      storeCode: input.storeCode,
      inviteQrCode: `inventory-os://join?code=${input.storeCode}`,
      businessType: input.businessType,
      isActive: true,
    },
    create: {
      name: input.name,
      slug: input.slug,
      storeCode: input.storeCode,
      inviteQrCode: `inventory-os://join?code=${input.storeCode}`,
      businessType: input.businessType,
      isActive: true,
    },
  });
  const admin = await prisma.user.upsert({
    where: { email: input.adminEmail },
    update: {
      storeId: store.id,
      name: input.adminName,
      passwordHash,
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
    },
    create: {
      storeId: store.id,
      name: input.adminName,
      email: input.adminEmail,
      passwordHash,
      role: Role.ADMIN,
    },
  });

  await prisma.store.update({
    where: { id: store.id },
    data: { ownerId: admin.id },
  });

  await prisma.appSettings.upsert({
    where: { storeId: store.id },
    update: {
      currency: input.currency,
      receiptFooterText: input.receiptFooterText,
    },
    create: {
      storeId: store.id,
      currency: input.currency,
      receiptFooterText: input.receiptFooterText,
    },
  });

  const categories = await Promise.all(
    input.categories.map(([name, description]) =>
      prisma.category.upsert({
        where: {
          storeId_normalizedName: {
            storeId: store.id,
            normalizedName: normalize(name),
          },
        },
        update: { name, description },
        create: {
          storeId: store.id,
          name,
          normalizedName: normalize(name),
          description,
        },
      }),
    ),
  );
  const categoryByName = new Map(
    categories.map((category) => [category.name, category]),
  );
  const supplier = await prisma.supplier.upsert({
    where: {
      storeId_normalizedName: {
        storeId: store.id,
        normalizedName: normalize(input.supplier.name),
      },
    },
    update: {
      name: input.supplier.name,
      contactName: input.supplier.contactName,
      phone: input.supplier.phone,
      email: input.supplier.email,
    },
    create: {
      storeId: store.id,
      name: input.supplier.name,
      normalizedName: normalize(input.supplier.name),
      contactName: input.supplier.contactName,
      phone: input.supplier.phone,
      email: input.supplier.email,
    },
  });

  for (const customer of input.customers) {
    await prisma.customer.upsert({
      where: {
        storeId_phone: {
          storeId: store.id,
          phone: customer.phone,
        },
      },
      update: {
        name: customer.name,
        normalizedName: normalize(customer.name),
        address: customer.address,
        notes: customer.notes,
        creditDue: customer.creditDue,
      },
      create: {
        storeId: store.id,
        name: customer.name,
        normalizedName: normalize(customer.name),
        phone: customer.phone,
        address: customer.address,
        notes: customer.notes,
        creditDue: customer.creditDue,
      },
    });
  }

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  for (const item of input.products) {
    const product = await prisma.product.upsert({
      where: {
        storeId_sku: {
          storeId: store.id,
          sku: item.sku,
        },
      },
      update: {
        name: item.name,
        normalizedName: normalize(item.name),
        brand: item.brand,
        barcode: item.barcode,
        categoryId: categoryByName.get(item.category)?.id,
        defaultSupplierId: supplier.id,
        purchasePrice: item.purchasePrice,
        salePrice: item.salePrice,
        stockQuantity: item.stock,
        minimumStock: item.minimumStock,
        trackExpiry: item.trackExpiry,
      },
      create: {
        storeId: store.id,
        name: item.name,
        normalizedName: normalize(item.name),
        brand: item.brand,
        sku: item.sku,
        barcode: item.barcode,
        categoryId: categoryByName.get(item.category)?.id,
        defaultSupplierId: supplier.id,
        purchasePrice: item.purchasePrice,
        salePrice: item.salePrice,
        stockQuantity: item.stock,
        minimumStock: item.minimumStock,
        trackExpiry: item.trackExpiry,
      },
    });
    const expiryDate =
      item.expiryInDays === undefined
        ? null
        : new Date(now + item.expiryInDays * day);
    const batch = await prisma.productBatch.upsert({
      where: {
        storeId_productId_batchNumber: {
          storeId: store.id,
          productId: product.id,
          batchNumber: item.batchNumber,
        },
      },
      update: {
        supplierId: supplier.id,
        expiryDate,
        purchasePrice: item.purchasePrice,
        initialQuantity: item.stock,
        quantityOnHand: item.stock,
      },
      create: {
        storeId: store.id,
        productId: product.id,
        supplierId: supplier.id,
        batchNumber: item.batchNumber,
        expiryDate,
        purchasePrice: item.purchasePrice,
        initialQuantity: item.stock,
        quantityOnHand: item.stock,
      },
    });
    const existingMovement = await prisma.stockMovement.findFirst({
      where: {
        storeId: store.id,
        productId: product.id,
        batchId: batch.id,
        reason: "Demo opening stock",
      },
      select: { id: true },
    });

    if (!existingMovement) {
      await prisma.stockMovement.create({
        data: {
          storeId: store.id,
          productId: product.id,
          batchId: batch.id,
          createdById: admin.id,
          type: StockMovementType.OPENING_STOCK,
          quantityDelta: item.stock,
          quantityAfter: item.stock,
          batchQuantityAfter: item.stock,
          reason: "Demo opening stock",
        },
      });
    }
  }
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

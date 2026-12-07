CREATE TYPE "public"."category" AS ENUM('furniture', 'electronics');--> statement-breakpoint
CREATE TYPE "public"."country" AS ENUM('GB', 'IE');--> statement-breakpoint
CREATE TYPE "public"."currency" AS ENUM('GBP', 'EUR');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('open', 'paid', 'expired', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'paid', 'expired', 'refunded');--> statement-breakpoint
CREATE TABLE "confirmation_deliveries" (
	"orderId" uuid PRIMARY KEY NOT NULL,
	"recipient" text NOT NULL,
	"body" text NOT NULL,
	"sentAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coupons" (
	"customerId" text NOT NULL,
	"code" text NOT NULL,
	"expired" boolean DEFAULT false NOT NULL,
	"discountPercentage" integer NOT NULL,
	"category" "category",
	CONSTRAINT "coupons_customerId_code_unique" UNIQUE("customerId","code")
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"deliveryCountry" "country" NOT NULL,
	"orderCurrency" "currency" NOT NULL,
	"completedOrdersCount" integer DEFAULT 0 NOT NULL,
	"abandonedOrdersCount" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "customers_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customerId" text NOT NULL,
	"email" text NOT NULL,
	"deliveryCountry" "country" NOT NULL,
	"currency" "currency" NOT NULL,
	"couponCode" text,
	"status" "order_status" DEFAULT 'open' NOT NULL,
	"paymentStatus" "payment_status" DEFAULT 'pending' NOT NULL,
	"createdAt" timestamp with time zone NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"paidAt" timestamp with time zone,
	"refundedAt" timestamp with time zone,
	"subtotalMinor" integer NOT NULL,
	"discountMinor" integer NOT NULL,
	"vatMinor" integer NOT NULL,
	"totalMinor" integer NOT NULL,
	"items" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"shortDescription" text NOT NULL,
	"inStock" integer NOT NULL,
	"allowSellingWhenOutOfStock" boolean DEFAULT false NOT NULL,
	"category" "category",
	"gbpMinor" integer,
	"eurMinor" integer
);
--> statement-breakpoint
ALTER TABLE "confirmation_deliveries" ADD CONSTRAINT "confirmation_deliveries_orderId_orders_id_fk" FOREIGN KEY ("orderId") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_customerId_customers_id_fk" FOREIGN KEY ("customerId") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customerId_customers_id_fk" FOREIGN KEY ("customerId") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;
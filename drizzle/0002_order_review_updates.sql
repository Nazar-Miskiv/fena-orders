CREATE TYPE "public"."payment_outcome" AS ENUM('success', 'failure');--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"key" text PRIMARY KEY NOT NULL,
	"fingerprint" text NOT NULL,
	"response" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"orderId" uuid NOT NULL,
	"outcome" "payment_outcome" NOT NULL,
	"attemptedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "orders_pending_expiry_idx";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "inventoryReserved" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_orderId_orders_id_fk" FOREIGN KEY ("orderId") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_attempts_order_idx" ON "payment_attempts" USING btree ("orderId","attemptedAt","id");--> statement-breakpoint
CREATE INDEX "orders_email_history_idx" ON "orders" USING btree ("email","createdAt","id");--> statement-breakpoint
CREATE INDEX "orders_pending_expiry_idx" ON "orders" USING btree ("expiresAt","id") WHERE "orders"."status" = 'open';--> statement-breakpoint
ALTER TABLE "orders" DROP COLUMN "paymentStatus";--> statement-breakpoint
DROP TYPE "public"."payment_status";
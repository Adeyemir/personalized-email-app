CREATE TABLE "email_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"filename" varchar(120) NOT NULL,
	"mime_type" varchar(30) NOT NULL,
	"content" "bytea" NOT NULL,
	"bytes" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_assets_size" CHECK ("email_assets"."bytes" > 0 AND "email_assets"."bytes" <= 1048576 AND octet_length("email_assets"."content") = "email_assets"."bytes"),
	CONSTRAINT "email_assets_type" CHECK ("email_assets"."mime_type" IN ('image/jpeg','image/png')),
	CONSTRAINT "email_assets_dimensions" CHECK ("email_assets"."width" BETWEEN 1 AND 1600 AND "email_assets"."height" BETWEEN 1 AND 1600)
);
--> statement-breakpoint
CREATE TABLE "email_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"design" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_templates_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "email_design" jsonb DEFAULT '{"layout":"plain","accentColor":"#18181b","logoAssetId":null,"heading":"","buttonLabel":"","buttonUrl":""}'::jsonb NOT NULL;
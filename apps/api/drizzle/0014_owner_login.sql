CREATE TABLE "owner_login_codes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email_hash" varchar(64) NOT NULL,
	"code_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_login_codes_attempts_check" CHECK ("owner_login_codes"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "owner_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email_hash" varchar(64) NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE INDEX "owner_login_codes_email_hash_created_at_idx" ON "owner_login_codes" USING btree ("email_hash","created_at");--> statement-breakpoint
CREATE INDEX "owner_login_codes_created_at_idx" ON "owner_login_codes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "owner_sessions_expires_at_idx" ON "owner_sessions" USING btree ("expires_at");
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_integration_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`messaging_provider` text DEFAULT 'NONE' NOT NULL,
	`messaging_from` text,
	`messaging_webhook_url` text,
	`notify_customer_booking` integer DEFAULT true NOT NULL,
	`notify_cleaner_dispatch` integer DEFAULT true NOT NULL,
	`payment_provider` text DEFAULT 'STRIPE' NOT NULL,
	`payment_provider_approved` integer DEFAULT true NOT NULL,
	`payment_link_base_url` text,
	`pay_id_identifier` text,
	`updated_by_id` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_integration_settings`("id", "messaging_provider", "messaging_from", "messaging_webhook_url", "notify_customer_booking", "notify_cleaner_dispatch", "payment_provider", "payment_provider_approved", "payment_link_base_url", "pay_id_identifier", "updated_by_id", "updated_at") SELECT "id", "messaging_provider", "messaging_from", "messaging_webhook_url", "notify_customer_booking", "notify_cleaner_dispatch", "payment_provider", "payment_provider_approved", "payment_link_base_url", "pay_id_identifier", "updated_by_id", "updated_at" FROM `integration_settings`;--> statement-breakpoint
DROP TABLE `integration_settings`;--> statement-breakpoint
ALTER TABLE `__new_integration_settings` RENAME TO `integration_settings`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `leads` ADD `quote_approval_token` text;--> statement-breakpoint
ALTER TABLE `leads` ADD `quote_sent_at` text;--> statement-breakpoint
ALTER TABLE `leads` ADD `quote_approved_at` text;
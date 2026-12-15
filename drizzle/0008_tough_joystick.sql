CREATE TABLE `integration_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`messaging_provider` text DEFAULT 'NONE' NOT NULL,
	`messaging_from` text,
	`messaging_webhook_url` text,
	`notify_customer_booking` integer DEFAULT true NOT NULL,
	`notify_cleaner_dispatch` integer DEFAULT true NOT NULL,
	`payment_provider` text DEFAULT 'PAYID_MANUAL' NOT NULL,
	`payment_provider_approved` integer DEFAULT true NOT NULL,
	`payment_link_base_url` text,
	`pay_id_identifier` text,
	`updated_by_id` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `payment_links` (
	`id` text PRIMARY KEY NOT NULL,
	`lead_id` text,
	`job_id` text,
	`purpose` text NOT NULL,
	`provider` text NOT NULL,
	`amount` real NOT NULL,
	`url` text NOT NULL,
	`provider_transaction_id` text,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` text NOT NULL,
	`paid_at` text,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);

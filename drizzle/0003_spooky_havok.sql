CREATE TABLE IF NOT EXISTS `commission_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`share_pct` real NOT NULL,
	`amount` real NOT NULL,
	`status` text DEFAULT 'LOCKED_PENDING_PAYMENT' NOT NULL,
	`paid_by_id` text,
	`paid_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`paid_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `commission_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`owner_share_pct` real DEFAULT 30 NOT NULL,
	`converter_share_pct` real DEFAULT 50 NOT NULL,
	`assistant_share_pct` real DEFAULT 20 NOT NULL,
	`require_final_payment` integer DEFAULT true NOT NULL,
	`is_approved` integer DEFAULT true NOT NULL,
	`approved_by_id` text,
	`approved_at` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`channel` text DEFAULT 'IN_APP' NOT NULL,
	`recipient_user_id` text,
	`recipient_contact` text,
	`event_type` text NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`entity_type` text,
	`entity_id` text,
	`status` text DEFAULT 'SENT' NOT NULL,
	`provider_response` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`recipient_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);

CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`details` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `cleaners` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text,
	`service_areas` text NOT NULL,
	`availability` text NOT NULL,
	`agreed_rate` real NOT NULL,
	`rate_type` text DEFAULT 'FLAT' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`notes` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `group_permissions` (
	`group_id` text NOT NULL,
	`permission` text NOT NULL,
	PRIMARY KEY(`group_id`, `permission`),
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `groups` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`lead_id` text NOT NULL,
	`cleaner_id` text,
	`scheduled_date` text NOT NULL,
	`scheduled_time` text,
	`service_address` text NOT NULL,
	`service_type` text NOT NULL,
	`total_amount` real NOT NULL,
	`status` text DEFAULT 'BOOKING_CONFIRMED' NOT NULL,
	`payment_status` text DEFAULT 'DEPOSIT_PAID' NOT NULL,
	`cleaner_notified_at` text,
	`cleaner_notified_by_id` text,
	`cleaner_notification_channel` text,
	`cleaner_payout_amount` real DEFAULT 0 NOT NULL,
	`commission_amount` real DEFAULT 0 NOT NULL,
	`commission_paid` integer DEFAULT false NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cleaner_id`) REFERENCES `cleaners`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cleaner_notified_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_lead_id_unique` ON `jobs` (`lead_id`);--> statement-breakpoint
CREATE TABLE `lead_activities` (
	`id` text PRIMARY KEY NOT NULL,
	`lead_id` text NOT NULL,
	`author_id` text NOT NULL,
	`type` text NOT NULL,
	`summary` text NOT NULL,
	`shift_label` text,
	`next_follow_up_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `leads` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text,
	`address` text NOT NULL,
	`service_area` text NOT NULL,
	`service_type` text NOT NULL,
	`quoted_amount` real DEFAULT 0 NOT NULL,
	`preferred_date` text,
	`status` text DEFAULT 'NEW' NOT NULL,
	`next_follow_up_at` text,
	`lead_owner_id` text NOT NULL,
	`converted_by_id` text,
	`assisted_by_id` text,
	`deposit_required` real DEFAULT 100 NOT NULL,
	`deposit_status` text DEFAULT 'UNPAID' NOT NULL,
	`deposit_amount` real DEFAULT 0 NOT NULL,
	`deposit_reference` text,
	`deposit_verified_by_id` text,
	`deposit_verified_at` text,
	`deposit_exception_reason` text,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`lead_owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`converted_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assisted_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`deposit_verified_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text,
	`lead_id` text,
	`kind` text NOT NULL,
	`method` text NOT NULL,
	`amount` real NOT NULL,
	`status` text NOT NULL,
	`reference` text,
	`notes` text,
	`is_locked` integer DEFAULT true NOT NULL,
	`adjusts_payment_id` text,
	`recorded_by_id` text NOT NULL,
	`recorded_at` text NOT NULL,
	`handover_verified_by_id` text,
	`handover_verified_at` text,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recorded_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`handover_verified_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sequences` (
	`key` text PRIMARY KEY NOT NULL,
	`prefix` text NOT NULL,
	`pad_length` integer DEFAULT 3 NOT NULL,
	`next_value` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_groups` (
	`user_id` text NOT NULL,
	`group_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `group_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`commission_rate` real DEFAULT 0.1 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);
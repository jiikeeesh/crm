CREATE TABLE `job_dispatch_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`requested_by_id` text NOT NULL,
	`preferred_cleaner_id` text,
	`notes` text,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`handled_by_id` text,
	`handled_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`requested_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`preferred_cleaner_id`) REFERENCES `cleaners`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`handled_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `cleaners` ADD `user_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `jobs` ADD `offered_cleaner_id` text REFERENCES cleaners(id);--> statement-breakpoint
ALTER TABLE `jobs` ADD `offer_status` text DEFAULT 'NONE' NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs` ADD `offered_by_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `jobs` ADD `offered_at` text;--> statement-breakpoint
ALTER TABLE `jobs` ADD `cleaner_response_at` text;--> statement-breakpoint
ALTER TABLE `jobs` ADD `cleaner_decline_reason` text;
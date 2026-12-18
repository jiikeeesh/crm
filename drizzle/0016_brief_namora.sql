CREATE TABLE `contracts` (
	`id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`recipient_name` text NOT NULL,
	`recipient_email` text NOT NULL,
	`role_title` text DEFAULT 'Cleaner' NOT NULL,
	`pay_type` text DEFAULT 'PERCENTAGE' NOT NULL,
	`pay_rate` real DEFAULT 0 NOT NULL,
	`start_date` text,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`sent_by_id` text NOT NULL,
	`created_at` text NOT NULL,
	`last_sent_at` text NOT NULL,
	`form_data` text,
	`signature_type` text,
	`signature_data` text,
	`signed_at` text,
	`signer_ip` text,
	`signer_user_agent` text,
	`imported_user_id` text,
	`imported_at` text,
	FOREIGN KEY (`sent_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`imported_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `contracts_token_unique` ON `contracts` (`token`);
--> statement-breakpoint
INSERT OR IGNORE INTO `group_permissions` (`group_id`, `permission`) VALUES ('OWNER', 'contracts:manage');
--> statement-breakpoint
INSERT OR IGNORE INTO `group_permissions` (`group_id`, `permission`) VALUES ('MANAGER', 'contracts:manage');
--> statement-breakpoint
INSERT OR IGNORE INTO `group_permissions` (`group_id`, `permission`) VALUES ('DEVELOPER', 'contracts:manage');
--> statement-breakpoint
INSERT OR IGNORE INTO `sequences` (`key`, `prefix`, `pad_length`, `next_value`) VALUES ('CONTRACT', 'CTR-', 3, 1);

ALTER TABLE `users` ADD `must_change_password` integer DEFAULT false NOT NULL;
--> statement-breakpoint
INSERT OR IGNORE INTO `group_permissions` (`group_id`, `permission`) VALUES ('OWNER', 'users:reset_password');
--> statement-breakpoint
INSERT OR IGNORE INTO `group_permissions` (`group_id`, `permission`) VALUES ('MANAGER', 'users:reset_password');

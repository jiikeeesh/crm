ALTER TABLE `users` ADD `shift` text DEFAULT 'ANY' NOT NULL;
--> statement-breakpoint
UPDATE `users` SET `shift` = 'AM' WHERE `id` = 'USR-003' OR `name` LIKE '% - AM)%';
--> statement-breakpoint
UPDATE `users` SET `shift` = 'PM' WHERE `id` = 'USR-004' OR `name` LIKE '% - PM)%';

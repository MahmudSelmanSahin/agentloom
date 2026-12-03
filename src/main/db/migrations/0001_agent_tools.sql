ALTER TABLE `agents` ADD `tools` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `agents` ADD `workspace_path` text;--> statement-breakpoint
ALTER TABLE `agents` ADD `confirm_writes` integer DEFAULT true NOT NULL;
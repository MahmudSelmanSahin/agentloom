CREATE TABLE `agents` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`role` text DEFAULT '' NOT NULL,
	`color` text NOT NULL,
	`system_prompt` text DEFAULT '' NOT NULL,
	`model` text NOT NULL,
	`effort` text NOT NULL,
	`max_steps` integer NOT NULL,
	`max_cost_usd` real NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);

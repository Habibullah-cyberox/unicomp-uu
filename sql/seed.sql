-- UniComp Seed Data
-- Run after schema.sql: mysql -u root -p unicomp < seed.sql

USE `unicomp`;

-- Categories (7 main categories from the frontend)
INSERT INTO `categories` (`id`, `name`, `slug`, `image`, `parent_id`, `is_active`, `sort_order`) VALUES
(1, 'Books & Notes', 'books-notes', NULL, NULL, 1, 1),
(2, 'Electronics & Gadgets', 'electronics-gadgets', NULL, NULL, 1, 2),
(3, 'Stationery & Supplies', 'stationery-supplies', NULL, NULL, 1, 3),
(4, 'Fashion & Accessories', 'fashion-accessories', NULL, NULL, 1, 4),
(5, 'Bags & Backpacks', 'bags-backpacks', NULL, NULL, 1, 5),
(6, 'Dorm Essentials', 'dorm-essentials', NULL, NULL, 1, 6),
(7, 'Sports & Fitness', 'sports-fitness', NULL, NULL, 1, 7)
ON DUPLICATE KEY UPDATE
  `name` = VALUES(`name`),
  `slug` = VALUES(`slug`),
  `is_active` = VALUES(`is_active`),
  `sort_order` = VALUES(`sort_order`);

-- Additional settings
INSERT INTO `settings` (`key`, `value`) VALUES
('site_url', '"http://localhost:3000"'),
('api_url', '"http://localhost:3000/api"'),
('smtp_host', '"localhost"'),
('smtp_port', '587'),
('smtp_user', '""'),
('smtp_pass', '""'),
('smtp_from', '"noreply@unicomp.local"'),
('jwt_access_ttl_min', '15'),
('jwt_refresh_ttl_days', '7'),
('bcrypt_cost', '12'),
('rate_limit_window_ms', '900000'),
('rate_limit_max_requests', '100'),
('auth_rate_limit_max', '10'),
('forgot_rate_limit_max', '5')
ON DUPLICATE KEY UPDATE
  `value` = VALUES(`value`);

-- Create a default admin user (password: Admin@123)
-- This will be overwritten by create-admin.js script
INSERT INTO `users` (`name`, `email`, `password_hash`, `role`, `status`, `email_verified`) VALUES
('System Admin', 'admin@unicomp.local', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj/RK.PZvO.S', 'admin', 'active', 1)
ON DUPLICATE KEY UPDATE
  `role` = 'admin',
  `status` = 'active';

-- Create system seller "UniComp Store" (password: Store@123)
INSERT INTO `users` (`name`, `email`, `password_hash`, `role`, `status`, `email_verified`, `university_id`, `department`) VALUES
('UniComp Store', 'store@unicomp.local', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj/RK.PZvO.S', 'seller', 'active', 1, 'SYSTEM', 'Platform')
ON DUPLICATE KEY UPDATE
  `role` = 'seller',
  `status` = 'active';

-- Seller profile for UniComp Store
INSERT INTO `seller_profiles` (`user_id`, `store_name`, `bio`, `main_category_id`, `verification_status`, `verified_at`, `rating_avg`, `total_sales`)
SELECT `id`, 'UniComp Store', 'Official UniComp marketplace store with curated products.', 2, 'approved', NOW(), 4.80, 0
FROM `users` WHERE `email` = 'store@unicomp.local'
ON DUPLICATE KEY UPDATE
  `store_name` = 'UniComp Store',
  `verification_status` = 'approved',
  `rating_avg` = 4.80;
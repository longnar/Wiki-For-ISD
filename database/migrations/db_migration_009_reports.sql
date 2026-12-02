CREATE TABLE IF NOT EXISTS reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  category ENUM('bug', 'framedata', 'glossary', 'feature', 'ui_ux', 'other') NOT NULL DEFAULT 'bug',
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  page_context VARCHAR(255) NULL COMMENT 'Trang/Nhân vật/Thuật ngữ người dùng đang mở',
  reporter_name VARCHAR(100) NULL COMMENT 'Tên người gửi (tùy chọn)',
  contact_info VARCHAR(150) NULL COMMENT 'Discord tag hoặc Email liên hệ (tùy chọn)',
  image_urls TEXT NULL COMMENT 'JSON array các URL ảnh minh họa',
  status ENUM('pending', 'in_progress', 'resolved', 'rejected') NOT NULL DEFAULT 'pending',
  admin_note TEXT NULL COMMENT 'Ghi chú xử lý của Admin',
  reporter_ip VARCHAR(45) NULL COMMENT 'IP dùng để chống spam',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_reports_status (status),
  INDEX idx_reports_category (category),
  INDEX idx_reports_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

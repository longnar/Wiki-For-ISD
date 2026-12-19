-- ============================================================================
-- Migration 011: Danh sách "Có thể bạn sẽ quan tâm" do admin sửa tay cho từng thuật ngữ
-- ============================================================================

-- NULL = gắn tự động (cùng nhóm cha, tên chứa nhau, định nghĩa nhắc nhau - tính ở frontend).
-- Chuỗi JSON mảng tên thuật ngữ, vd ["Zoner", "Zoning"] = admin chọn tay ("[]" = không gợi ý gì).
ALTER TABLE glossaries ADD COLUMN related_terms TEXT NULL DEFAULT NULL AFTER video_url

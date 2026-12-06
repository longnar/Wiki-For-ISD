-- ============================================================================
-- Migration 010: Chuyển DAMAGE sang VARCHAR(100)
-- ============================================================================

-- Ghi damage theo kiểu Mizuumi: tổng kèm từng hit, vd "140(40, 100)", "289(0, 18x16, 1)", "20x3".
-- Số cũ (INT) giữ nguyên giá trị khi đổi kiểu.
ALTER TABLE character_moves MODIFY COLUMN DAMAGE VARCHAR(100) NULL;

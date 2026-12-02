"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CreateReportDto = void 0;
const class_validator_1 = require("class-validator");
const swagger_1 = require("@nestjs/swagger");
class CreateReportDto {
}
exports.CreateReportDto = CreateReportDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'Phân loại báo cáo / đề xuất',
        enum: ['bug', 'framedata', 'glossary', 'feature', 'ui_ux', 'other'],
    }),
    (0, class_validator_1.IsIn)(['bug', 'framedata', 'glossary', 'feature', 'ui_ux', 'other'], {
        message: 'Phân loại báo cáo không hợp lệ.',
    }),
    __metadata("design:type", String)
], CreateReportDto.prototype, "category", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Tiêu đề ngắn gọn (5 - 200 ký tự)' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)({ message: 'Vui lòng nhập tiêu đề báo cáo.' }),
    (0, class_validator_1.MinLength)(5, { message: 'Tiêu đề cần ít nhất 5 ký tự.' }),
    (0, class_validator_1.MaxLength)(200, { message: 'Tiêu đề không được vượt quá 200 ký tự.' }),
    __metadata("design:type", String)
], CreateReportDto.prototype, "title", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Mô tả chi tiết lỗi hoặc đề xuất (10 - 3000 ký tự)' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)({ message: 'Vui lòng nhập nội dung mô tả.' }),
    (0, class_validator_1.MinLength)(10, { message: 'Nội dung mô tả cần ít nhất 10 ký tự.' }),
    (0, class_validator_1.MaxLength)(3000, { message: 'Nội dung mô tả không được vượt quá 3000 ký tự.' }),
    __metadata("design:type", String)
], CreateReportDto.prototype, "description", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Ngữ cảnh trang người dùng đang mở' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], CreateReportDto.prototype, "page_context", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Tên hoặc nickname người gửi' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], CreateReportDto.prototype, "reporter_name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Discord tag hoặc Email liên hệ (tùy chọn)' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], CreateReportDto.prototype, "contact_info", void 0);
//# sourceMappingURL=create-report.dto.js.map
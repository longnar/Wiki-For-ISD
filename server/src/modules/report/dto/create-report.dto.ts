import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReportCategory } from '../../../entities/report.entity';

export class CreateReportDto {
  @ApiProperty({
    description: 'Phân loại báo cáo / đề xuất',
    enum: ['bug', 'framedata', 'glossary', 'feature', 'ui_ux', 'other'],
  })
  @IsIn(['bug', 'framedata', 'glossary', 'feature', 'ui_ux', 'other'], {
    message: 'Phân loại báo cáo không hợp lệ.',
  })
  category: ReportCategory;

  @ApiProperty({ description: 'Tiêu đề ngắn gọn (5 - 200 ký tự)' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tiêu đề báo cáo.' })
  @MinLength(5, { message: 'Tiêu đề cần ít nhất 5 ký tự.' })
  @MaxLength(200, { message: 'Tiêu đề không được vượt quá 200 ký tự.' })
  title: string;

  @ApiProperty({ description: 'Mô tả chi tiết lỗi hoặc đề xuất (10 - 3000 ký tự)' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập nội dung mô tả.' })
  @MinLength(10, { message: 'Nội dung mô tả cần ít nhất 10 ký tự.' })
  @MaxLength(3000, { message: 'Nội dung mô tả không được vượt quá 3000 ký tự.' })
  description: string;

  @ApiPropertyOptional({ description: 'Ngữ cảnh trang người dùng đang mở' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  page_context?: string;

  @ApiPropertyOptional({ description: 'Tên hoặc nickname người gửi' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reporter_name?: string;

  @ApiPropertyOptional({ description: 'Discord tag hoặc Email liên hệ (tùy chọn)' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  contact_info?: string;
}

import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ReportStatus } from '../../../entities/report.entity';

export class UpdateReportDto {
  @ApiPropertyOptional({
    description: 'Trạng thái xử lý của Admin',
    enum: ['pending', 'in_progress', 'resolved', 'rejected'],
  })
  @IsOptional()
  @IsIn(['pending', 'in_progress', 'resolved', 'rejected'], {
    message: 'Trạng thái xử lý không hợp lệ.',
  })
  status?: ReportStatus;

  @ApiPropertyOptional({ description: 'Ghi chú phản hồi hoặc hướng xử lý của Admin' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  admin_note?: string;
}

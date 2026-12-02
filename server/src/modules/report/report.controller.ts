import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  ParseIntPipe,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiConsumes, ApiBearerAuth } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import * as path from 'path';
import { ReportService } from './report.service';
import { CreateReportDto } from './dto/create-report.dto';
import { UpdateReportDto } from './dto/update-report.dto';
import { ReportCategory, ReportStatus } from '../../entities/report.entity';
import { JwtAuthGuard, RolesGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { SecurityService } from '../security/security.service';

const reportMulterOptions = {
  storage: diskStorage({
    destination: path.join(process.cwd(), 'uploads'),
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
      const ext = path.extname(file.originalname);
      cb(null, `report-${uniqueSuffix}${ext}`);
    },
  }),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB tối đa mỗi ảnh
  },
  fileFilter: (req: any, file: any, cb: any) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ chấp nhận tệp định dạng hình ảnh (.png, .jpg, .webp, .gif).'), false);
    }
  },
};

@ApiTags('Reports')
@Controller('api')
export class ReportController {
  constructor(
    private readonly reportService: ReportService,
    private readonly securityService: SecurityService,
  ) {}

  @Post('reports')
  @UseInterceptors(FilesInterceptor('images', 3, reportMulterOptions))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Gửi báo cáo lỗi hoặc đề xuất cải thiện (Public)' })
  createReport(
    @Body() dto: CreateReportDto,
    @UploadedFiles() files: Express.Multer.File[] = [],
    @Req() req: any,
  ) {
    const clientIp = this.securityService.extractRealIp(req);
    return this.reportService.createReport(dto, files, clientIp);
  }

  @Get('admin/reports')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Lấy danh sách báo cáo từ người dùng (Admin)' })
  getReports(
    @Query('status') status?: ReportStatus,
    @Query('category') category?: ReportCategory,
  ) {
    return this.reportService.getReports(status, category);
  }

  @Put('admin/reports/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cập nhật trạng thái xử lý & ghi chú báo cáo (Admin)' })
  updateReport(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateReportDto) {
    return this.reportService.updateReport(id, dto);
  }

  @Delete('admin/reports/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xóa báo cáo (Admin)' })
  deleteReport(@Param('id', ParseIntPipe) id: number) {
    return this.reportService.deleteReport(id);
  }
}

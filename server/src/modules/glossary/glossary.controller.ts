import { Controller, Get, Post, Put, Delete, Param, Body, UseGuards, UseInterceptors, UploadedFiles, ParseIntPipe } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiConsumes, ApiBearerAuth } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import * as path from 'path';
import { GlossaryService } from './glossary.service';
import { CreateGlossaryDto } from './dto/create-glossary.dto';
import { UpdateGlossaryDto } from './dto/update-glossary.dto';
import { JwtAuthGuard, RolesGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';

const multerOptions = {
  storage: diskStorage({
    destination: path.join(process.cwd(), 'uploads'),
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
      const ext = path.extname(file.originalname);
      cb(null, `${file.fieldname}-${uniqueSuffix}${ext}`);
    },
  }),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB (hỗ trợ GIF hoạt họa và PNG)
  },
  fileFilter: (req: any, file: any, cb: any) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ chấp nhận tệp định dạng hình ảnh (.png, .jpg, .webp, .svg, .gif).'), false);
    }
  },
};

@ApiTags('Glossaries')
@Controller('api')
export class GlossaryController {
  constructor(private readonly glossaryService: GlossaryService) {}

  @Get('glossaries')
  @ApiOperation({ summary: 'Lấy danh sách các thuật ngữ Glossary' })
  getAllGlossaries() {
    return this.glossaryService.getAllGlossaries();
  }

  @Post('admin/glossaries')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'images', maxCount: 10 },
        { name: 'image', maxCount: 1 },
      ],
      multerOptions,
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Thêm thuật ngữ Glossary mới (Admin)' })
  createGlossary(
    @Body() dto: CreateGlossaryDto,
    @UploadedFiles() files?: { images?: Express.Multer.File[]; image?: Express.Multer.File[] },
  ) {
    const allFiles = [...(files?.images || []), ...(files?.image || [])];
    return this.glossaryService.createGlossary(dto, allFiles);
  }

  @Put('admin/glossaries/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'images', maxCount: 10 },
        { name: 'image', maxCount: 1 },
      ],
      multerOptions,
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Cập nhật thuật ngữ Glossary (Admin)' })
  updateGlossary(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGlossaryDto,
    @UploadedFiles() files?: { images?: Express.Multer.File[]; image?: Express.Multer.File[] },
  ) {
    const allFiles = [...(files?.images || []), ...(files?.image || [])];
    return this.glossaryService.updateGlossary(id, dto, allFiles);
  }

  @Delete('admin/glossaries/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xóa thuật ngữ Glossary (Admin)' })
  deleteGlossary(@Param('id', ParseIntPipe) id: number) {
    return this.glossaryService.deleteGlossary(id);
  }
}

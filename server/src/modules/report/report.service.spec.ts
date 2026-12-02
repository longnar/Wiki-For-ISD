import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ReportService } from './report.service';
import { Report } from '../../entities/report.entity';
import { StorageService } from '../storage/storage.service';

describe('ReportService', () => {
  let service: ReportService;

  const mockRepo = {
    create: jest.fn((data) => ({ id: 1, created_at: new Date(), ...data })),
    save: jest.fn(async (entity) => ({ id: 1, created_at: new Date(), ...entity })),
    findOne: jest.fn(),
    find: jest.fn(async () => []),
    remove: jest.fn(async (entity) => entity),
    createQueryBuilder: jest.fn(() => ({
      orderBy: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn(async () => []),
    })),
  };

  const mockStorageService = {
    uploadFile: jest.fn(async () => 'https://res.cloudinary.com/demo/image/upload/test.png'),
    deleteFile: jest.fn(async () => undefined),
  };

  const mockConfigService = {
    get: jest.fn(() => undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportService,
        { provide: getRepositoryToken(Report), useValue: mockRepo },
        { provide: StorageService, useValue: mockStorageService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<ReportService>(ReportService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should create report with uploaded images', async () => {
    const fakeFile = { originalname: 'bug.png', path: '/tmp/bug.png' } as Express.Multer.File;
    const res = await service.createReport(
      {
        category: 'framedata',
        title: 'Sai frame startup 5L',
        description: 'Startup thực tế là 6F thay vì 7F.',
        page_context: 'Nhân vật / Frame Data: Kiryu Coco',
      },
      [fakeFile],
      '10.0.0.1',
    );

    expect(mockStorageService.uploadFile).toHaveBeenCalledWith(fakeFile, 'reports');
    expect(mockRepo.save).toHaveBeenCalled();
    expect(res.report.category).toBe('framedata');
    expect(res.report.status).toBe('pending');
  });

  it('should enforce rate limit after 5 reports from same IP', async () => {
    const dto = {
      category: 'bug' as const,
      title: 'Test spam limit',
      description: 'Mô tả dài hơn 10 ký tự để qua validate.',
    };

    for (let i = 0; i < 5; i++) {
      await service.createReport(dto, [], '192.168.1.99');
    }

    await expect(service.createReport(dto, [], '192.168.1.99')).rejects.toThrow(
      new HttpException(
        'Bạn đã gửi quá nhiều báo cáo liên tiếp. Vui lòng thử lại sau 15 phút.',
        HttpStatus.TOO_MANY_REQUESTS,
      ),
    );
  });

  it('should gracefully skip Discord Bot notification when token or channel is missing', async () => {
    const ok = await service.sendDiscordBotNotification(
      {
        id: 10,
        category: 'feature',
        title: 'Thêm bộ lọc combo',
        description: 'Đề xuất thêm tab Combo cho từng nhân vật.',
        page_context: 'Trang chủ',
        reporter_name: 'Tester',
        contact_info: null,
        image_urls: null,
        status: 'pending',
        admin_note: null,
        reporter_ip: '127.0.0.1',
        created_at: new Date(),
        updated_at: new Date(),
      },
      [],
    );

    expect(ok).toBe(false);
  });

  it('should throw NotFoundException when deleting non-existent report', async () => {
    mockRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.deleteReport(999)).rejects.toThrow(NotFoundException);
  });

  it('should delete report and clean up attached images', async () => {
    const reportEntity = {
      id: 5,
      image_urls: JSON.stringify([
        'https://res.cloudinary.com/demo/image/upload/a.png',
        'https://res.cloudinary.com/demo/image/upload/b.png',
      ]),
    };
    mockRepo.findOne.mockResolvedValueOnce(reportEntity);

    await service.deleteReport(5);
    expect(mockRepo.remove).toHaveBeenCalledWith(reportEntity);
    expect(mockStorageService.deleteFile).toHaveBeenCalledTimes(2);
  });
});

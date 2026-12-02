import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Report, ReportCategory, ReportStatus } from '../../entities/report.entity';
import { CreateReportDto } from './dto/create-report.dto';
import { UpdateReportDto } from './dto/update-report.dto';
import { StorageService } from '../storage/storage.service';
export declare class ReportService {
    private readonly reportRepo;
    private readonly storageService;
    private readonly configService;
    private readonly logger;
    private readonly ipSubmissions;
    private readonly RATE_LIMIT_MAX;
    private readonly RATE_LIMIT_WINDOW_MS;
    constructor(reportRepo: Repository<Report>, storageService: StorageService, configService: ConfigService);
    private checkRateLimit;
    private parseImageUrls;
    sendDiscordBotNotification(report: Report, imageUrls: string[]): Promise<boolean>;
    createReport(dto: CreateReportDto, files?: Express.Multer.File[], clientIp?: string): Promise<{
        message: string;
        report: Report;
    }>;
    getReports(status?: ReportStatus, category?: ReportCategory): Promise<{
        reports: Report[];
        counts: {
            total: number;
            pending: number;
            in_progress: number;
            resolved: number;
            rejected: number;
        };
    }>;
    updateReport(id: number, dto: UpdateReportDto): Promise<{
        message: string;
        report: Report;
    }>;
    deleteReport(id: number): Promise<{
        message: string;
    }>;
}

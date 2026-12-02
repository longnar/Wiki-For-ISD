import { ReportService } from './report.service';
import { CreateReportDto } from './dto/create-report.dto';
import { UpdateReportDto } from './dto/update-report.dto';
import { ReportCategory, ReportStatus } from '../../entities/report.entity';
import { SecurityService } from '../security/security.service';
export declare class ReportController {
    private readonly reportService;
    private readonly securityService;
    constructor(reportService: ReportService, securityService: SecurityService);
    createReport(dto: CreateReportDto, files: Express.Multer.File[], req: any): Promise<{
        message: string;
        report: import("../../entities/report.entity").Report;
    }>;
    getReports(status?: ReportStatus, category?: ReportCategory): Promise<{
        reports: import("../../entities/report.entity").Report[];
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
        report: import("../../entities/report.entity").Report;
    }>;
    deleteReport(id: number): Promise<{
        message: string;
    }>;
}

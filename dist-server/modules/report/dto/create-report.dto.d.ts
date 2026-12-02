import { ReportCategory } from '../../../entities/report.entity';
export declare class CreateReportDto {
    category: ReportCategory;
    title: string;
    description: string;
    page_context?: string;
    reporter_name?: string;
    contact_info?: string;
}

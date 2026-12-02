export type ReportCategory = 'bug' | 'framedata' | 'glossary' | 'feature' | 'ui_ux' | 'other';
export type ReportStatus = 'pending' | 'in_progress' | 'resolved' | 'rejected';
export declare class Report {
    id: number;
    category: ReportCategory;
    title: string;
    description: string;
    page_context: string | null;
    reporter_name: string | null;
    contact_info: string | null;
    image_urls: string | null;
    status: ReportStatus;
    admin_note: string | null;
    reporter_ip: string | null;
    created_at: Date;
    updated_at: Date;
}

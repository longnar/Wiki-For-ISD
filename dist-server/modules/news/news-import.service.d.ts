import { Repository } from 'typeorm';
import { News } from '../../entities/news.entity';
interface NewsImportOptions {
    apply?: boolean;
    replace?: boolean;
}
export declare class NewsImportService {
    private readonly newsRepo;
    constructor(newsRepo: Repository<News>);
    importNews(data: any, options?: NewsImportOptions): Promise<{
        applied: boolean;
        replace: boolean;
        totals: {
            inJson: number;
            created: number;
            updated: number;
            unchanged: number;
            stale: number;
            deleted: number;
        };
        created: string[];
        updated: string[];
        stale: {
            id: number;
            version: string;
            title: string;
        }[];
        message: string;
    }>;
}
export {};

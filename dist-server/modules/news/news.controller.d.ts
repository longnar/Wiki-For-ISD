import { NewsService } from './news.service';
import { NewsImportService } from './news-import.service';
import { CreateNewsDto } from './dto/create-news.dto';
export declare class NewsController {
    private readonly newsService;
    private readonly newsImportService;
    constructor(newsService: NewsService, newsImportService: NewsImportService);
    getAllNews(): Promise<import("../../entities/news.entity").News[]>;
    getNewsById(id: number): Promise<import("../../entities/news.entity").News>;
    createNews(dto: CreateNewsDto): Promise<{
        message: string;
        patch: import("../../entities/news.entity").News;
    }>;
    importNews(data: any, apply?: boolean, replace?: boolean): Promise<{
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
    updateNews(id: number, dto: Partial<CreateNewsDto>): Promise<{
        message: string;
        patch: import("../../entities/news.entity").News;
    }>;
    deleteNews(id: number): Promise<{
        message: string;
    }>;
}

import { DataSource } from 'typeorm';
export interface FrameDataImportOptions {
    apply?: boolean;
    replace?: boolean;
    only?: string[];
}
export interface FrameDataChange {
    type: 'insert' | 'update' | 'stale' | 'delete';
    move: string;
    detail: string;
}
export interface FrameDataCharacterResult {
    key: string;
    characterId: number | null;
    characterName: string | null;
    inserted: number;
    updated: number;
    unchanged: number;
    stale: number;
    deleted: number;
    changes: FrameDataChange[];
}
export declare class FrameDataImportService {
    private readonly dataSource;
    constructor(dataSource: DataSource);
    importFrameData(payload: any, options?: FrameDataImportOptions): Promise<{
        applied: boolean;
        replace: boolean;
        source: string;
        version: string;
        generatedAt: string;
        totals: {
            inserted: number;
            updated: number;
            unchanged: number;
            stale: number;
            deleted: number;
            notFound: number;
        };
        characters: FrameDataCharacterResult[];
        message: string;
    }>;
}

export type GlossaryLevel = 'basic' | 'advanced';
export declare class Glossary {
    id: number;
    term: string;
    definition: string;
    level: GlossaryLevel;
    parent_id: number | null;
    parent: Glossary | null;
    children: Glossary[];
    image_url: string | null;
    image_urls: string | null;
    video_url: string | null;
    related_terms: string | null;
    created_at: Date;
    updated_at: Date;
}

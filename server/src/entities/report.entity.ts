import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

export type ReportCategory = 'bug' | 'framedata' | 'glossary' | 'feature' | 'ui_ux' | 'other';
export type ReportStatus = 'pending' | 'in_progress' | 'resolved' | 'rejected';

@Entity('reports')
export class Report {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    type: 'enum',
    enum: ['bug', 'framedata', 'glossary', 'feature', 'ui_ux', 'other'],
    default: 'bug',
  })
  category: ReportCategory;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  page_context: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  reporter_name: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  contact_info: string | null;

  @Column({ type: 'text', nullable: true })
  image_urls: string | null;

  @Column({
    type: 'enum',
    enum: ['pending', 'in_progress', 'resolved', 'rejected'],
    default: 'pending',
  })
  status: ReportStatus;

  @Column({ type: 'text', nullable: true })
  admin_note: string | null;

  @Column({ type: 'varchar', length: 45, nullable: true })
  reporter_ip: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updated_at: Date;
}

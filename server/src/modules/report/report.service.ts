import { Injectable, Logger, NotFoundException, HttpException, HttpStatus } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Report, ReportCategory, ReportStatus } from '../../entities/report.entity';
import { CreateReportDto } from './dto/create-report.dto';
import { UpdateReportDto } from './dto/update-report.dto';
import { StorageService } from '../storage/storage.service';

const CATEGORY_META: Record<ReportCategory, { label: string; color: number }> = {
  bug: { label: '🐛 Lỗi chức năng / Hệ thống', color: 0xef4444 },
  framedata: { label: '📊 Sai số liệu Frame Data', color: 0xf59e0b },
  glossary: { label: '📖 Bổ sung / Sửa Glossary', color: 0x38bdf8 },
  feature: { label: '💡 Đề xuất tính năng mới', color: 0x10b981 },
  ui_ux: { label: '🎨 Cải thiện giao diện (UI/UX)', color: 0xa855f7 },
  other: { label: '📝 Góp ý khác', color: 0x64748b },
};

@Injectable()
export class ReportService {
  private readonly logger = new Logger(ReportService.name);
  private readonly ipSubmissions = new Map<string, number[]>();
  private readonly RATE_LIMIT_MAX = 5;
  private readonly RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 phút

  constructor(
    @InjectRepository(Report)
    private readonly reportRepo: Repository<Report>,
    private readonly storageService: StorageService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Kiểm tra giới hạn tần suất gửi report theo IP để chống spam
   */
  private checkRateLimit(ip: string): void {
    const now = Date.now();
    const recent = (this.ipSubmissions.get(ip) || []).filter(
      (ts) => now - ts < this.RATE_LIMIT_WINDOW_MS,
    );

    if (recent.length >= this.RATE_LIMIT_MAX) {
      this.ipSubmissions.set(ip, recent);
      throw new HttpException(
        'Bạn đã gửi quá nhiều báo cáo liên tiếp. Vui lòng thử lại sau 15 phút.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    recent.push(now);
    this.ipSubmissions.set(ip, recent);
  }

  private parseImageUrls(raw?: string | null): string[] {
    if (!raw || typeof raw !== 'string') return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map((u) => String(u).trim()).filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  /**
   * Gửi thông báo Rich Embed về kênh Admin thông qua Discord Bot REST API v10
   */
  async sendDiscordBotNotification(report: Report, imageUrls: string[]): Promise<boolean> {
    const botToken = (
      this.configService.get<string>('DISCORD_BOT_TOKEN') ||
      process.env.DISCORD_BOT_TOKEN ||
      ''
    ).trim();
    const channelId = (
      this.configService.get<string>('DISCORD_REPORT_CHANNEL_ID') ||
      process.env.DISCORD_REPORT_CHANNEL_ID ||
      ''
    ).trim();

    if (!botToken || !channelId) {
      this.logger.warn(
        'Chưa cấu hình DISCORD_BOT_TOKEN hoặc DISCORD_REPORT_CHANNEL_ID. Report chỉ được lưu vào CSDL.',
      );
      return false;
    }

    const meta = CATEGORY_META[report.category] || CATEGORY_META.other;
    const desc =
      report.description.length > 1500
        ? `${report.description.slice(0, 1497)}...`
        : report.description;

    const fields: Array<{ name: string; value: string; inline?: boolean }> = [
      {
        name: '📌 Phân loại',
        value: meta.label,
        inline: true,
      },
      {
        name: '📍 Ngữ cảnh trang',
        value: report.page_context || 'Không xác định',
        inline: true,
      },
      {
        name: '👤 Người gửi',
        value: report.reporter_name || 'Ẩn danh',
        inline: true,
      },
    ];

    if (report.contact_info) {
      fields.push({
        name: '📬 Liên hệ',
        value: report.contact_info,
        inline: true,
      });
    }

    if (imageUrls.length > 0) {
      fields.push({
        name: `🖼️ Ảnh đính kèm (${imageUrls.length})`,
        value: imageUrls.map((url, idx) => `[Ảnh #${idx + 1}](${url})`).join(' • '),
        inline: false,
      });
    }

    const firstHttpImg = imageUrls.find((u) => /^https?:\/\//i.test(u));

    const embed: Record<string, any> = {
      title: `📩 [Report #${report.id}] ${report.title}`,
      description: desc,
      color: meta.color,
      fields,
      footer: {
        text: 'Idol Showdown Wiki • Hệ thống tiếp nhận phản hồi',
      },
      timestamp: new Date(report.created_at || Date.now()).toISOString(),
    };

    if (firstHttpImg) {
      embed.image = { url: firstHttpImg };
    }

    try {
      const response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ embeds: [embed] }),
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        this.logger.error(
          `Discord Bot API trả về lỗi (${response.status}): ${errBody.slice(0, 300)}`,
        );
        return false;
      }

      this.logger.log(`Đã gửi thông báo Report #${report.id} qua Discord Bot thành công.`);
      return true;
    } catch (error: any) {
      this.logger.error(`Không thể kết nối Discord Bot API: ${error.message}`);
      return false;
    }
  }

  /**
   * Tạo report mới từ người dùng (hỗ trợ đính kèm tối đa 3 ảnh)
   */
  async createReport(
    dto: CreateReportDto,
    files: Express.Multer.File[] = [],
    clientIp = '127.0.0.1',
  ) {
    this.checkRateLimit(clientIp);

    const uploadedUrls: string[] = [];
    try {
      for (const file of files.slice(0, 3)) {
        const url = await this.storageService.uploadFile(file, 'reports');
        if (url) uploadedUrls.push(url);
      }

      const entity = this.reportRepo.create({
        category: dto.category,
        title: dto.title.trim(),
        description: dto.description.trim(),
        page_context: dto.page_context?.trim() || null,
        reporter_name: dto.reporter_name?.trim() || null,
        contact_info: dto.contact_info?.trim() || null,
        image_urls: uploadedUrls.length > 0 ? JSON.stringify(uploadedUrls) : null,
        status: 'pending',
        reporter_ip: clientIp.slice(0, 45),
      });

      const saved = await this.reportRepo.save(entity);

      // Gửi thông báo bất đồng bộ qua Discord Bot để phản hồi người dùng nhanh nhất
      setImmediate(() => {
        this.sendDiscordBotNotification(saved, uploadedUrls).catch((err) =>
          this.logger.error(`Lỗi gửi Discord Bot cho Report #${saved.id}: ${err?.message}`),
        );
      });

      return {
        message: 'Cảm ơn bạn đã đóng góp! Báo cáo của bạn đã được gửi tới đội ngũ Admin.',
        report: saved,
      };
    } catch (error) {
      for (const url of uploadedUrls) {
        await this.storageService.deleteFile(url).catch(() => undefined);
      }
      throw error;
    }
  }

  /**
   * Lấy danh sách report kèm thống kê số lượng theo trạng thái (Admin)
   */
  async getReports(status?: ReportStatus, category?: ReportCategory) {
    const qb = this.reportRepo.createQueryBuilder('report').orderBy('report.created_at', 'DESC');

    if (status) {
      qb.andWhere('report.status = :status', { status });
    }
    if (category) {
      qb.andWhere('report.category = :category', { category });
    }

    const [reports, allStatuses] = await Promise.all([
      qb.getMany(),
      this.reportRepo.find({ select: ['id', 'status'] }),
    ]);

    const counts = {
      total: allStatuses.length,
      pending: allStatuses.filter((r) => r.status === 'pending').length,
      in_progress: allStatuses.filter((r) => r.status === 'in_progress').length,
      resolved: allStatuses.filter((r) => r.status === 'resolved').length,
      rejected: allStatuses.filter((r) => r.status === 'rejected').length,
    };

    return { reports, counts };
  }

  /**
   * Cập nhật trạng thái và ghi chú của Admin
   */
  async updateReport(id: number, dto: UpdateReportDto) {
    const report = await this.reportRepo.findOne({ where: { id } });
    if (!report) {
      throw new NotFoundException('Không tìm thấy báo cáo.');
    }

    if (dto.status !== undefined) {
      report.status = dto.status;
    }
    if (dto.admin_note !== undefined) {
      report.admin_note = dto.admin_note.trim() || null;
    }

    const saved = await this.reportRepo.save(report);
    return { message: 'Đã cập nhật trạng thái báo cáo.', report: saved };
  }

  /**
   * Xóa report và dọn dẹp ảnh đính kèm (Admin)
   */
  async deleteReport(id: number) {
    const report = await this.reportRepo.findOne({ where: { id } });
    if (!report) {
      throw new NotFoundException('Không tìm thấy báo cáo.');
    }

    const urls = this.parseImageUrls(report.image_urls);
    await this.reportRepo.remove(report);

    for (const url of urls) {
      await this.storageService.deleteFile(url).catch(() => undefined);
    }

    return { message: 'Đã xóa báo cáo thành công.' };
  }
}

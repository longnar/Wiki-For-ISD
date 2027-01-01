import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ServeStaticModule } from '@nestjs/serve-static';
import * as fs from 'fs';
import * as path from 'path';

import { User } from './entities/user.entity';
import { Character } from './entities/character.entity';
import { CharacterMove } from './entities/character-move.entity';
import { CharacterBaseStat } from './entities/character-base-stat.entity';
import { Glossary } from './entities/glossary.entity';
import { SecurityAuditLog } from './entities/security-audit-log.entity';

import { News } from './entities/news.entity';
import { Report } from './entities/report.entity';

import { AuthModule } from './modules/auth/auth.module';
import { CharacterModule } from './modules/character/character.module';
import { GlossaryModule } from './modules/glossary/glossary.module';
import { SecurityModule } from './modules/security/security.module';
import { NewsModule } from './modules/news/news.module';
import { ReportModule } from './modules/report/report.module';
import { StorageModule } from './modules/storage/storage.module';
import { AppController } from './app.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const useSsl = configService.get<string>('DB_SSL') === 'true';
        return {
          type: 'mysql',
          host: configService.get<string>('DB_HOST') || '127.0.0.1',
          port: Number(configService.get<number>('DB_PORT') || 3306),
          username: configService.get<string>('DB_USER') || 'root',
          password: configService.get<string>('DB_PASSWORD') || '',
          database: configService.get<string>('DB_NAME') || 'idol_showdown_wiki',
          entities: [User, Character, CharacterMove, CharacterBaseStat, Glossary, SecurityAuditLog, News, Report],
          synchronize: false, // Dùng schema SQL có sẵn
          logging: false,
          ssl: useSsl
            ? {
                minVersion: 'TLSv1.2',
                rejectUnauthorized: false,
              }
            : false,
          extra: {
            connectionLimit: 10,
            enableKeepAlive: true,
            keepAliveInitialDelay: 10000,
          },
        };
      },
    }),
    ServeStaticModule.forRoot({
      rootPath: (() => {
        const uploadsDir = path.join(process.cwd(), 'uploads');
        if (!fs.existsSync(uploadsDir)) {
          fs.mkdirSync(uploadsDir, { recursive: true });
        }
        return uploadsDir;
      })(),
      serveRoot: '/uploads',
    }),
    // Chế độ API-Only (khi Frontend tách sang Cloudflare Pages): chỉ nạp thư mục dist/ nếu có tồn tại và chưa tắt SERVE_FRONTEND
    ...(process.env.SERVE_FRONTEND !== 'false' &&
    fs.existsSync(path.join(process.cwd(), 'dist', 'index.html'))
      ? [
          ServeStaticModule.forRoot({
            rootPath: path.join(process.cwd(), 'dist'),
            exclude: ['/api/(.*)', '/health/(.*)'],
          }),
        ]
      : []),
    StorageModule,
    AuthModule,
    CharacterModule,
    GlossaryModule,
    SecurityModule,
    NewsModule,
    ReportModule,
  ],
  controllers: [AppController],
})
export class AppModule {}

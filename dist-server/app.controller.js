"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
let AppController = class AppController {
    getApiStatus() {
        return {
            status: 'ok',
            message: 'Idol Showdown Wiki NestJS API Service is running',
            version: '2.0.0',
            timestamp: new Date().toISOString(),
        };
    }
    getApiHealth() {
        return {
            status: 'ok',
            mode: process.env.SERVE_FRONTEND === 'false' ? 'api-only' : 'fullstack',
            timestamp: new Date().toISOString(),
        };
    }
    getHealthDb() {
        return {
            status: 'ok',
            database: 'connected',
            timestamp: new Date().toISOString(),
        };
    }
};
exports.AppController = AppController;
__decorate([
    (0, common_1.Get)('api'),
    (0, swagger_1.ApiOperation)({ summary: 'Kiểm tra trạng thái hệ thống API' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AppController.prototype, "getApiStatus", null);
__decorate([
    (0, common_1.Get)('api/health'),
    (0, swagger_1.ApiOperation)({ summary: 'Health check gọn nhẹ cho Render / Koyeb / UptimeRobot' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AppController.prototype, "getApiHealth", null);
__decorate([
    (0, common_1.Get)('health/db'),
    (0, swagger_1.ApiOperation)({ summary: 'Kiểm tra kết nối CSDL (Compatibility Route)' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AppController.prototype, "getHealthDb", null);
exports.AppController = AppController = __decorate([
    (0, swagger_1.ApiTags)('Health Check'),
    (0, common_1.Controller)()
], AppController);
//# sourceMappingURL=app.controller.js.map
"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CharacterModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const character_entity_1 = require("../../entities/character.entity");
const character_move_entity_1 = require("../../entities/character-move.entity");
const character_base_stat_entity_1 = require("../../entities/character-base-stat.entity");
const character_service_1 = require("./character.service");
const character_controller_1 = require("./character.controller");
const mizuumi_parser_service_1 = require("./mizuumi-parser.service");
const framedata_import_service_1 = require("./framedata-import.service");
let CharacterModule = class CharacterModule {
};
exports.CharacterModule = CharacterModule;
exports.CharacterModule = CharacterModule = __decorate([
    (0, common_1.Module)({
        imports: [typeorm_1.TypeOrmModule.forFeature([character_entity_1.Character, character_move_entity_1.CharacterMove, character_base_stat_entity_1.CharacterBaseStat])],
        controllers: [character_controller_1.CharacterController],
        providers: [character_service_1.CharacterService, mizuumi_parser_service_1.MizuumiParserService, framedata_import_service_1.FrameDataImportService],
        exports: [character_service_1.CharacterService, mizuumi_parser_service_1.MizuumiParserService],
    })
], CharacterModule);
//# sourceMappingURL=character.module.js.map
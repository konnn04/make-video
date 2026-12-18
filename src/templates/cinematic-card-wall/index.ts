import { createGeneratedDemoPhotoSet } from '@/engine/media/demoAssets';
import type { Project, TemplateDefinition, ThreeRendererContext } from '@/engine/types';
import {
  CinematicWallGlobalSchema,
  OutroTitleSchema,
  PhotoCardSectionSchema,
  TitleIntroSchema,
} from './schemas';

export const cinematicCardWallTemplate: TemplateDefinition = {
  id: 'cinematic-card-wall',
  name: 'Bức tường thẻ ảnh Điện ảnh',
  category: '3D Cinematic / Showcase',
  description:
    'Không gian tối đầy thẻ bo góc nhiều tầng, chỉ ảnh chính sắc nét và đủ màu, máy quay lướt qua tiền cảnh mờ với ánh sáng ấm.',
  aspectRatio: '16:9',
  accentColors: ['#090A0E', '#F29938'],
  renderBackend: 'three',
  backend: 'three',
  globalSchema: CinematicWallGlobalSchema,
  defaultGlobalParams: CinematicWallGlobalSchema.parse({}),
  sectionTypes: {
    title_intro: {
      label: 'Tiêu đề mở màn (Title Intro)',
      schema: TitleIntroSchema,
      defaultParams: TitleIntroSchema.parse({}),
      slots: [],
      minDuration: 6.0,
      maxDuration: 14.0,
      defaultDuration: 10.0,
      repeatable: false,
    },
    photo_card: {
      label: 'Thẻ ảnh chính (Hero Card)',
      schema: PhotoCardSectionSchema,
      defaultParams: PhotoCardSectionSchema.parse({}),
      slots: [
        { id: 'heroPhoto', label: 'Ảnh chính sắc nét', accepts: ['image'], required: true },
        { id: 'secondaryPhoto', label: 'Ảnh phụ (Chuyển nét đôi)', accepts: ['image'], required: false },
      ],
      minDuration: 2.5,
      maxDuration: 5.0,
      defaultDuration: 3.3,
      repeatable: true,
    },
    outro_title: {
      label: 'Thẻ dọc & Lời cảm ơn kết',
      schema: OutroTitleSchema,
      defaultParams: OutroTitleSchema.parse({}),
      slots: [
        { id: 'heroPhoto', label: 'Ảnh dọc kết thúc', accepts: ['image'], required: true },
      ],
      minDuration: 6.0,
      maxDuration: 16.0,
      defaultDuration: 11.0,
      repeatable: false,
    },
  },
  createDefaultProject(): Project {
    const assets = createGeneratedDemoPhotoSet('wall_demo', 12, {
      aspectMode: 'landscape-portrait',
      seedBase: 3300,
    });
    const ids = Object.keys(assets);

    return {
      version: 1,
      name: 'Bức tường Điện ảnh 3D',
      templateId: 'cinematic-card-wall',
      output: { width: 1920, height: 1080, fps: 30 },
      globalParams: CinematicWallGlobalSchema.parse({}),
      sections: [
        {
          id: 'sec_wall_intro',
          typeId: 'title_intro',
          duration: 10.0,
          params: TitleIntroSchema.parse({}),
          slots: {},
          transitionIn: { type: 'none', duration: 0, easing: 'linear' },
        },
        {
          id: 'sec_wall_card_1',
          typeId: 'photo_card',
          duration: 3.3,
          params: {
            ...PhotoCardSectionSchema.parse({}),
            pattern: 'landscape-tilted',
            swoopDirection: 'left-to-right',
          },
          slots: { heroPhoto: ids[0] ?? null, secondaryPhoto: ids[1] ?? null },
          transitionIn: { type: 'none', duration: 0, easing: 'linear' },
        },
        {
          id: 'sec_wall_card_2',
          typeId: 'photo_card',
          duration: 3.3,
          params: {
            ...PhotoCardSectionSchema.parse({}),
            pattern: 'portrait-flanked',
            swoopDirection: 'right-to-left',
          },
          slots: { heroPhoto: ids[3] ?? null, secondaryPhoto: ids[4] ?? null },
          transitionIn: { type: 'none', duration: 0, easing: 'linear' },
        },
        {
          id: 'sec_wall_card_3',
          typeId: 'photo_card',
          duration: 3.6,
          params: {
            ...PhotoCardSectionSchema.parse({}),
            pattern: 'dual-rack-focus',
            swoopDirection: 'up-arc',
          },
          slots: { heroPhoto: ids[6] ?? null, secondaryPhoto: ids[8] ?? null },
          transitionIn: { type: 'none', duration: 0, easing: 'linear' },
        },
        {
          id: 'sec_wall_outro',
          typeId: 'outro_title',
          duration: 11.0,
          params: OutroTitleSchema.parse({}),
          slots: { heroPhoto: ids[11] ?? ids[1] ?? null },
          transitionIn: { type: 'none', duration: 0, easing: 'linear' },
        },
      ],
      assets,
    };
  },
  async createThreeRenderer(ctx: ThreeRendererContext) {
    const { createCinematicWallThreeRenderer } = await import('./renderer');
    return createCinematicWallThreeRenderer(ctx);
  },
};

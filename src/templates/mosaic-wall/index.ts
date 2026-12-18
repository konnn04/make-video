import { createGeneratedDemoPhotoSet } from '@/engine/media/demoAssets';
import type { Project, TemplateDefinition, ThreeRendererContext } from '@/engine/types';
import { MosaicBuildSchema, MosaicGlobalSchema, RingOutroSchema } from './schemas';

export const mosaicWallTemplate: TemplateDefinition = {
  id: 'mosaic-wall',
  name: 'Bức tường ghép ảnh & Vòng tròn',
  category: '3D Mosaic / Clean Studio',
  description:
    'Các ô ảnh vuông rơi theo đường rắn lên nền tường trắng studio với bóng mềm, kết thúc bằng mặt nạ vòng tròn tinh gọn.',
  aspectRatio: '16:9',
  accentColors: ['#F7F8FA', '#64748B'],
  renderBackend: 'three',
  backend: 'three',
  globalSchema: MosaicGlobalSchema,
  defaultGlobalParams: MosaicGlobalSchema.parse({}),
  sectionTypes: {
    mosaic_build: {
      label: 'Thả lưới ảnh ghép (Mosaic Build)',
      schema: MosaicBuildSchema,
      defaultParams: MosaicBuildSchema.parse({}),
      slots: [],
      listSlots: [
        {
          id: 'tiles',
          label: 'Danh sách ô ảnh (36–100)',
          accepts: ['image'],
          minCount: 36,
          maxCount: 100,
        },
      ],
      minDuration: 4.0,
      maxDuration: 30.0,
      defaultDuration: 7.6,
      repeatable: false,
    },
    ring_outro: {
      label: 'Vòng tròn Mosaic kết (Ring Outro)',
      schema: RingOutroSchema,
      defaultParams: RingOutroSchema.parse({}),
      slots: [],
      minDuration: 6.0,
      maxDuration: 14.0,
      defaultDuration: 10.5,
      repeatable: false,
    },
  },
  createDefaultProject(): Project {
    const assets = createGeneratedDemoPhotoSet('mosaic_demo', 76, {
      aspectMode: 'square',
      seedBase: 2200,
      withThumbnailsLimit: 24,
    });
    const assetIds = Object.keys(assets);

    return {
      version: 1,
      name: 'Bức tường ghép ảnh 3D',
      templateId: 'mosaic-wall',
      output: { width: 1920, height: 1080, fps: 30 },
      globalParams: MosaicGlobalSchema.parse({}),
      sections: [
        {
          id: 'sec_mosaic_build',
          typeId: 'mosaic_build',
          duration: 7.6,
          params: MosaicBuildSchema.parse({}),
          slots: {},
          mediaLists: { tiles: assetIds },
          transitionIn: { type: 'none', duration: 0, easing: 'linear' },
        },
        {
          id: 'sec_mosaic_ring',
          typeId: 'ring_outro',
          duration: 10.5,
          params: RingOutroSchema.parse({}),
          slots: {},
          transitionIn: { type: 'none', duration: 0, easing: 'linear' },
        },
      ],
      assets,
    };
  },
  async createThreeRenderer(ctx: ThreeRendererContext) {
    const { createMosaicWallThreeRenderer } = await import('./renderer');
    return createMosaicWallThreeRenderer(ctx);
  },
};

import { createGeneratedDemoPhotoSet } from '@/engine/media/demoAssets';
import type { Project, TemplateDefinition, ThreeRendererContext } from '@/engine/types';
import { clamp } from '@/lib/math';
import {
  CloudFlythroughSchema,
  HeroFadeInSchema,
  LogoFlipOutroSchema,
  PhotoCloudGlobalSchema,
} from './schemas';

export const photoCloudLogoTemplate: TemplateDefinition = {
  id: 'photo-cloud-logo',
  name: 'Đám mây ảnh 3D & Logo',
  category: '3D Spatial / Brand',
  description:
    'Ống kính lùi qua đám mây ảnh viền trắng trong không gian khói tối, ánh sáng anamorphic xanh và hội tụ lật logo kết.',
  aspectRatio: '16:9',
  accentColors: ['#0B0C0E', '#4D7EC7'],
  renderBackend: 'three',
  backend: 'three',
  globalSchema: PhotoCloudGlobalSchema,
  defaultGlobalParams: PhotoCloudGlobalSchema.parse({}),
  sectionTypes: {
    hero_fade_in: {
      label: 'Mở đầu mờ sương (Fade In)',
      schema: HeroFadeInSchema,
      defaultParams: HeroFadeInSchema.parse({}),
      slots: [],
      minDuration: 1.5,
      maxDuration: 3.0,
      defaultDuration: 2.0,
      repeatable: false,
    },
    cloud_flythrough: {
      label: 'Bay qua đám mây ảnh 3D',
      schema: CloudFlythroughSchema,
      defaultParams: CloudFlythroughSchema.parse({}),
      slots: [
        { id: 'finalPhoto', label: 'Ảnh cuối hội tụ', accepts: ['image'], required: true },
      ],
      listSlots: [
        {
          id: 'photos',
          label: 'Danh sách ảnh đám mây',
          accepts: ['image'],
          minCount: 8,
          maxCount: 120,
        },
      ],
      minDuration: 8.0,
      maxDuration: 60.0,
      defaultDuration: 10.0,
      repeatable: false,
    },
    logo_flip_outro: {
      label: 'Lật Logo & Vòng cung kết',
      schema: LogoFlipOutroSchema,
      defaultParams: LogoFlipOutroSchema.parse({}),
      slots: [
        { id: 'logoImage', label: 'Ảnh / Logo tròn kết', accepts: ['image'], required: false },
      ],
      minDuration: 4.0,
      maxDuration: 9.0,
      defaultDuration: 6.5,
      repeatable: false,
    },
  },
  createDefaultProject(): Project {
    const assets = createGeneratedDemoPhotoSet('cloud_demo', 24, {
      aspectMode: 'mixed',
      seedBase: 1100,
    });
    const assetIds = Object.keys(assets);
    const flyDuration = clamp(assetIds.length * 0.2, 10, 45);

    return {
      version: 1,
      name: 'Đám mây ảnh 3D',
      templateId: 'photo-cloud-logo',
      output: { width: 1920, height: 1080, fps: 30 },
      globalParams: PhotoCloudGlobalSchema.parse({}),
      sections: [
        {
          id: 'sec_cloud_intro',
          typeId: 'hero_fade_in',
          duration: 2.0,
          params: HeroFadeInSchema.parse({}),
          slots: {},
          transitionIn: { type: 'none', duration: 0, easing: 'linear' },
        },
        {
          id: 'sec_cloud_fly',
          typeId: 'cloud_flythrough',
          duration: flyDuration,
          params: CloudFlythroughSchema.parse({}),
          slots: { finalPhoto: assetIds[assetIds.length - 1] ?? null },
          mediaLists: { photos: assetIds },
          transitionIn: { type: 'none', duration: 0, easing: 'linear' },
        },
        {
          id: 'sec_cloud_outro',
          typeId: 'logo_flip_outro',
          duration: 6.5,
          params: LogoFlipOutroSchema.parse({}),
          slots: { logoImage: assetIds[0] ?? null },
          transitionIn: { type: 'none', duration: 0, easing: 'linear' },
        },
      ],
      assets,
    };
  },
  async createThreeRenderer(ctx: ThreeRendererContext) {
    // Lazy-load Three.js template renderer only when a 3D template is opened
    const { createPhotoCloudThreeRenderer } = await import('./renderer');
    return createPhotoCloudThreeRenderer(ctx);
  },
};

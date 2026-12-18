import type { SectionTypeDefinition, TemplateDefinition } from '@/engine/types';
import { kineticTypographyTemplate } from './kinetic-typography';
import { splitGridSlideshowTemplate } from './split-grid-slideshow';
import { photoCloudLogoTemplate } from './photo-cloud-logo';
import { mosaicWallTemplate } from './mosaic-wall';
import { cinematicCardWallTemplate } from './cinematic-card-wall';
import { starterTemplate } from './starter';
import { urbanOpenerTemplate } from './urban-opener';
import { stompOpenerTemplate } from './stomp-opener';
import { orangeToggleTemplate } from './orange-toggle';
import { freeCanvasTemplate } from './free-canvas';
import { mpcTeaserTemplate } from './mpc-teaser';

const INTRO_TYPE_IDS = new Set([
  'intro_banner',
  'hero_fade_in',
  'title_intro',
  'intro_zoom_title',
  'intro_wide_card',
]);
const OUTRO_TYPE_IDS = new Set([
  'logo_outro',
  'outro_banner_bokeh',
  'logo_flip_outro',
  'ring_outro',
  'outro_title',
  'outro_triptych',
  'outro_logo_wash',
  'contact_outro',
  'mpc_outro',
]);

/** Gắn role (mở đầu / kết thúc) cho các loại section chưa khai báo, để kiểm tra ràng buộc khi mix. */
function tagRoles(tpl: TemplateDefinition): TemplateDefinition {
  for (const [typeId, def] of Object.entries(tpl.sectionTypes) as [string, SectionTypeDefinition][]) {
    if (def.role) continue;
    if (INTRO_TYPE_IDS.has(typeId)) def.role = 'intro';
    else if (OUTRO_TYPE_IDS.has(typeId)) def.role = 'outro';
  }
  return tpl;
}

export const TEMPLATE_REGISTRY: TemplateDefinition[] = [
  urbanOpenerTemplate,
  freeCanvasTemplate,
  stompOpenerTemplate,
  orangeToggleTemplate,
  mpcTeaserTemplate,
  splitGridSlideshowTemplate,
  kineticTypographyTemplate,
  photoCloudLogoTemplate,
  mosaicWallTemplate,
  cinematicCardWallTemplate,
  starterTemplate,
].map(tagRoles);

export function getTemplateById(id: string): TemplateDefinition {
  return TEMPLATE_REGISTRY.find((tpl) => tpl.id === id) ?? TEMPLATE_REGISTRY[0]!;
}

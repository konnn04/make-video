import type { ZodObject, ZodRawShape, ZodTypeAny } from 'zod';

export type FieldControlType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'slider'
  | 'color'
  | 'select'
  | 'toggle'
  | 'font'
  | 'easing'
  /** Không hiện trong form (dữ liệu có UI riêng, vd. danh sách layer). */
  | 'hidden';

export interface FieldSelectOption {
  value: string;
  label: string;
}

export interface FieldUiMeta {
  label: string;
  control: FieldControlType;
  group?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: FieldSelectOption[];
  placeholder?: string;
  description?: string;
  /** Ô màu cho phép chọn "màu chung" (@bg/@text/@accent/@accent2) thay vì mã hex. */
  tokens?: boolean;
}

const META_STORAGE = new WeakMap<object, FieldUiMeta>();

/**
 * Attach UI inspector metadata to a Zod schema node without mutating Zod internals.
 */
export function field<T extends ZodTypeAny>(schema: T, meta: FieldUiMeta): T {
  META_STORAGE.set(schema, meta);
  return schema;
}

export function getFieldMeta(schema: object): FieldUiMeta | undefined {
  return META_STORAGE.get(schema);
}

export interface ExtractedField {
  key: string;
  schema: ZodTypeAny;
  meta: FieldUiMeta;
  defaultValue: unknown;
}

export function extractSchemaFields(schema: ZodTypeAny): ExtractedField[] {
  const shape = (schema as ZodObject<ZodRawShape>).shape;
  if (!shape || typeof shape !== 'object') return [];

  const result: ExtractedField[] = [];
  for (const [key, rawFieldSchema] of Object.entries(shape)) {
    const fieldSchema = rawFieldSchema as unknown as ZodTypeAny;
    const meta = getFieldMeta(fieldSchema) ?? {
      label: key,
      control: 'text' as const,
    };
    const parsed = fieldSchema.safeParse(undefined);
    result.push({
      key,
      schema: fieldSchema,
      meta,
      defaultValue: parsed.success ? parsed.data : undefined,
    });
  }
  return result;
}

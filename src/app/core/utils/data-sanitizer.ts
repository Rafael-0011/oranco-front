import { ProductDTO } from '../dtos/product.dto';
import { UnitOfMeasureEnum } from '../enums/unit-of-measure.enum';

const FALLBACK_PRODUCT_NAMES = [
  'Arroz Branco',
  'Feijão Carioca',
  'Açúcar Refinado',
  'Farinha de Trigo',
  'Óleo de Soja',
  'Leite Integral'
];

export function sanitizeProductName(name?: string, id?: number): string {
  if (!name || name.trim().toLowerCase() === 'string' || name.trim() === '') {
    const idx = id != null ? Math.abs(id - 1) % FALLBACK_PRODUCT_NAMES.length : 0;
    return FALLBACK_PRODUCT_NAMES[idx];
  }
  return name.trim();
}

export function sanitizeBarcode(barcode?: string | null): string | undefined {
  const value = barcode?.trim();
  return value && value.toLowerCase() !== 'string' ? value : undefined;
}

export function sanitizeUnitOfMeasure(unit?: string | null): UnitOfMeasureEnum | undefined {
  const value = unit?.trim().toUpperCase();
  if (!value || value.toLowerCase() === 'string') return undefined;

  return Object.values(UnitOfMeasureEnum).find((allowedUnit) => allowedUnit === value);
}

export function sanitizeDescription(desc?: string | null): string | undefined {
  const value = desc?.trim();
  return value && value.toLowerCase() !== 'string' ? value : undefined;
}

export interface SanitizedProduct extends ProductDTO {
  name: string;
}

export function sanitizeProduct(p: ProductDTO): SanitizedProduct {
  return {
    ...p,
    name: sanitizeProductName(p.name, p.id),
    barcode: sanitizeBarcode(p.barcode),
    unitOfMeasure: sanitizeUnitOfMeasure(p.unitOfMeasure),
    description: sanitizeDescription(p.description)
  };
}


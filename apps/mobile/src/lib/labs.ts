import { LAB_TYPES, type LabType } from '@clinic/domain';
import { tr } from '../i18n/translate';

/** Lab types in display order. */
export const LAB_TYPE_LIST = LAB_TYPES;

/** Localized lab name (CLAUDE.md §17). */
export const labLabel = (type: LabType) => tr(`labType.${type}`);

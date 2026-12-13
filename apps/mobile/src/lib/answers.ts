import type { Answer, Field } from '@clinic/domain';
import { tr } from '../i18n/translate';

/** Read-only text of one questionnaire answer, for the doctor's view. */
export function formatAnswer(field: Field, answer: Answer | undefined): string {
  if (answer === undefined) return '—';
  if ('unknown' in answer) return tr('common.unknown');
  const v = answer.value;
  switch (field.kind) {
    case 'single_choice':
    case 'multi_choice': {
      const values = Array.isArray(v) ? v : [String(v)];
      return values.map((x) => field.options.find((o) => o.value === x)?.label ?? x).join(', ');
    }
    case 'yes_no':
      return v === true ? tr('common.yes') : v === false ? tr('common.no') : String(v);
    case 'lab': {
      const option = field.approximateOptions?.find((o) => o.value === v);
      return option ? tr('common.approximate', { value: option.label }) : String(v);
    }
    case 'number':
      return field.unit ? `${String(v)} ${field.unit}` : String(v);
    default:
      return Array.isArray(v) ? v.join(', ') : String(v);
  }
}

import { defineMessages } from '../define';

export const consents = defineMessages(
  {
    intro: 'Davam etmək üçün aşağıdakı mətni oxuyun və razılığınızı verin.',
    draft: 'Qaralama: mətn hüquqi baxış gözləyir.',
    required: 'Vacib',
    optional: 'Könüllü',
    granted: 'Razılıq verilib',
    notGranted: 'Razılıq verilməyib',
    accept: 'Razıyam',
    withdraw: 'Razılığı geri götür',
    decidedAt: 'Tarix: {date}',
  },
  {
    ru: {
      intro: 'Чтобы продолжить, прочитайте текст ниже и дайте согласие.',
      draft: 'Черновик: текст ожидает юридической проверки.',
      required: 'Обязательно',
      optional: 'Добровольно',
      granted: 'Согласие дано',
      notGranted: 'Согласие не дано',
      accept: 'Согласен(на)',
      withdraw: 'Отозвать согласие',
      decidedAt: 'Дата: {date}',
    },
    en: {
      intro: 'To continue, read the text below and give your consent.',
      draft: 'Draft: the text awaits legal review.',
      required: 'Required',
      optional: 'Voluntary',
      granted: 'Consent given',
      notGranted: 'Consent not given',
      accept: 'I agree',
      withdraw: 'Withdraw consent',
      decidedAt: 'Date: {date}',
    },
  },
);

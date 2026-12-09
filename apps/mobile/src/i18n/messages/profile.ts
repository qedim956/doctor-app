import { defineMessages } from '../define';

export const tabs = defineMessages(
  { home: 'Əsas', meals: 'Menyu', diary: 'Gündəlik', tracking: 'İzləmə', profile: 'Profil' },
  {
    ru: { home: 'Главная', meals: 'Меню', diary: 'Дневник', tracking: 'Контроль', profile: 'Профиль' },
    en: { home: 'Home', meals: 'Meal plan', diary: 'Diary', tracking: 'Tracking', profile: 'Profile' },
  },
);

export const diagnosis = defineMessages(
  {
    ckd: 'Xroniki böyrək xəstəliyi',
    dkd: 'Diabetik böyrək xəstəliyi',
    diabetes: 'Diabet',
    hemodialysis: 'Hemodializ',
    stones: 'Böyrək daşı',
    transplant: 'Böyrək transplantasiyası',
    glomerular: 'Qlomerulonefrit',
  },
  {
    ru: {
      ckd: 'Хроническая болезнь почек',
      dkd: 'Диабетическая болезнь почек',
      diabetes: 'Диабет',
      hemodialysis: 'Гемодиализ',
      stones: 'Мочекаменная болезнь',
      transplant: 'Трансплантация почки',
      glomerular: 'Гломерулонефрит',
    },
    en: {
      ckd: 'Chronic kidney disease',
      dkd: 'Diabetic kidney disease',
      diabetes: 'Diabetes',
      hemodialysis: 'Hemodialysis',
      stones: 'Kidney stones',
      transplant: 'Kidney transplant',
      glomerular: 'Glomerulonephritis',
    },
  },
);

export const profile = defineMessages(
  {
    age: '{age} yaş',
    diagnoses: 'Diaqnozlarım',
    noDiagnoses: 'Anketdə qeyd edilməyib.',
    questionnaire: 'Sağlamlıq anketi',
    questionnaireDone: 'Tamamlanıb',
    questionnaireContinue: 'Davam etdirin',
    labs: 'Analizlərim',
    labsSub: 'Nəticələr və tarixçə',
    doctors: 'Həkimlərim',
    chooseDoctor: 'Həkim seçin',
    dialysis: 'Dializ qeydləri',
    dialysisSub: 'Quru çəki, seanslar, sidik',
    language: 'Dil',
    languageHint: 'Dil yalnız mətnləri dəyişir, məlumatlarınız və hədəfləriniz dəyişmir.',
    signOut: 'Çıxış',
  },
  {
    ru: {
      age: '{age} лет',
      diagnoses: 'Мои диагнозы',
      noDiagnoses: 'В анкете не указано.',
      questionnaire: 'Анкета здоровья',
      questionnaireDone: 'Заполнена',
      questionnaireContinue: 'Продолжить',
      labs: 'Мои анализы',
      labsSub: 'Результаты и история',
      doctors: 'Мои врачи',
      chooseDoctor: 'Выберите врача',
      dialysis: 'Записи диализа',
      dialysisSub: 'Сухой вес, сеансы, моча',
      language: 'Язык',
      languageHint: 'Язык меняет только тексты; ваши данные и цели не меняются.',
      signOut: 'Выйти',
    },
    en: {
      age: '{age} years',
      diagnoses: 'My diagnoses',
      noDiagnoses: 'Not given in the questionnaire.',
      questionnaire: 'Health questionnaire',
      questionnaireDone: 'Completed',
      questionnaireContinue: 'Continue',
      labs: 'My lab results',
      labsSub: 'Results and history',
      doctors: 'My doctors',
      chooseDoctor: 'Choose a doctor',
      dialysis: 'Dialysis records',
      dialysisSub: 'Dry weight, sessions, urine',
      language: 'Language',
      languageHint: 'The language changes only the texts; your data and targets stay the same.',
      signOut: 'Sign out',
    },
  },
);

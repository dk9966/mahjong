"use client";

import { useTranslation } from 'react-i18next';

export function LanguageToggle() {
  const { i18n } = useTranslation();

  const toggleLanguage = () => {
    const newLang = i18n.language === 'en' ? 'zh' : 'en';
    i18n.changeLanguage(newLang);
    localStorage.setItem('language', newLang);
  };

  return (
    <button className="language-toggle" onClick={toggleLanguage}>
      {i18n.language === 'en' ? '中文' : 'EN'}
    </button>
  );
}
